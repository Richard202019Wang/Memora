package com.memora.memory;

import java.io.ByteArrayOutputStream;
import java.awt.image.BufferedImage;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:quota;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "memora.storage.image-quota-bytes=8"})
@AutoConfigureMockMvc
class StorageTests {
    @Autowired MockMvc mvc;
    @Autowired MemoryService service;
    @Autowired GalleryImport galleries;
    @Autowired JdbcClient db;
    private final CreateMemoryRequest note = new CreateMemoryRequest("Picture", "");

    @BeforeEach
    void setup() {
        db.sql("DELETE FROM memories WHERE owner_name IN ('first', 'second')").update();
        db.sql("DELETE FROM accounts WHERE username IN ('first', 'second')").update();
        db.sql("INSERT INTO accounts (username, password_hash) VALUES ('first','unused'), ('second','unused')").update();
    }

    private LocalOcr.Image image(int size) {
        return new LocalOcr.Image("image/png", new byte[size], "");
    }

    @Test
    void importedGalleryRollsBackEveryOriginalOnCorruptionOrQuotaFailure() throws Exception {
        var png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", png);
        var good = new MockMultipartFile("files", png.toByteArray());
        var bad = new MockMultipartFile("files", new byte[]{1, 2, 3});
        var invalid = assertThrows(ResponseStatusException.class,
                () -> galleries.create("first", note, List.of(good, bad)));
        assertEquals(415, invalid.getStatusCode().value());
        assertEquals(0, service.imageUsage("first").usedBytes());
        assertTrue(service.recent("first").isEmpty());
        var full = assertThrows(ResponseStatusException.class,
                () -> galleries.create("first", note, List.of(good)));
        assertEquals(507, full.getStatusCode().value());
        assertEquals(0, service.imageUsage("first").usedBytes());
        assertTrue(service.recent("first").isEmpty());
    }

