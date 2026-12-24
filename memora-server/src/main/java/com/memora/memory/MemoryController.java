package com.memora.memory;

import java.net.URI;
import org.springframework.http.MediaType;
import org.springframework.http.CacheControl;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;
import com.memora.account.Accounts;
import org.springframework.security.core.Authentication;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.JsonNode;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/memories")
public class MemoryController {
    private final MemoryService service;

    private final Accounts accounts;
    private final LocalOcr ocr;


    public MemoryController(MemoryService service, Accounts accounts, LocalOcr ocr) {
        this.ocr = ocr;
        this.accounts = accounts;
        this.service = service;
    }

    public record NewNote(@NotBlank @Size(max = 120) String title,
                          @NotNull @Size(max = 10000) String content, Boolean voice) {}

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Memory> create(Authentication user, @Valid @RequestBody NewNote request) {
        var input = new CreateMemoryRequest(request.title(), request.content());
        Memory memory = service.create(accounts.requireUsername(user), input, null, Boolean.TRUE.equals(request.voice()));
        return ResponseEntity.created(URI.create("/api/v1/memories/" + memory.id())).body(memory);
    }

    @GetMapping
    public List<Memory> recent(Authentication user) {
        return service.recent(accounts.requireUsername(user));
    }

    @GetMapping("/browse")
    public MemoryService.Page browse(Authentication user, @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "all") String type, @RequestParam(required = false) Long before,
            @RequestParam(defaultValue = "") String purpose, @RequestParam(defaultValue = "") String source) {
        if (!source.matches("[a-z0-9_-]{0,32}") || purpose.length() > 48 || purpose.indexOf(0) >= 0 || q.length() > 200 || !List.of("all", "photos", "text", "favorites", "voice").contains(type)
                || (before != null && before < 1) || q.indexOf(0) >= 0) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST);
        }
        return service.browse(accounts.requireUsername(user), q.strip(), type, before, purpose, source);
    }

    @GetMapping("/{id}")
    public ResponseEntity<Memory> find(Authentication user, @PathVariable long id) {
        return ResponseEntity.of(service.find(accounts.requireUsername(user), id));
    }

    @PutMapping(path = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Memory> update(Authentication user, @PathVariable long id,
                                         @Valid @RequestBody CreateMemoryRequest input,
                                         @RequestParam(required = false) String revision) {
        return ResponseEntity.of(service.update(accounts.requireUsername(user), id, input, null, parseRevision(revision)));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE, params = "!attachments")
    public ResponseEntity<Memory> createWithImage(Authentication user, @Valid @ModelAttribute PhotoFields fields,
            @RequestParam MultipartFile image, @RequestParam(defaultValue = "en") String language,
            @RequestParam(defaultValue = "false") boolean voice) {
        String owner = accounts.requireUsername(user);
        var photo = prepare(fields, image, language);
        var memory = service.create(owner, photo.input(), photo.image(), voice);
        return ResponseEntity.created(URI.create("/api/v1/memories/" + memory.id())).body(memory);
    }

    @PutMapping(path = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, params = "!attachments")
    public ResponseEntity<Memory> updateWithImage(Authentication user, @PathVariable long id,
            @Valid @ModelAttribute PhotoFields fields, @RequestParam MultipartFile image,
            @RequestParam(defaultValue = "en") String language, @RequestParam(required = false) String revision) {
        String owner = accounts.requireUsername(user);
        if (service.find(owner, id).isEmpty()) return ResponseEntity.notFound().build();
        var photo = prepare(fields, image, language);
        return ResponseEntity.of(service.update(owner, id, photo.input(), photo.image(), parseRevision(revision)));
    }

    public record PhotoFields(@Size(max=120) String title,
                             @Size(max=10000) String content) {}
    private record Prepared(CreateMemoryRequest input, LocalOcr.Image image) {}

    private Prepared prepare(PhotoFields fields, MultipartFile file, String language) {
        String title = fields.title();
        boolean autoTitle = title == null || title.isBlank();
        String locale = "zh".equals(language) ? "zh" : "en";
        var image = ocr.read(file, autoTitle ? locale : "");
        if (autoTitle) title = "zh".equals(locale) ? "照片" : "Photo";
        return new Prepared(new CreateMemoryRequest(title, fields.content() == null ? "" : fields.content()), image);
    }

    @PutMapping(path = "/{id}/favorite", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> favorite(Authentication user, @PathVariable long id, @RequestBody JsonNode request) {
        var value = request.path("favorite");
        if (!value.isBoolean()) return ResponseEntity.badRequest().build();
        return service.setFavorite(accounts.requireUsername(user), id, value.booleanValue())
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    @PostMapping("/{id}/retry-analysis")
    public ResponseEntity<Void> retryAnalysis(Authentication user, @PathVariable long id) {
        return service.retryAnalysis(accounts.requireUsername(user), id)
                ? ResponseEntity.accepted().build() : ResponseEntity.notFound().build();
    }

    @GetMapping("/{id}/image")
    public ResponseEntity<byte[]> image(Authentication user, @PathVariable long id) {
        return service.original(accounts.requireUsername(user), id)
                .map(original -> ResponseEntity.ok().cacheControl(CacheControl.noStore())
                        .contentType(MediaType.parseMediaType(original.type())).body(original.bytes()))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(Authentication user, @PathVariable long id,
                                       @RequestParam(required = false) String revision) {
        return service.delete(accounts.requireUsername(user), id, parseRevision(revision))
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    // A missing token is a legacy request. A blank or malformed one must not bypass conflict detection.
    private static Long parseRevision(String token) {
        if (token == null) return null;
        try {
            long value = Long.parseLong(token);
            if (value >= 0) return value;
        } catch (NumberFormatException ignored) {
            // Return the same response for malformed, negative and out-of-range tokens.
        }
        throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST);
    }
}
