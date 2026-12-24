package com.memora.memory;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import static org.junit.jupiter.api.Assertions.*;

class ImageMigrationTests {
    @Test
    void migrationKeepsExistingNotesAndBytesAndDeduplicatesWithinEachAccount() {
        try (var db = new HikariDataSource()) {
            db.setJdbcUrl("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE");
            var config = Flyway.configure().dataSource(db).locations("classpath:db/migration", "classpath:db/h2");
            config.target("16").load().migrate();
            var jdbc = JdbcClient.create(db);
            jdbc.sql("INSERT INTO accounts(username) VALUES('a'),('b')").update();
            var image = new byte[]{0, -1, 1, 0};
            for (String owner : new String[]{"a", "a", "b"}) {
                jdbc.sql("INSERT INTO memories(owner_name,title,content,image_type,image_bytes) VALUES (?,?,?,'image/png',?)")
                        .params(owner, "Title", "Body", image).update();
            }
            jdbc.sql("INSERT INTO memories(owner_name,title,content) VALUES ('b','Title','Body')").update();
            config.target("19").load().migrate();
            assertEquals(2, jdbc.sql("SELECT COUNT(*) FROM image_originals").query(Integer.class).single());
            config.target("20").load().migrate();
            assertEquals(3, jdbc.sql("SELECT COUNT(*) FROM memory_attachments WHERE is_cover").query(Integer.class).single());
            config.target("latest").load().migrate();
            var service = new MemoryService(jdbc, event -> {}, 0);
            assertEquals(2, service.recent("a").size());
            assertEquals(2, service.recent("b").size());
            for (var owner : new String[]{"a","b"}) {
                assertEquals(image.length, service.imageUsage(owner).usedBytes());
                for (Memory note : service.recent(owner)) {
                    assertEquals("Body", note.content());
                    assertFalse(note.voice());
                    assertNull(note.purpose());
                    assertFalse(note.confirmedPurpose());
                    assertFalse(note.favorite());
                    if (note.hasImage()) assertArrayEquals(image, service.original(owner, note.id()).orElseThrow().bytes());
                }
            }
        }
    }
}
