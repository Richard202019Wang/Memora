package com.memora.media;

import static org.junit.jupiter.api.Assertions.*;

import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/** Network-free fixtures. Address checks use reserved local values and a synthetic DNS result. */
class ArticleReaderTests {
    private static final String ARTICLE = "https://example.org/article";
    private static final InetAddress PUBLIC = ip("93.184.216.34");

    @Test
    void publicArticleKeepsParagraphOrderAndNoExecutableMarkup() {
        var reader = fake("""
                <html><head><title>Tokyo</title></head><body>
                <nav>Navigation</nav><article><h1>Tokyo</h1>
                <p>I liked <b>this place</b> in Ueno.</p>
                <div>周三上午十点见面。</div><p aria-hidden="true">unrelated</p>
                <ul><li><p>Cash only.</p></li></ul><script>ignored()</script></article>
                <footer>Legal disclaimer</footer></body></html>
                """);
        var article = reader.read(ARTICLE);
        assertEquals("Tokyo", article.title());
        assertEquals("Tokyo\n\nI liked this place in Ueno.\n\n周三上午十点见面。\n\nCash only.", article.text());
        assertEquals("I liked this place in Ueno. 周三上午十点见面。", article.summary());
        assertEquals(4, article.segments().getLast().position());
    }

    @Test
    void privateAndSpecialDestinationsAreRefusedWithoutConnecting() {
        for (String target : List.of("file:///tmp/test", "https://127.0.0.1/", "http://[::1]/",
                "http://localhost/", "https://example.org:8080", "https://x@example.org/",
                "http://name.local", "https://a.internal/", "https://example.org/\r\nbad",
                "https://example.org/" + "a".repeat(2048))) {
            assertThrows(ResponseStatusException.class, () -> ArticleReader.validate(target));
        }
        for (String ip : List.of("127.0.0.1", "169.254.169.254", "10.0.0.5", "172.16.0.1", "192.168.1.2",
                "0.0.0.0", "100.64.1.4", "198.18.2.3", "168.63.129.16", "::1", "fe80::2", "fc00::42",
                "2001:db8::1", "64:ff9b::7f00:1", "2002:7f00:1::", "ff02::1")) {
            var reader = new ArticleReader(h -> new InetAddress[]{ PUBLIC, ip(ip) }, (uri, pinned) -> fail());
            assertThrows(ResponseStatusException.class, () -> reader.read(ARTICLE), ip);
        }
    }

    @Test
    void pinOneValidatedResolutionPerHopAndCheckEveryRedirect() {
        var issued = new ArrayList<String>();
        var count = new AtomicInteger();
        var reader = new ArticleReader(h -> new InetAddress[]{ count.incrementAndGet() == 1 ? PUBLIC : ip("10.0.0.1") },
                (uri, pin) -> {
                    issued.add(uri.toString());
                    assertEquals(PUBLIC, pin);
                    return redirect("/next");
                });
        assertThrows(ResponseStatusException.class, () -> reader.read(ARTICLE + "#saved"));
        assertEquals(List.of(ARTICLE), issued);
        assertEquals(2, count.get());

        for (String next : List.of("http://example.org", "https://localhost", "file:///tmp/file")) {
            var fetches = new AtomicInteger();
            var unsafe = new ArticleReader(h -> new InetAddress[]{ PUBLIC }, (uri, pin) -> {
                fetches.incrementAndGet();
                return redirect(next);
            });
            assertThrows(ResponseStatusException.class, () -> unsafe.read(ARTICLE));
            assertEquals(1, fetches.get());
        }
    }

