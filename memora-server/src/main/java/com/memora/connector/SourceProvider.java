package com.memora.connector;

/** Each provider validates its own identifiers and public permalinks. No server-side URL fetching. */
interface SourceProvider {
    String id();
    String name();
    default boolean scheduled() { return true; }
    boolean accepts(String id, String url, String kind);
}
