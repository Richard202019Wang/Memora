package com.memora.memory;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;
import java.util.SequencedMap;

import org.springframework.stereotype.Service;

@Service
public class MemoryService {
    // Lesson 1: a single in-memory store. Restarting the server clears it.
    private final SequencedMap<Long, Memory> memories = new LinkedHashMap<>();
    private long nextId = 1;

    public synchronized Memory create(CreateMemoryRequest request) {
        var memory = new Memory(nextId++, request.title().strip(), request.content().strip(), Instant.now());
        memories.put(memory.id(), memory);
        return memory;
    }

    public synchronized List<Memory> recent() {
        return memories.reversed().values().stream().limit(20).toList();
    }

    public synchronized Optional<Memory> find(long id) {
        return Optional.ofNullable(memories.get(id));
    }
}