    @Test
    void keepsTheValidatedAnchorForReopeningButNeverSendsFragmentsToTheNetwork() {
        String url = ARTICLE + "?filter=a%23b#section-2";
        var extractor = new MediaExtractor("target/no-media-installed");
        String stored = extractor.validateUrl(url);
        assertEquals(url, stored);
        assertThrows(ResponseStatusException.class, () -> extractor.validateUrl(ARTICLE + "#section\nbad"));
        var requests = new ArrayList<String>();
        var reader = new ArticleReader(h -> new InetAddress[]{ PUBLIC }, (uri, pin) -> {
            requests.add(uri.toASCIIString());
            return requests.size() == 1 ? redirect("/final#intro") : response("text/plain", "Saved");
        });
        assertEquals("Saved", reader.read(stored).text());
        assertEquals(List.of(ARTICLE + "?filter=a%23b", "https://example.org/final"), requests);
    }

    @Test
    void relativeRedirectGoesToCheckedPlainTextAndRedirectLoopsStop() {
        var calls = new AtomicInteger();
        var reader = new ArticleReader(h -> new InetAddress[]{ PUBLIC }, (uri, pin) -> {
            if (calls.incrementAndGet() == 1) return redirect("/article2");
            assertEquals("/article2", uri.getPath());
            return response("text/plain", "one\n\ntwo");
        });
        assertEquals("one\n\ntwo", reader.read(ARTICLE).text());
        var loops = new AtomicInteger();
        var looping = new ArticleReader(h -> new InetAddress[]{ PUBLIC }, (uri, pin) -> {
            loops.incrementAndGet();
            return redirect("/next");
        });
        assertThrows(ResponseStatusException.class, () -> looping.read(ARTICLE));
        assertEquals(4, loops.get());
    }

    @Test
    void budgetCapsOnHtmlBytesParsedNodesAndExcerptCount() {
        for (String body : List.of("a".repeat(2097153), "<p>x</p>".repeat(5001), "<a>".repeat(45001),
                "汉".repeat(100001))) {
            var reader = fake(body);
            assertEquals(413, assertThrows(ResponseStatusException.class, () -> reader.read(ARTICLE))
                    .getStatusCode().value());
        }
        var wrongType = new ArticleReader(h -> new InetAddress[]{ PUBLIC },
                (uri, pin) -> response("image/png", "x"));
        assertEquals(415, assertThrows(ResponseStatusException.class,
                () -> wrongType.read(ARTICLE)).getStatusCode().value());
        assertThrows(ResponseStatusException.class, () -> fake("<script>hidden</script>").read(ARTICLE));
        assertEquals(5000, fake("<p>Text</p>".repeat(5000)).read(ARTICLE).segments().size());
    }

    @Test
    void aSlowFetchDoesNotCreateAnUnboundedWorkQueue() throws Exception {
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var reader = new ArticleReader(h -> new InetAddress[]{ PUBLIC }, (uri, pin) -> {
            started.countDown();
            try {
                assertTrue(release.await(10, TimeUnit.SECONDS));
            } catch (InterruptedException e) {
                throw new AssertionError(e);
            }
            return response("text/plain", "Test");
        });
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(() -> reader.read(ARTICLE));
            try {
                assertTrue(started.await(5, TimeUnit.SECONDS));
                for (int i = 0; i < 64; i++) {
                    assertEquals(429, assertThrows(ResponseStatusException.class,
                            () -> reader.read(ARTICLE)).getStatusCode().value());
                }
            } finally {
                release.countDown();
            }
            assertEquals("Test", first.get(5, TimeUnit.SECONDS).text());
            assertEquals("Test", reader.read(ARTICLE).text());
        }
    }

    private static ArticleReader fake(String body) {
        return new ArticleReader(h -> new InetAddress[]{ PUBLIC },
                (uri, pin) -> response("text/html; charset=UTF-8", body));
    }

    private static byte[] response(String type, String body) {
        return ("HTTP/1.1 200 OK\r\nContent-Type: " + type + "\r\n\r\n" + body)
                .getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] redirect(String value) {
        return ("HTTP/1.1 302 Moved\r\nLocation: " + value + "\r\n\r\n").getBytes(StandardCharsets.UTF_8);
    }

    private static InetAddress ip(String literal) {
        try {
            return InetAddress.getByName(literal);
        } catch (java.net.UnknownHostException e) {
            throw new AssertionError(e);
        }
    }
}
