package com.memora.connector;

import com.memora.account.Accounts;
import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/youtube")
class YouTubeController {
    private final Accounts accounts;
    private final YouTubeApi api;
    private final YouTubeLibrary library;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String PENDING = "youtube.pending";

    YouTubeController(Accounts accounts, YouTubeApi api, YouTubeLibrary library) {
        this.accounts = accounts;
        this.api = api;
        this.library = library;
    }

    private record Pending(String owner, String state, String verifier, Instant expiry) {}
    record Selection(String playlist, int minutes) {}

    private String nonce() {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(RANDOM.generateSeed(32));
    }

    @GetMapping
    YouTubeLibrary.View view(Authentication auth, @RequestParam(defaultValue="") String q,
                             @RequestParam(defaultValue="0") int offset) {
        return library.view(accounts.requireUsername(auth),q,offset);
    }

    @PostMapping("/authorize")
    Map<String,String> authorize(Authentication auth, HttpSession session, @RequestParam boolean consent) {
        var owner = accounts.requireUsername(auth);
        if (!consent || !api.configured() || library.view(owner,"",0).connected()) throw Connections.conflict();
        var pending = new Pending(owner,nonce(),nonce(),Instant.now().plusSeconds(600));
        session.setAttribute(PENDING,pending);
        return Map.of("url",api.authorize(pending.state,pending.verifier));
    }

    @GetMapping("/callback")
    ResponseEntity<Void> callback(Authentication auth, HttpSession session,
            @RequestParam(defaultValue="") String state, @RequestParam(defaultValue="") String code) {
        String owner = accounts.requireUsername(auth);
        Pending pending;
        synchronized (session) {
            pending = (Pending)session.getAttribute(PENDING);
            if (pending == null || !pending.owner.equals(owner) || !pending.state.equals(state)
                    || pending.expiry.isBefore(Instant.now())) return back("expired");
            session.removeAttribute(PENDING);
        }
        if (code.isBlank()) return back("cancelled");
        try {
            library.connect(owner,api.exchange(code,pending.verifier));
            return back("");
        } catch (RuntimeException failure) {
            return back("failed");
        }
    }

    private ResponseEntity<Void> back(String result) {
        return ResponseEntity.status(303).header("Referrer-Policy","no-referrer")
                .location(URI.create("/" + (result.isEmpty() ? "" : "?youtube="+result) + "#youtube")).build();
    }

    @PutMapping
    void select(Authentication auth, @RequestBody Selection choice) {
        library.select(accounts.requireUsername(auth),choice.playlist,choice.minutes);
    }

    @PostMapping("/sync")
    void sync(Authentication auth) { library.sync(accounts.requireUsername(auth)); }

    @DeleteMapping
    Map<String,Boolean> disconnect(Authentication auth, HttpSession session) {
        session.removeAttribute(PENDING);
        return Map.of("revoked",library.disconnect(accounts.requireUsername(auth)));
    }
}
