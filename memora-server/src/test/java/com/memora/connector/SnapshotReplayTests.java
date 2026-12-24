package com.memora.connector;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.simple.JdbcClient;

import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MEMORA_REDNOTE_FIXTURE", matches=".+")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
        "server.address=127.0.0.1", "spring.datasource.url=jdbc:h2:mem:replay;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
        "memora.search.background-index=false", "spring.flyway.locations=classpath:db/migration,classpath:db/h2"})
class SnapshotReplayTests {
    @Autowired Environment environment;
    @Autowired Connections connections;
    @Autowired JdbcClient db;

    @Test
    void isolatedHttpReplay() throws Exception {
        assertTrue(db.sql("SELECT H2VERSION()").query(String.class).single().length() > 0);
        db.sql("INSERT INTO accounts(username,password_hash) VALUES ('replay','unused')").update();
        var first = importOnce();
        assertTrue(first.imported() > 0);
        assertEquals(0, first.failed());
        var second = importOnce();
        assertEquals(first.images(), second.images());
        assertEquals(first.imported(), second.imported());
        assertEquals(0, db.sql("SELECT COUNT(*) FROM memory_attachments WHERE analysis_status<>'ready'")
                .query(Integer.class).single());
        assertEquals(first.scanned(), first.imported());
        assertEquals(first.imported(), db.sql("SELECT COUNT(*) FROM source_receipts").query(Long.class).single());
        System.out.printf("Verified %d records, %d image slots, %d distinct originals, %d queued analyses%n",
                first.imported(), first.images(), db.sql("SELECT COUNT(*) FROM image_originals").query(Long.class).single(),
                db.sql("SELECT COUNT(*) FROM memories WHERE analysis_status='pending'").query(Long.class).single());
    }

    private Connections.View importOnce() throws Exception {
        var code = connections.pair("replay", "rednote").code();
        var process = new ProcessBuilder("node", "../connectors/test/replay.mjs",
                environment.getRequiredProperty("local.server.port"))
                .redirectErrorStream(true).start();
        try (var stdin = process.getOutputStream()) { stdin.write(code.getBytes(StandardCharsets.US_ASCII)); }
        try {
            assertTrue(process.waitFor(15, TimeUnit.MINUTES));
            for (String line : process.inputReader().lines().toList()) {
                if (line.startsWith("Replay ")) System.out.println(line);
            }
            assertEquals(0,process.exitValue());
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
        return connections.views("replay").stream().filter(v -> v.provider().equals("rednote")).findFirst().orElseThrow();
    }
}
