package com.memora.memory;

import com.memora.media.MediaExtractor;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser("arc")
class AttachmentApiTests {
    private static final String NOTES = "/api/v1/memories";
    @Autowired MockMvc mvc;
    @Autowired JdbcClient db;
    @Autowired MemoryService service;
    @Autowired GalleryImport galleries;
    @Autowired ObjectMapper json;
    @Autowired TransactionTemplate transactions;
    private final LocalOcr ocr = mock(LocalOcr.class);
    private final PhotoCaptioner vision = mock(PhotoCaptioner.class);
    private final MediaExtractor media = mock(MediaExtractor.class);

    @BeforeEach
    void setup() {
        db.sql("INSERT INTO accounts (username,password_hash) VALUES ('arc','unused'), ('other','unused')").update();
    }

    private PhotoAnalysisWorker worker() {
        return new PhotoAnalysisWorker(db, transactions, ocr, vision, media, ignored -> {}, 0);
    }

    private static byte[] image(int rgb) throws Exception {
        var out = new ByteArrayOutputStream();
        var picture = new BufferedImage(22, 15, BufferedImage.TYPE_INT_RGB);
        picture.setRGB(0, 0, rgb);
        ImageIO.write(picture, "png", out);
        return out.toByteArray();
    }

    private static MockMultipartFile file(String name, byte[] bytes) {
        return new MockMultipartFile("files", name, "application/octet-stream", bytes);
    }

    // Two 8×8 synthetic gradients encoded with cwebp, with and without lossless compression.
    private static final byte[] WEBP = Base64.getDecoder().decode(
            "UklGRkIAAABXRUJQVlA4IDYAAACwAQCdASoIAAgAAgA0JagCdAEOp0wAAP7sVaHCWIF7p/5sXX/W1//zv16LH8bQbxN9gBJQAAA=");
    private static final byte[] LOSSLESS = Base64.getDecoder().decode(
            "UklGRjQAAABXRUJQVlA4TCgAAAAvB8ABALkKRPQ/dkEgaYu3/dH/OAQCSej7LyAgSUOBJ5qAyAIQIGwD");

    @Test
    void importedGalleryRetainsOrderOriginalsAndSearchableTextWithoutEnqueuingPhotoJobs() throws Exception {
        var note = galleries.create("arc", new CreateMemoryRequest("Coast", "North Point"),
                List.of(file("fake.jpg", WEBP), file("ignored", LOSSLESS), file("duplicate", WEBP)));
        assertEquals("ready", note.analysisStatus());
        assertEquals(3, note.attachments().size());
        assertEquals(2, service.imageUsage("arc").imageCount());
        assertEquals(note.id(), service.browse("arc", "north point", "photos", null).notes().getFirst().id());
        assertEquals("photo-1.webp", note.attachments().getFirst().name());
        assertTrue(note.attachments().getFirst().cover());
        assertTrue(note.attachments().stream().allMatch(a -> a.analysisStatus().equals("ready")));
        worker().processNext();
        verifyNoInteractions(ocr, vision);
        for (int i = 0; i < note.attachments().size(); i++) {
            String path = NOTES + "/" + note.id() + "/attachments/" + note.attachments().get(i).id();
            mvc.perform(get(path)).andExpect(content().contentType("image/webp"))
                    .andExpect(content().bytes(i == 1 ? LOSSLESS : WEBP));
            mvc.perform(get(path + "/thumbnail")).andExpect(status().isOk()).andExpect(content().contentType("image/png"));
            mvc.perform(get(path + "/thumbnail").with(user("other"))).andExpect(status().isNotFound());
        }
    }

