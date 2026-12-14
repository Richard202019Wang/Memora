package com.memora.media;

import java.io.IOException;
import java.util.List;

import com.memora.account.Accounts;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** Small, editable previews. The separate archive workflow keeps the uploaded bytes. */
@RestController
@RequestMapping("/api/v1/media")
class MediaController {
    private final Accounts accounts;
    private final MediaExtractor extractor;

    MediaController(Accounts accounts, MediaExtractor extractor) {
        this.accounts = accounts;
        this.extractor = extractor;
    }

    record Capabilities(boolean pdf, boolean voice) {}
    record Preview(String text, List<MediaExtractor.Segment> segments) {}

    @GetMapping
    Capabilities capabilities(Authentication auth) {
        accounts.requireUsername(auth);
        return new Capabilities(extractor.pdfInstalled(), extractor.voiceInstalled());
    }

    @PostMapping(value = "/{kind:pdf|voice}", consumes = "multipart/form-data")
    Preview preview(Authentication auth, @PathVariable String kind, @RequestPart("file") MultipartFile file) {
        accounts.requireUsername(auth);
        boolean voice = kind.equals("voice");
        if (file.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if (file.getSize() > (voice ? 44 + 90 * 32000 : 10 * 1024 * 1024)) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        }
        try {
            byte[] input = file.getBytes();
            if (voice) MediaExtractor.checkWave(input);
            var result = voice ? extractor.voice(input) : extractor.pdf(input, true);
            var text = result.text();
            if (text.length() > 10_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            return new Preview(text, result.segments());
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }
}
