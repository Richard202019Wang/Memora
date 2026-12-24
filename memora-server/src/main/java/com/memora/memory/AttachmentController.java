package com.memora.memory;

import com.memora.account.Accounts;
import com.memora.media.MediaExtractor;
import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/v1/memories")
class AttachmentController {
    private final MemoryService notes;
    private final Accounts accounts;
    private final LocalOcr images;
    private final MediaExtractor media;
    private final ObjectMapper json;

    AttachmentController(MemoryService notes, Accounts accounts, LocalOcr images,
                         MediaExtractor media, ObjectMapper json) {
        this.notes = notes;
        this.accounts = accounts;
        this.images = images;
        this.media = media;
        this.json = json;
    }

    record Fields(String title, String content, String language, String attachments, Long revision, Boolean voice, Boolean titleUnchanged) {}
    private record Draft(CreateMemoryRequest text, boolean auto, List<Attachments.Slot> slots) {}

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE, params = "attachments")
    ResponseEntity<Memory> create(Authentication auth, @ModelAttribute Fields fields,
            @RequestParam(required = false) List<MultipartFile> files) {
        String owner = accounts.requireUsername(auth);
        Draft data = parse(fields, files);
        Memory saved = notes.createAttached(owner, data.text(), Boolean.TRUE.equals(fields.voice()), data.auto(), data.slots());
        return ResponseEntity.created(URI.create("/api/v1/memories/" + saved.id())).body(saved);
    }

    @PutMapping(path = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, params = "attachments")
    ResponseEntity<Memory> update(Authentication auth, @PathVariable long id, @ModelAttribute Fields fields,
            @RequestParam(required = false) List<MultipartFile> files) {
        String owner = accounts.requireUsername(auth);
        if (fields.revision() == null || fields.revision() < 0) throw invalid();
        Draft data = parse(fields, files);
        return ResponseEntity.of(notes.updateAttached(owner, id, fields.revision(), data.text(), data.auto(),
                Boolean.TRUE.equals(fields.titleUnchanged()), data.slots()));
    }

    @PostMapping("/{id}/attachments/{attachmentId}/retry")
    ResponseEntity<Void> retry(Authentication auth, @PathVariable long id, @PathVariable long attachmentId) {
        return notes.retryAnalysis(accounts.requireUsername(auth), id, attachmentId)
                ? ResponseEntity.accepted().build() : ResponseEntity.notFound().build();
    }

    private Draft parse(Fields fields, List<MultipartFile> incoming) {
        List<MultipartFile> files = incoming == null ? List.of() : incoming;
        String title = fields.title() == null ? "" : fields.title().strip();
        String content = fields.content() == null ? "" : fields.content().strip();
        if (title.length() > 120 || content.length() > 10000 || title.indexOf(0) >= 0 || content.indexOf(0) >= 0 ||
                fields.attachments() == null || fields.attachments().length() > 65536) throw invalid();
        String language = "zh".equals(fields.language()) ? "zh" : "en";
        JsonNode list;
        try {
            list = json.readTree(fields.attachments());
        } catch (tools.jackson.core.JacksonException ex) {
            throw invalid();
        }
        if (list == null || !list.isArray()) throw invalid();
        if (list.size() > Attachments.MAX_FILES || files.size() > Attachments.MAX_FILES
                || files.stream().mapToLong(MultipartFile::getSize).sum() > Attachments.MAX_BYTES)
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        boolean auto = title.isBlank();
        if (auto && list.isEmpty()) throw invalid();
        List<Attachments.Slot> slots = new ArrayList<>();
        var used = new HashSet<Integer>();
        for (var entry : list) {
            if (!entry.isObject() || (entry.has("cover") && !entry.get("cover").isBoolean())) throw invalid();
            boolean cover = entry.path("cover").asBoolean(false);
            if (entry.has("id")) {
                JsonNode id = entry.path("id");
                if (!id.isIntegralNumber() || !id.canConvertToLong() || id.longValue() <= 0
                        || entry.has("file") || entry.has("url")) throw invalid();
                slots.add(new Attachments.Slot(id.longValue(), cover, null));
                continue;
            }
            String kind = entry.path("kind").asString("");
            if ("web".equals(kind)) {
                if (cover || entry.has("file") || !entry.path("url").isString()) throw invalid();
                String url = media.validateUrl(entry.get("url").asString());
                String name = safeName(URI.create(url).getHost(), "web");
                slots.add(new Attachments.Slot(null, false, () -> new Attachments.Upload(
                        "web", name, "text/plain", null, url, language, "")));
                if (title.isEmpty()) title = name;
                continue;
            }
            var file = entry.path("file");
            if (!Set.of("image", "pdf", "audio").contains(kind) || entry.has("url") || !file.isIntegralNumber()
                    || !file.canConvertToInt() || file.intValue() < 0 || file.intValue() >= files.size()
                    || !used.add(file.intValue())) throw invalid();
            MultipartFile original = files.get(file.intValue());
            if (original.isEmpty()) throw invalid();
            String name = safeName(original.getOriginalFilename(), kind);
            slots.add(new Attachments.Slot(null, cover, () -> read(original, kind, name, language)));
            if (title.isEmpty()) title = kind.equals("image") ? (language.equals("zh") ? "照片" : "Photo") : name;
        }
        if (used.size() != files.size()) throw invalid();
        if (title.isEmpty()) title = language.equals("zh") ? "附件" : "Attachments";
        return new Draft(new CreateMemoryRequest(title, content), auto, slots);
    }

    private Attachments.Upload read(MultipartFile file, String kind, String name, String language) {
        if (kind.equals("image")) {
            var image = images.read(file, language);
            return new Attachments.Upload(kind, name, image.type(), image.bytes(), "", language, "");
        }
        if (file.getSize() > 30L*1024*1024) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        try {
            var bytes = file.getBytes();
            String mime;
            if (kind.equals("pdf")) {
                media.validatePdf(bytes);
                mime = "application/pdf";
            } else mime = media.audioType(bytes);
            return new Attachments.Upload(kind, name, mime, bytes, "", language, "");
        } catch (IOException ex) {
            throw invalid();
        }
    }

    private static String safeName(String name, String fallback) {
        if (name == null || name.isBlank()) return fallback;
        name = name.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/')+1).replaceAll("[\\p{Cc}\\p{Cf}]", "").strip();
        if (name.isBlank() || name.equals(".") || name.equals("..")) return fallback;
        if (name.length() > 120) name = name.substring(0, Character.isHighSurrogate(name.charAt(119)) ? 119 : 120);
        return name;
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid attachment list");
    }
}