    @Test
    void importedGalleryEnforcesCountAndByteLimitsBeforeReadingFiles() {
        var text = new CreateMemoryRequest("Coast", "");
        var photo = file("photo.webp", WEBP);
        var max = galleries.create("arc", text, Collections.nCopies(20, photo));
        assertEquals(20, max.attachments().size());
        var tooMany = assertThrows(ResponseStatusException.class,
                () -> galleries.create("arc", text, Collections.nCopies(21, photo)));
        assertEquals(413, tooMany.getStatusCode().value());
        var large = mock(org.springframework.web.multipart.MultipartFile.class);
        when(large.getSize()).thenReturn(8L * 1024 * 1024);
        var tooLarge = assertThrows(ResponseStatusException.class,
                () -> galleries.create("arc", text, Collections.nCopies(20, large)));
        assertEquals(413, tooLarge.getStatusCode().value());
        verify(large, never()).isEmpty();
    }

    @Test
    void ordinaryWebpUploadsStillQueueAnalysisAndRejectTruncatedRiffData() throws Exception {
        mvc.perform(multipart(NOTES).file("image", WEBP).param("title", "Beach").with(csrf()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.analysisStatus").value("pending"))
                .andExpect(jsonPath("$.attachments[0].name").value("photo.webp"));
        mvc.perform(multipart(NOTES).file("image", Arrays.copyOf(WEBP, WEBP.length - 8)).with(csrf()))
                .andExpect(status().is(422));
        byte[] oversized = WEBP.clone();
        java.nio.ByteBuffer.wrap(oversized).order(java.nio.ByteOrder.LITTLE_ENDIAN)
                .putShort(26, (short) 6000).putShort(28, (short) 6000);
        mvc.perform(multipart(NOTES).file("image", oversized).with(csrf())).andExpect(status().is(413));
    }

    @Test
    void editorAcceptsTwentyPhotosAndFourExtraAttachmentsAndRejectsOneMore() throws Exception {
        var request = multipart(NOTES);
        var manifest = new java.util.ArrayList<String>();
        for (int i = 0; i < 20; i++) {
            request.file(file("photo.webp", WEBP));
            manifest.add("{\"kind\":\"image\",\"file\":" + i + "}");
        }
        String article = "{\"kind\":\"web\",\"url\":\"https://example.test/path\"}";
        manifest.addAll(Collections.nCopies(4, article));
        mvc.perform(request.param("attachments", "[" + String.join(",", manifest) + "]").with(csrf()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.attachments.length()").value(24));
        mvc.perform(multipart(NOTES).param("attachments",
                "[" + String.join(",", Collections.nCopies(25, article)) + "]").with(csrf()))
                .andExpect(status().is(413));
    }

    @Test
    void independentlyIndexOrderAndRemoveImagesWithRevisionProtection() throws Exception {
        var first = image(0);
        var second = image(255);
        var response = mvc.perform(multipart(NOTES).file(file("one.png", first)).file(file("two.png", second))
                .param("attachments", """
                        [{"file":0,"kind":"image"},{"file":1,"kind":"image","cover":true}]
                        """).with(csrf()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.attachments.length()").value(2))
                .andExpect(jsonPath("$.attachments[1].cover").value(true))
                .andExpect(jsonPath("$.analysisStatus").value("pending")).andReturn().getResponse();
        var note = json.readValue(response.getContentAsByteArray(), Memory.class);
        var url = NOTES+"/"+note.id();
        var a = note.attachments().get(0).id();
        var b = note.attachments().get(1).id();
        var path = url+"/attachments/";
        mvc.perform(get(url+"/image")).andExpect(content().bytes(second));
        mvc.perform(get(path+a+"/thumbnail")).andExpect(status().isOk()).andExpect(content().contentType("image/png"));
        for (String suffix : List.of("", "/segments", "/thumbnail")) {
            mvc.perform(get(path+a+suffix).with(user("other"))).andExpect(status().isNotFound());
        }
        when(ocr.recognize(first)).thenReturn("Orchard Street");
        when(ocr.recognize(second)).thenReturn("灯塔");
        when(vision.describe(first, "en")).thenReturn(new PhotoCaptioner.Caption("Tree", "Autumn leaves", "树", "秋叶"));
        when(vision.describe(second, "en")).thenReturn(new PhotoCaptioner.Caption("Harbor", "Seaside", "港口", "海边"));
        var worker = worker();
        worker.processNext();
        assertEquals("pending", service.find("arc", note.id()).orElseThrow().analysisStatus());
        worker.processNext();
        var done = service.find("arc", note.id()).orElseThrow();
        assertEquals("ready", done.analysisStatus());
        assertEquals("Tree · Harbor", done.title());
        assertEquals("树 · 港口", done.alternateTitle());
        assertEquals(1, service.browse("arc", "Orchard", "photos", null).notes().size());
        mvc.perform(get(path+a+"/segments")).andExpect(jsonPath("$[0].position").value(1))
                .andExpect(jsonPath("$[0].text").value("Orchard Street\nAutumn leaves\n秋叶"));
        String both = "[{\"id\":"+b+"},{\"id\":"+a+",\"cover\":true}]";
        assertEquals(note.editRevision(), done.editRevision());
        assertTrue(done.revision() > note.revision());
        mvc.perform(multipart(HttpMethod.PUT, url).param("title", note.title()).param("titleUnchanged", "true")
                .param("attachments", both).param("revision", Long.toString(note.editRevision())).with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Harbor · Tree"))
                .andExpect(jsonPath("$.attachments[0].id").value((int)b));
        mvc.perform(multipart(HttpMethod.PUT, url).param("title", "Stale").param("attachments", both)
                .param("revision", Long.toString(done.editRevision())).with(csrf())).andExpect(status().isConflict());
        mvc.perform(get(url+"/image")).andExpect(content().bytes(first));
        var after = service.find("arc", note.id()).orElseThrow();
        mvc.perform(multipart(HttpMethod.PUT, url).param("title", "Merged").param("attachments", "[{\"id\":"+b+"}]")
                .param("revision", Long.toString(after.editRevision())).with(csrf())).andExpect(status().isOk());
        mvc.perform(get(path+a)).andExpect(status().isNotFound());
        assertEquals(0, service.browse("arc", "Orchard", "all", null).notes().size());
        assertEquals(1, service.imageUsage("arc").imageCount());
        assertTrue(service.delete("arc", note.id()));
        assertEquals(0, service.imageUsage("arc").usedBytes());
    }

    @Test
    void removingTheLastCaptionedImageFallsBackToTheSurvivingFileName() throws Exception {
        byte[] photo = image(255);
        byte[] pdf = "%PDF-1.7\nSynthetic".getBytes(StandardCharsets.US_ASCII);
        mvc.perform(multipart(NOTES).file(file("photo.png", photo)).file(file("agenda.pdf", pdf))
                .param("attachments", """
                        [{"file":0,"kind":"image"},{"file":1,"kind":"pdf"}]
                        """).with(csrf())).andExpect(status().isCreated());
        var saved = service.recent("arc").getFirst();
        when(ocr.recognize(photo)).thenReturn("");
        when(vision.describe(photo, "en")).thenReturn(new PhotoCaptioner.Caption("Tree", "Autumn", "树", "秋天"));
        when(media.pdf(pdf)).thenReturn(new MediaExtractor.Extraction("", List.of(new MediaExtractor.Segment(1, "Schedule"))));
        var worker = worker();
        worker.processNext();
        worker.processNext();
        var ready = service.find("arc", saved.id()).orElseThrow();
        assertEquals("Tree", ready.title());
        assertEquals("树", ready.alternateTitle());
        mvc.perform(multipart(HttpMethod.PUT, NOTES + "/" + saved.id())
                .param("title", ready.title()).param("titleUnchanged", "true")
                .param("revision", Long.toString(ready.editRevision()))
                .param("attachments", "[{\"id\":" + ready.attachments().getLast().id() + "}]").with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("agenda.pdf"))
                .andExpect(jsonPath("$.hasImage").value(false)).andExpect(jsonPath("$.alternateTitle").value(""));
        assertTrue(service.browse("arc", "Tree", "all", null).notes().isEmpty());
    }

    @Test
    void mediaSurvivesSearchAndPlaybackAndWebSnapshotUsesOnlyText() throws Exception {
        byte[] pdf = "%PDF-1.7\nSynthetic".getBytes(StandardCharsets.US_ASCII);
        byte[] sound = new byte[580000];
        System.arraycopy("RIFF1234WAVE".getBytes(StandardCharsets.US_ASCII), 0, sound, 0, 12);
        sound[524290] = 42;
        String url = "https://example.test/path";
        var response = mvc.perform(multipart(NOTES).file(file("work.pdf", pdf)).file(file("voice.wav", sound))
                .param("attachments", """
                        [{"file":0,"kind":"pdf"},{"file":1,"kind":"audio"},{"url":"https://example.test/path","kind":"web"}]
                        """).param("title", "Archive").with(csrf()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.voice").value(true))
                .andExpect(jsonPath("$.hasImage").value(false)).andExpect(jsonPath("$.analysisStatus").value("pending"))
                .andReturn().getResponse();
        var note = json.readValue(response.getContentAsByteArray(), Memory.class);
        String path = NOTES+"/"+note.id()+"/attachments/";
        String paper = path+note.attachments().get(0).id();
        String audio = path+note.attachments().get(1).id();
        String article = path+note.attachments().get(2).id();
        mvc.perform(get(paper)).andExpect(content().bytes(pdf));
        mvc.perform(get(audio)).andExpect(content().bytes(sound));
        mvc.perform(get(audio).header("Range", "bytes=524285-524295"))
                .andExpect(status().isPartialContent()).andExpect(header().string("Content-Range", "bytes 524285-524295/580000"))
                .andExpect(content().bytes(Arrays.copyOfRange(sound, 524285, 524296)));
        mvc.perform(get(audio).header("Range", "bytes=-4")).andExpect(content().bytes(new byte[4]));
        mvc.perform(get(audio).header("Range", "bytes=600000-")).andExpect(status().isRequestedRangeNotSatisfiable());
        mvc.perform(get(article)).andExpect(status().isNotFound());
        when(media.pdf(pdf)).thenReturn(new MediaExtractor.Extraction("", List.of(new MediaExtractor.Segment(9, "Persimmons"))));
        when(media.voice(sound)).thenReturn(new MediaExtractor.Extraction("", List.of(new MediaExtractor.Segment(2300, "录音"))));
        when(media.web(url)).thenReturn(new MediaExtractor.Extraction("Market", List.of(new MediaExtractor.Segment(1, "Turnips"))));
        var worker = worker();
        for (int i = 0;i < 3;i++) worker.processNext();
        var current = service.find("arc", note.id()).orElseThrow();
        assertEquals("Archive", current.title());
        assertEquals("Turnips", current.attachments().getLast().photoDescription());
        assertEquals("ready", current.analysisStatus());
        assertTrue(current.revision() > note.revision());
        mvc.perform(get(article)).andExpect(content().string("Turnips"));
        mvc.perform(get(paper+"/segments")).andExpect(jsonPath("$[0].position").value(9));
        mvc.perform(get(audio+"/segments")).andExpect(jsonPath("$[0].position").value(2300));
        assertEquals(1, service.browse("arc", "录音", "all", null).notes().size());
        assertEquals(1, service.browse("arc", "persimmons", "all", null).notes().size());
        assertEquals(1, service.browse("arc", "turnips", "all", null).notes().size());
        assertEquals(0, service.browse("other", "turnips", "all", null).notes().size());
        assertEquals(3, service.imageUsage("arc").attachmentCount());
        assertEquals(0, service.imageUsage("arc").imageCount());
        mvc.perform(delete(NOTES+"/"+note.id()).with(csrf())).andExpect(status().isNoContent());
        assertEquals(0, service.imageUsage("arc").usedBytes());
    }

    @Test
    void failedSnapshotKeepsUrlAndOwnerCanRetryWithoutLosingOriginals() throws Exception {
        String url = "https://example.test/unavailable#details";
        mvc.perform(multipart(NOTES).param("attachments", "[{\"kind\":\"web\",\"url\":\""+url+"\"}]")
                .with(csrf())).andExpect(status().isCreated());
        var note = service.recent("arc").getFirst();
        when(media.web(url)).thenThrow(new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT))
                .thenReturn(new MediaExtractor.Extraction("Cove", List.of(new MediaExtractor.Segment(1, "A quiet cove"))));
        var worker = worker();
        worker.processNext();
        var failed = service.find("arc", note.id()).orElseThrow();
        assertEquals("failed", failed.analysisStatus());
        assertEquals(url, failed.attachments().getFirst().sourceUrl());
        String retry = NOTES+"/"+note.id()+"/attachments/"+failed.attachments().getFirst().id()+"/retry";
        mvc.perform(post(retry).with(csrf()).with(user("other"))).andExpect(status().isNotFound());
        mvc.perform(post(retry)).andExpect(status().isForbidden());
        mvc.perform(post(retry).with(csrf())).andExpect(status().isAccepted());
        worker.processNext();
        assertEquals("Cove", service.find("arc", note.id()).orElseThrow().title());
    }

    @Test
    void invalidManifestCannotClaimAnExistingAttachmentOrSmuggleFiles() throws Exception {
        var note = service.create("other", new CreateMemoryRequest("Foreign", ""), new LocalOcr.Image("image/png", image(1), ""));
        String id = "[{\"id\":"+note.attachments().getFirst().id()+"}]";
        mvc.perform(multipart(NOTES).param("title", "Invalid").param("attachments", id).with(csrf()))
                .andExpect(status().isBadRequest());
        mvc.perform(multipart(NOTES).param("attachments", "[{broken").with(csrf())).andExpect(status().isBadRequest());
        mvc.perform(multipart(NOTES).file(file("spare.png", image(0))).param("attachments", "[]")
                .param("title", "Extra").param("content", "Unused").with(csrf())).andExpect(status().isBadRequest());
        mvc.perform(multipart(NOTES).file(file("fake.pdf", image(1)))
                .param("attachments", "[{\"file\":0,\"kind\":\"pdf\"}]").with(csrf())).andExpect(status().isUnsupportedMediaType());
    }

    @Test
    void staleTextEditsCoverReplacementsAndDeletesCannotLoseAnotherDevicesFiles() throws Exception {
        var note = service.create("arc", new CreateMemoryRequest("Title", "Initial"));
        String path = NOTES + "/" + note.id();
        String stale = path + "?revision=" + note.editRevision();
        String edit = "{\"title\":\"Title\",\"content\":\"Updated\"}";
        mvc.perform(put(stale).with(csrf()).contentType("application/json").content(edit))
                .andExpect(status().isOk()).andExpect(jsonPath("$.editRevision").value(1));
        byte[] original = image(255);
        mvc.perform(multipart(HttpMethod.PUT, path + "?revision=1").file("image", original)
                .param("title", "Photo").param("content", "Latest").with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.editRevision").value(2));
        mvc.perform(put(stale).with(csrf()).contentType("application/json").content(edit))
                .andExpect(status().isConflict());
        mvc.perform(multipart(HttpMethod.PUT, stale).file("image", image(0))
                .param("title", "Old").with(csrf())).andExpect(status().isConflict());
        mvc.perform(delete(stale).with(user("other")).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(delete(stale).with(csrf())).andExpect(status().isConflict());
        for (String bad : List.of("", "-1", "invalid", "999999999999999999999")) {
            mvc.perform(delete(path).param("revision", bad).with(csrf())).andExpect(status().isBadRequest());
        }
        mvc.perform(get(path)).andExpect(jsonPath("$.content").value("Latest"));
        mvc.perform(get(path + "/image")).andExpect(content().bytes(original));
        mvc.perform(delete(path + "?revision=2").with(csrf())).andExpect(status().isNoContent());
        assertEquals(0, service.imageUsage("arc").usedBytes());
    }
}
