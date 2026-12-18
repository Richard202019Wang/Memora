package com.memora.connector;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/connector-agent")
class AgentController {
    private final Connections connections;
    private final SourceImports imports;

    AgentController(Connections connections, SourceImports imports) {
        this.connections = connections;
        this.imports = imports;
    }

    // No cookies or user-supplied Memora usernames. Agent credentials cannot authenticate as a web user.
    private String token(HttpServletRequest request) {
        String auth = request.getHeader("Authorization");
        if (auth == null || !auth.matches("Bearer ([0-9a-f]{32}|[0-9a-f]{64})")
                || !Set.of("127.0.0.1", "::1", "0:0:0:0:0:0:0:1").contains(request.getRemoteAddr())
                || request.getHeader("Origin") != null || request.getHeader("Forwarded") != null
                || request.getHeader("X-Forwarded-For") != null) throw Connections.unauthorized();
        return auth.substring(7);
    }

    @PostMapping("/exchange")
    Connections.Credentials exchange(HttpServletRequest request) {
        return connections.exchange(token(request));
    }

    @PostMapping("/poll")
    Connections.Work poll(HttpServletRequest request) {
        return connections.poll(token(request));
    }

    record Run(String run, String account) {}

    @PostMapping("/heartbeat")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void heartbeat(HttpServletRequest request, @RequestBody Run run) {
        connections.requireRun(token(request), run.run);
    }

    @PostMapping("/known")
    List<String> known(HttpServletRequest request, @RequestBody Run run) {
        return connections.known(token(request), run.run, run.account);
    }

    @PostMapping(path="/item", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    Map<String,Boolean> item(HttpServletRequest request, @RequestPart("item") SourceImports.Item item,
            @RequestParam(required=false) List<MultipartFile> images) {
        return Map.of("created", imports.ingest(token(request), item, images == null ? List.of() : images));
    }

    @PostMapping("/finish")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void finish(HttpServletRequest request, @RequestBody Connections.Result result) {
        connections.finish(token(request), result);
    }
}
