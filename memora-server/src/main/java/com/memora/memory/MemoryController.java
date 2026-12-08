package com.memora.memory;

import java.net.URI;
import java.security.Principal;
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

    public MemoryController(MemoryService service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<Memory> create(Principal user, @Valid @RequestBody CreateMemoryRequest request) {
        Memory memory = service.create(user.getName(), request);
        return ResponseEntity.created(URI.create("/api/v1/memories/" + memory.id())).body(memory);
    }

    @GetMapping
    public List<Memory> recent(Principal user) {
        return service.recent(user.getName());
    }

    @GetMapping("/{id}")
    public ResponseEntity<Memory> find(Principal user, @PathVariable long id) {
        return ResponseEntity.of(service.find(user.getName(), id));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Memory> update(Principal user, @PathVariable long id,
                                         @Valid @RequestBody CreateMemoryRequest input) {
        return ResponseEntity.of(service.update(user.getName(), id, input));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(Principal user, @PathVariable long id) {
        return service.delete(user.getName(), id)
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
