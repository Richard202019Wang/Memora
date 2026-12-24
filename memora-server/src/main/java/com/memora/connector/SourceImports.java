package com.memora.connector;

import com.memora.memory.CreateMemoryRequest;
import com.memora.memory.GalleryImport;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
class SourceImports {
    private final JdbcClient db;
    private final Connections connections;
    private final GalleryImport gallery;

    SourceImports(JdbcClient db, Connections connections, GalleryImport gallery) {
        this.db = db;
        this.connections = connections;
        this.gallery = gallery;
    }

    record Item(String run, String account, String id, String title, String body, String author, String url,
                String kind, int images) {}

    private static boolean valid(String s, int max) {
        return s != null && s.length() <= max && s.indexOf(0) == -1;
    }

    @Transactional
    boolean ingest(String token, Item item, List<MultipartFile> images) {
        var link = connections.requireRun(token, item.run);
        if (link.account() == null || !link.account().equals(item.account)) throw Connections.conflict();
        var source = connections.provider(link.provider());
        if (!valid(item.id,192) || item.id.isBlank() || !valid(item.url,2048) || !valid(item.kind,16)
                || !source.accepts(item.id,item.url,item.kind) || !valid(item.title,120) || item.title.isBlank()
                || !valid(item.body,10000) || !valid(item.author,256) || item.images != images.size()) {
            throw Connections.badInput();
        }
        // The per-connection row stays locked through the entire item transaction, including the receipt.
        if (db.sql("""
                SELECT 1 FROM source_receipts WHERE owner_name=? AND provider=? AND account_key=? AND item_key=?
                """).params(link.owner(), link.provider(), item.account, item.id).query(Integer.class).optional().isPresent()) return false;
        String body = item.body.isBlank() && images.isEmpty() ? item.url : item.body;
        var note = gallery.create(link.owner(), new CreateMemoryRequest(item.title, body), images);
        db.sql("""
                UPDATE memories SET source_provider=?,source_author=?,source_kind=?,source_link=?
                WHERE owner_name=? AND id=?
                """).params(link.provider(), item.author, item.kind, item.url, link.owner(), note.id()).update();
        db.sql("""
                INSERT INTO source_receipts(owner_name,provider,account_key,item_key,memory_id) VALUES (?,?,?,?,?)
                """).params(link.owner(), link.provider(), item.account, item.id, note.id()).update();
        return true;
    }
}
