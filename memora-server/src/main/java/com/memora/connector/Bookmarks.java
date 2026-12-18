package com.memora.connector;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.springframework.stereotype.Component;

@Component
@org.springframework.core.annotation.Order(20)
final class Bookmarks implements SourceProvider {
    public String id() { return "bookmarks"; }
    public String name() { return "Browser bookmarks"; }
    public boolean scheduled() { return false; }

    public boolean accepts(String id, String url, String kind) {
        try {
            var uri = URI.create(url);
            return kind.equals("link") && "https".equals(uri.getScheme()) && uri.getHost() != null
                    && uri.getRawUserInfo() == null && uri.getPort() == -1
                    && id.equals(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                            .digest(url.getBytes(StandardCharsets.UTF_8))));
        } catch (IllegalArgumentException e) {
            return false;
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
