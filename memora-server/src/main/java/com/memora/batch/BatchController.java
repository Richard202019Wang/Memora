package com.memora.batch;

import com.memora.account.Accounts;
import com.memora.memory.CreateMemoryRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/imports")
class BatchController {
    record Input(@NotNull UUID requestId,
                 @NotNull @Size(min = 1, max = 50) List<@NotNull @Valid CreateMemoryRequest> notes) {}

    private final Accounts accounts;
    private final BatchImports imports;

    BatchController(Accounts accounts, BatchImports imports) {
        this.accounts = accounts;
        this.imports = imports;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    BatchImports.Receipt submit(Authentication auth, @Valid @RequestBody Input input) {
        return imports.submit(accounts.requireUsername(auth), input);
    }

    @GetMapping("/latest")
    ResponseEntity<BatchImports.Receipt> latest(Authentication auth) {
        return imports.latest(accounts.requireUsername(auth))
                .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/{id}")
    BatchImports.Receipt read(Authentication auth, @PathVariable UUID id) {
        return imports.read(accounts.requireUsername(auth), id);
    }

    @PostMapping("/{id}/retry")
    BatchImports.Receipt retry(Authentication auth, @PathVariable UUID id) {
        return imports.retry(accounts.requireUsername(auth), id);
    }

    @DeleteMapping("/{id}")
    BatchImports.Receipt stop(Authentication auth, @PathVariable UUID id) {
        return imports.stop(accounts.requireUsername(auth), id);
    }
}
