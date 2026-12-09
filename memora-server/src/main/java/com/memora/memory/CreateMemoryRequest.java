package com.memora.memory;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.NotNull;

public record CreateMemoryRequest(
        @NotBlank @Size(max = 120) String title,
        @NotNull @Size(max = 10000) String content
) {}
