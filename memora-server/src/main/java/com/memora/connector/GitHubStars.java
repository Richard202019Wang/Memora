package com.memora.connector;

import org.springframework.stereotype.Component;

@Component
@org.springframework.core.annotation.Order(30)
final class GitHubStars implements SourceProvider {
    public String id() { return "github"; }
    public String name() { return "GitHub Stars"; }

    public boolean accepts(String id, String url, String kind) {
        return kind.equals("link") && id.matches("[1-9][0-9]{0,18}")
                && url.matches("https://github[.]com/[a-zA-Z0-9-]{1,39}/[a-zA-Z0-9._-]{1,100}")
                && !url.endsWith("/..") && !url.endsWith("/.");
    }
}
