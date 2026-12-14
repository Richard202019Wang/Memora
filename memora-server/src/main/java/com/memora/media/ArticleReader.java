package com.memora.media;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import com.memora.media.MediaExtractor.Extraction;
import com.memora.media.MediaExtractor.Segment;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.parser.Parser;
import org.jsoup.select.NodeVisitor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.server.ResponseStatusException;

/** A read-only, single-document fetcher. No scripts, linked resources, credentials or cookies. */
final class ArticleReader {
    private static final int MAX_BODY = 2 * 1024 * 1024;
    private static final int MAX_HEADERS = 32 * 1024;
    private static final int MAX_REDIRECTS = 3;
    private static final Set<String> REDIRECTS = Set.of("301", "302", "303", "307", "308");
    private static final Semaphore DNS_SLOTS = new Semaphore(2);
    private final Semaphore slot = new Semaphore(1);
    private final Resolve resolve;
    private final Fetch fetch;

    interface Resolve { InetAddress[] addresses(String host) throws UnknownHostException; }
    interface Fetch { byte[] get(URI uri, InetAddress destination); }

    ArticleReader() { this(InetAddress::getAllByName, ArticleReader::download); }

    ArticleReader(Resolve resolve, Fetch fetch) {
        this.resolve = resolve;
        this.fetch = fetch;
    }

