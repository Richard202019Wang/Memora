package com.memora.connector;

import org.springframework.stereotype.Component;

@Component
@org.springframework.core.annotation.Order(10)
final class Rednote implements SourceProvider {
    public String id() { return "rednote"; }
    public String name() { return "Rednote"; }

    public boolean accepts(String id, String url, String kind) {
        return id.matches("[a-zA-Z0-9]{24}") && (kind.equals("post") || kind.equals("video"))
                && (url.equals("https://www.rednote.com/explore/" + id)
                || url.equals("https://www.xiaohongshu.com/explore/" + id));
    }
}
