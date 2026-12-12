package com.memora.memory;

import java.time.Instant;

public record Memory(long id, String title, String content, Instant createdAt, boolean hasImage,
                     String recognizedText, String photoDescription, String analysisStatus,
                     String alternateLanguage, String alternateTitle, String alternateDescription,
                     boolean favorite, boolean voice) {}
