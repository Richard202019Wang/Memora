package com.memora.connector;

import com.memora.account.Accounts;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/connectors")
class ConnectionsController {
    private final Accounts accounts;
    private final Connections connections;

    ConnectionsController(Accounts accounts, Connections connections) {
        this.accounts = accounts;
        this.connections = connections;
    }

    @GetMapping
    List<Connections.View> list(Authentication user) {
        return connections.views(accounts.requireUsername(user));
    }

    @PostMapping("/{provider}/pair")
    Connections.Pairing pair(Authentication user, @PathVariable String provider) {
        return connections.pair(accounts.requireUsername(user), provider);
    }

    record Settings(Integer intervalMinutes) {}

    @PutMapping("/{provider}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void settings(Authentication user, @PathVariable String provider, @RequestBody Settings settings) {
        connections.settings(accounts.requireUsername(user), provider, settings.intervalMinutes());
    }

    @PostMapping("/{provider}/sync")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void queue(Authentication user, @PathVariable String provider) {
        connections.queue(accounts.requireUsername(user), provider);
    }

    @DeleteMapping("/{provider}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void disconnect(Authentication user, @PathVariable String provider) {
        connections.disconnect(accounts.requireUsername(user), provider);
    }
}
