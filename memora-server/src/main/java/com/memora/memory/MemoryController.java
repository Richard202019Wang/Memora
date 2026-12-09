package com.memora.memory;

import java.net.URI;
import com.memora.account.Accounts;
import org.springframework.security.core.Authentication;
import java.util.List;

import jakarta.validation.Valid;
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

    public MemoryController(MemoryService service, Accounts accounts) {
        this.accounts = accounts;
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<Memory> create(Authentication user, @Valid @RequestBody CreateMemoryRequest request) {
        Memory memory = service.create(accounts.requireUsername(user), request);
        return ResponseEntity.created(URI.create("/api/v1/memories/" + memory.id())).body(memory);
    }

    @GetMapping
    public List<Memory> recent(Authentication user) {
        return service.recent(accounts.requireUsername(user));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Memory> find(Authentication user, @PathVariable long id) {
        return ResponseEntity.of(service.find(accounts.requireUsername(user), id));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Memory> update(Authentication user, @PathVariable long id,
                                         @Valid @RequestBody CreateMemoryRequest input) {
        return ResponseEntity.of(service.update(accounts.requireUsername(user), id, input));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(Authentication user, @PathVariable long id) {
        return service.delete(accounts.requireUsername(user), id)
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
