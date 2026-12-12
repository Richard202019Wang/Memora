package com.memora.memory;

import com.memora.account.Accounts;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class StorageController {
    private final Accounts accounts;
    private final MemoryService service;

    StorageController(Accounts accounts, MemoryService service) {
        this.accounts = accounts;
        this.service = service;
    }

    @GetMapping("/api/v1/profile/storage")
    MemoryService.ImageUsage imageUsage(Authentication auth) {
        return service.imageUsage(accounts.requireUsername(auth));
    }
}
