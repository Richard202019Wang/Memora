package com.memora.memory;

import java.time.Instant;
import java.util.List;

public record Memory(long id, String title, String content, Instant createdAt, boolean hasImage,
                     String recognizedText, String photoDescription, String analysisStatus,
                     String alternateLanguage, String alternateTitle, String alternateDescription,
                     boolean favorite, boolean voice, long revision, long editRevision, String purpose, boolean confirmedPurpose,
                     long purposeRevision, boolean organized, List<Attachment> attachments, Source source) {
    public record Source(String provider, String author, String url, String kind) {}

    public record Attachment(long id, String kind, String name, String mimeType, long size, boolean cover,
                             String analysisStatus, String recognizedText, String photoDescription,
                             String alternateLanguage, String alternateDescription, String sourceUrl) {}

    public record Segment(int ordinal, int position, String text) {}

    Memory withAttachments(List<Attachment> values) {
        return new Memory(id, title, content, createdAt, hasImage, recognizedText, photoDescription,
                analysisStatus, alternateLanguage, alternateTitle, alternateDescription,
                favorite, voice, revision, editRevision, purpose, confirmedPurpose, purposeRevision, organized, List.copyOf(values), source);
    }
}