    static URI validate(String input) {
        if (input == null || input.isBlank() || input.length() > 2048) throw invalid();
        try {
            URI url = URI.create(input.strip());
            boolean tls = "https".equalsIgnoreCase(url.getScheme());
            if (!tls && !"http".equalsIgnoreCase(url.getScheme())) throw invalid();
            if (url.getPort() != -1 && url.getPort() != (tls ? 443 : 80)) throw invalid();
            if (url.getRawUserInfo() != null || url.getHost() == null || url.getRawAuthority().endsWith(":")) {
                throw invalid();
            }
            // Only ordinary public DNS names. Exclude address literals and single-label names.
            String host = url.getHost().toLowerCase(Locale.ROOT);
            if (host.length() > 253 || !host.matches("[a-z0-9.-]+\\.[a-z][a-z0-9-]+")
                    || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")
                    || host.endsWith(".home.arpa") || url.toASCIIString().length() > 2048) throw invalid();
            return url;
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
    }

    Extraction read(String url) {
        URI uri = validate(url);
        if (!slot.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            for (int i = 0; i <= MAX_REDIRECTS; i++) {
                String host = uri.getHost().toLowerCase(Locale.ROOT);
                if (host.endsWith(".test") || host.endsWith(".invalid") || host.endsWith(".example")) throw invalid();
                InetAddress target = resolvePublic(host);
                // Preserve query encoding and discard browser-only anchors on every network hop.
                URI request = URI.create(uri.toASCIIString().split("#", 2)[0]);
                Response response = parseResponse(fetch.get(request, target));
                if (REDIRECTS.contains(response.status())) {
                    if (response.location() == null || response.location().isBlank()) throw invalid();
                    URI next = validate(uri.resolve(response.location()).toString());
                    if ("https".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(next.getScheme())) {
                        throw invalid();
                    }
                    uri = next;
                    continue;
                }
                if (!response.status().equals("200")) throw invalid();
                return extract(response.body(), response.type(), uri);
            }
            throw invalid();
        } catch (IllegalArgumentException | IOException e) {
            throw invalid();
        } finally {
            slot.release();
        }
    }

    private InetAddress resolvePublic(String host) {
        // A trailing dot disables local DNS search suffixes. Reject mixed DNS answers.
        if (!DNS_SLOTS.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        var task = new FutureTask<>(() -> {
            try {
                return resolve.addresses(host + ".");
            } finally {
                DNS_SLOTS.release();
            }
        });
        Thread.startVirtualThread(task);
        try {
            var addresses = task.get(3, TimeUnit.SECONDS);
            if (addresses.length == 0 || !Arrays.stream(addresses).allMatch(ArticleReader::isPublic)) throw invalid();
            return Arrays.stream(addresses).filter(a -> a.getAddress().length == 4).findFirst().orElse(addresses[0]);
        } catch (ExecutionException e) {
            throw invalid();
        } catch (TimeoutException e) {
            throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    // Reject local, private, reserved, documentation, tunnel and special-use ranges.
    static boolean isPublic(InetAddress ip) {
        if (ip.isAnyLocalAddress() || ip.isLoopbackAddress() || ip.isLinkLocalAddress()
                || ip.isSiteLocalAddress() || ip.isMulticastAddress()) return false;
        byte[] b = ip.getAddress();
        int x = b[0] & 255, y = b[1] & 255, z = b[2] & 255;
        if (b.length == 4) {
            if (x == 0 || x >= 224 || (x == 100 && y >= 64 && y <= 127)) return false;
            if (x == 192 && (y == 0 || (y == 88 && z == 99))) return false;
            if (x == 198 && (y == 18 || y == 19 || (y == 51 && z == 100))) return false;
            if (x == 203 && y == 0 && z == 113) return false;
            return !(x == 168 && y == 63 && z == 129 && (b[3] & 255) == 16);
        }
        if ((x & 0xe0) != 0x20 || (x == 0x20 && y == 2) || (x == 0x3f && y == 0xff)) return false;
        return !(x == 0x20 && y == 1 && (z <= 1 || (z == 13 && (b[3] & 255) == 184)));
    }

    private static byte[] download(URI uri, InetAddress destination) {
        String host = uri.getHost();
        int port = "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
        String ip = destination.getHostAddress();
        if (ip.contains(":")) ip = "[" + ip + "]";
        // Pin the validated IP without changing the TLS host. Do not enable automatic redirects.
        // curl handles TLS verification and transfer framing without processing a shell command.
        var command = List.of("/usr/bin/curl", "--disable", "--silent", "--globoff", "--noproxy", "*",
                "--http1.1", "--proto", "=https,http", "--connect-timeout", "4", "--max-time", "9",
                "--max-filesize", Integer.toString(MAX_BODY), "--include", "--user-agent", "Memora/1.0",
                "--header", "Accept: text/html, application/xhtml+xml, text/plain", "--config", "-");
        byte[] config = ("resolve = \"" + host + ":" + port + ":" + ip + "\"\n"
                + "url = \"" + uri.toASCIIString() + "\"\n").getBytes(StandardCharsets.UTF_8);
        var result = MediaProcess.run(command, config, MAX_BODY + MAX_HEADERS, 10);
        if (result.exit() == 63) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        if (result.exit() == 28) throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT);
        if (result.exit() != 0) throw invalid();
        return result.bytes();
    }

    private record Response(String status, String location, String type, byte[] body) {}

    private static Response parseResponse(byte[] raw) {
        String prefix = new String(raw, 0, Math.min(MAX_HEADERS, raw.length), StandardCharsets.ISO_8859_1);
        int split = prefix.indexOf("\r\n\r\n");
        if (split < 0) throw invalid();
        if (raw.length - split - 4 > MAX_BODY) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        String[] lines = prefix.substring(0, split).split("\r\n");
        if (!lines[0].matches("HTTP/1\\.[01] [0-9]{3}( .*)?")) throw invalid();
        var headers = new HashMap<String, String>();
        for (int i = 1; i < lines.length; i++) {
            int at = lines[i].indexOf(':');
            if (at <= 0) throw invalid();
            String key = lines[i].substring(0, at).strip().toLowerCase(Locale.ROOT);
            if (Set.of("location", "content-type", "content-encoding").contains(key)
                    && headers.put(key, lines[i].substring(at + 1).strip()) != null) throw invalid();
        }
        if (!headers.getOrDefault("content-encoding", "identity").equalsIgnoreCase("identity")) throw invalid();
        return new Response(lines[0].substring(9, 12), headers.get("location"), headers.get("content-type"),
                Arrays.copyOfRange(raw, split + 4, raw.length));
    }

    static Extraction extract(byte[] html, String contentType, URI uri) throws IOException {
        if (contentType == null) throw invalid();
        MediaType type = MediaType.parseMediaType(contentType);
        var charset = type.getCharset();
        if (MediaType.TEXT_PLAIN.includes(type)) {
            String text = new String(html, charset == null ? StandardCharsets.UTF_8 : charset);
            return passages(uri.getHost(), text.lines().filter(s -> !s.isBlank()).limit(5001).toList());
        }
        if (!MediaType.TEXT_HTML.includes(type) && !MediaType.APPLICATION_XHTML_XML.includes(type)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        }
        // Bound DOM allocation separately from the response byte budget.
        int tags = 0;
        for (byte b : html) if (b == '<' && ++tags > 45_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        var doc = Jsoup.parse(new ByteArrayInputStream(html), charset == null ? null : charset.name(),
                uri.toASCIIString(), Parser.htmlParser().setMaxDepth(100));
        String title = doc.title();
        doc.select("script,style,noscript,nav,aside,footer,form,iframe,object,embed,svg,canvas,template,"
                + "audio,video,button,[hidden],[aria-hidden=true],[role=navigation],[role=banner],"
                + "[role=contentinfo],.ads,.advertisement,.comments,.cookie-banner").remove();
        Element root = doc.selectFirst("article");
        if (root == null) root = doc.selectFirst("main,[role=main]");
        if (root == null) root = doc.body();
        if (title.isBlank() && root.selectFirst("h1") != null) title = root.selectFirst("h1").text();
        if (title.isBlank()) title = uri.getHost();
        // One traversal preserves nested text in order, including mixed divs, lists and tables.
        var lines = new ArrayList<String>();
        root.traverse(new NodeVisitor() {
            private final StringBuilder current = new StringBuilder();

            @Override public void head(Node node, int depth) {
                if (node instanceof TextNode t) current.append(t.text());
                if (node instanceof Element e && (e.isBlock() || e.tagName().equals("br"))) flush();
            }

            @Override public void tail(Node node, int depth) {
                if (depth == 0 || node instanceof Element e && e.isBlock()) flush();
            }

            private void flush() {
                String text = current.toString().strip();
                if (!text.isEmpty()) lines.add(text);
                if (lines.size() > 5000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
                current.setLength(0);
            }
        });
        return passages(title, lines);
    }

    private static Extraction passages(String title, List<String> lines) {
        var segments = new ArrayList<Segment>();
        int total = 0;
        for (String line : lines) {
            String text = line.replace('\0', ' ').strip();
            if (text.isBlank()) continue;
            total += text.length();
            if (total > MediaExtractor.MAX_CHARACTERS || segments.size() >= 5000) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            }
            segments.add(new Segment(segments.size() + 1, text));
        }
        if (segments.isEmpty()) throw invalid();
        String heading = title.replace('\0', ' ').strip();
        if (heading.codePointCount(0, heading.length()) > 120) heading = heading.substring(0, heading.offsetByCodePoints(0, 120));
        return new Extraction(heading, segments);
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT);
    }
}
