package com.memora.memory;

import java.util.List;
import java.util.stream.IntStream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** Saves an ordered gallery with the connector's existing, searchable note text. */
@Service
public class GalleryImport {
    private final MemoryService notes;
    private final LocalOcr images;

    public GalleryImport(MemoryService notes, LocalOcr images) {
        this.notes = notes;
        this.images = images;
    }

    public Memory create(String owner, CreateMemoryRequest note, List<MultipartFile> photos) {
        if (photos.isEmpty()) return notes.create(owner, note);
        if (photos.size() > Attachments.MAX_PHOTOS ||
                photos.stream().mapToLong(MultipartFile::getSize).sum() > Attachments.MAX_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        }
        // Each supplier decodes one file inside the note transaction. Null language stores the
        // validated original as ready without enqueuing OCR or vision work for every photo.
        var slots = IntStream.range(0, photos.size())
                .mapToObj(i -> new Attachments.Slot(null, i == 0,
                        () -> Attachments.photo("photo-" + (i + 1), images.read(photos.get(i), null))))
                .toList();
        return notes.createAttached(owner, note, false, false, slots);
    }
}