    @Test
    void storageTotalsArePrivateAndOnlyCountOriginals() throws Exception {
        service.create("first", note, image(5));
        service.create("first", note, image(3));
        service.create("second", note, image(8));
        service.create("first", new CreateMemoryRequest("Journal", "a".repeat(500)));
        mvc.perform(get("/api/v1/profile/storage")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/profile/storage").with(user("first")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.usedBytes").value(8))
                .andExpect(jsonPath("$.imageCount").value(2)).andExpect(jsonPath("$.quotaBytes").value(8));
        assertEquals(1, service.imageUsage("second").imageCount());
    }

    @Test
    void replacementsChargeOnlyGrowthAndDeletionFreesSpace() {
        var saved = service.create("first", note, image(5));
        service.create("first", note, image(2));
        service.update("first", saved.id(), note, image(6));
        assertEquals(8, service.imageUsage("first").usedBytes());
        service.update("first", saved.id(), new CreateMemoryRequest("New title", "Still fits"));
        assertEquals(8, service.imageUsage("first").usedBytes());
        service.update("first", saved.id(), note, image(4));
        assertEquals(6, service.imageUsage("first").usedBytes());
        service.delete("first", saved.id());
        service.create("first", note, image(6));
        assertEquals(8, service.imageUsage("first").usedBytes());
    }

    @Test
    void overLimitMultipartRequestsReturn507AndKeepPriorContent() throws Exception {
        var saved = service.create("first", note, image(8));
        var png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", png);
        var file = new MockMultipartFile("image", "photo.png", "image/png", png.toByteArray());
        mvc.perform(multipart("/api/v1/memories").file(file).param("title","Blocked")
                        .with(user("first")).with(csrf())).andExpect(status().is(507));
        mvc.perform(multipart(org.springframework.http.HttpMethod.PUT, "/api/v1/memories/" + saved.id())
                        .file(file).param("title","Blocked").with(user("first")).with(csrf()))
                .andExpect(status().is(507));
        assertEquals(1, service.imageUsage("first").imageCount());
        assertEquals("Picture", service.find("first", saved.id()).orElseThrow().title());
        assertArrayEquals(new byte[8], service.original("first", saved.id()).orElseThrow().bytes());
    }

    @Test
    void concurrentWritesCannotBothClaimTheLastBytes() throws Exception {
        var ready = new CountDownLatch(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            java.util.concurrent.atomic.AtomicInteger marker = new java.util.concurrent.atomic.AtomicInteger();
            java.util.concurrent.Callable<Integer> attempt = () -> {
                ready.countDown();
                assertTrue(ready.await(5, TimeUnit.SECONDS));
                try {
                    var image = image(5);
                    image.bytes()[0] = (byte) marker.incrementAndGet();
                    service.create("first", note, image);
                    return 201;
                } catch (ResponseStatusException e) {
                    return e.getStatusCode().value();
                }
            };
            var first = pool.submit(attempt);
            var second = pool.submit(attempt);
            assertEquals(Set.of(201, 507), Set.of(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS)));
        }
        assertEquals(5, service.imageUsage("first").usedBytes());
    }

    @Test
    void unlimitedModeAndLoweredQuotaStillAllowShrinking() {
        var unlimited = new MemoryService(db, ignored -> {}, 0);
        var saved = unlimited.create("first", note, image(20));
        assertEquals(0, unlimited.imageUsage("first").quotaBytes());
        service.update("first", saved.id(), note, image(12));
        assertEquals(12, service.imageUsage("first").usedBytes());
        assertThrows(ResponseStatusException.class, () -> service.update("first", saved.id(), note, image(13)));
        assertEquals(12, service.imageUsage("first").usedBytes());
    }

    @Test
    void anOriginalIsSharedOnlyWithinOneAccountUntilItsLastReferenceGoesAway() {
        var a = service.create("first", note, image(8));
        var b = service.create("first", note, image(8));
        var c = service.create("second", note, image(8));
        assertNotEquals(a.id(), b.id());
        assertEquals(8, service.imageUsage("first").usedBytes());
        assertEquals(1, service.imageUsage("first").imageCount());
        assertEquals(8, service.imageUsage("second").usedBytes());
        assertTrue(service.original("second", a.id()).isEmpty());
        assertThrows(ResponseStatusException.class, () -> service.update("first", a.id(), note, image(1)));
        assertArrayEquals(image(8).bytes(), service.original("first", a.id()).orElseThrow().bytes());
        service.delete("first", a.id());
        assertEquals(8, service.imageUsage("first").usedBytes());
        assertArrayEquals(image(8).bytes(), service.original("first", b.id()).orElseThrow().bytes());
        service.delete("first", b.id());
        assertEquals(0, service.imageUsage("first").usedBytes());
        assertArrayEquals(image(8).bytes(), service.original("second", c.id()).orElseThrow().bytes());
    }

    @Test
    void concurrentDuplicateUploadsCanShareTheLastBytes() throws Exception {
        var ready = new CountDownLatch(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<Memory> attempt = () -> {
                ready.countDown();
                assertTrue(ready.await(5, TimeUnit.SECONDS));
                return service.create("first", note, image(8));
            };
            var first = pool.submit(attempt);
            var second = pool.submit(attempt);
            assertNotEquals(first.get(10, TimeUnit.SECONDS).id(), second.get(10, TimeUnit.SECONDS).id());
        }
        assertEquals(8, service.imageUsage("first").usedBytes());
        assertEquals(1, service.imageUsage("first").imageCount());
    }

    @Test
    void replacingWithExistingBytesReleasesOnlyTheOldUniqueOriginal() {
        var x = service.create("first", note, image(3));
        service.create("first", note, image(5));
        service.update("first", x.id(), note, image(5));
        assertEquals(5, service.imageUsage("first").usedBytes());
        service.update("first", x.id(), note, image(5));
        assertEquals(5, service.imageUsage("first").usedBytes());
        assertEquals(1, service.imageUsage("first").imageCount());
        var text = service.create("first", new CreateMemoryRequest("Text only", "Hello"));
        assertTrue(service.delete("first", text.id()));
    }
}
