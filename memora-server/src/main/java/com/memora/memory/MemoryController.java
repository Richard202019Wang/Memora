package com.memora.memory;

import java.net.URI;
import java.util.List;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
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
    public ResponseEntity<Memory> create(@Valid @RequestBody CreateMemoryRequest request) {
        Memory memory = service.create(request);
        return ResponseEntity.created(URI.create("/api/v1/memories/" + memory.id())).body(memory);
    }

    @GetMapping
    public List<Memory> recent() {
        return service.recent();
    }

    @GetMapping("/{id}")
    public ResponseEntity<Memory> find(@PathVariable long id) {
        return ResponseEntity.of(service.find(id));
    }
}
