package com.memora.memory;

import java.time.Instant;
import java.util.List;

public record Memory(long id, String title, String content, Instant createdAt, boolean hasImage,
                     String recognizedText, String photoDescription, String analysisStatus,
                     String alternateLanguage, String alternateTitle, String alternateDescription,
                     boolean favorite, boolean voice, long revision, long editRevision, List<Attachment> attachments) {
    public record Attachment(long id, String kind, String name, String mimeType, long size, boolean cover,
                             String analysisStatus, String recognizedText, String photoDescription,
                             String alternateLanguage, String alternateDescription, String sourceUrl) {}

    public record Segment(int ordinal, int position, String text) {}

    Memory withAttachments(List<Attachment> values) {
        return new Memory(id, title, content, createdAt, hasImage, recognizedText, photoDescription,
                analysisStatus, alternateLanguage, alternateTitle, alternateDescription,
                favorite, voice, revision, editRevision, List.copyOf(values));
    }
}
