package com.memora.memory;

import com.memora.account.Accounts;
import java.nio.file.Files;
import java.util.List;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
class PlaceController {
    private final JdbcClient db;
    private final Accounts accounts;
    private final NearbyPlaces places;
    private final LocalGazetteer gazetteer;
    private final OnlinePlaces online;

    PlaceController(JdbcClient db, Accounts accounts, NearbyPlaces places, LocalGazetteer gazetteer, OnlinePlaces online) {
        this.db = db;
        this.accounts = accounts;
        this.places = places;
        this.gazetteer = gazetteer;
        this.online = online;
    }

    record Pin(String label, String address, Double latitude, Double longitude, Long suggestionId) {}
    record Candidate(long id, long memoryId, String title, String label, String context,
                     List<LocalGazetteer.Match> matches) {}
    record Lookup(String label, String context) {}

    @GetMapping("/places")
    List<NearbyPlaces.Place> list(Authentication auth, @RequestParam(required=false) Long memoryId,
                                   @RequestParam(defaultValue="false") boolean includeUnlocated) {
        return places.list(accounts.requireUsername(auth),memoryId,includeUnlocated);
    }

    @PostMapping("/places/nearby")
    List<NearbyPlaces.Place> nearby(Authentication auth,@RequestBody NearbyPlaces.Area area) {
        return places.within(accounts.requireUsername(auth),area);
    }

    @GetMapping("/places/region")
    ResponseEntity<FileSystemResource> region(Authentication auth) throws java.io.IOException {
        accounts.requireUsername(auth);
        var path = gazetteer.region;
        if (!Files.isRegularFile(path) || Files.size(path)>25L*1024*1024) return ResponseEntity.noContent().build();
        return ResponseEntity.ok().contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(new FileSystemResource(path));
    }

    record OnlineQuery(String label, String provider) {}

    @GetMapping("/places/online")
    java.util.Map<String,String> onlineProvider(Authentication auth) {
        accounts.requireUsername(auth);
        return java.util.Map.of("provider",online.provider());
    }

    @PostMapping("/places/online")
    List<OnlinePlaces.Result> online(Authentication auth,@RequestBody OnlineQuery query) {
        String owner=accounts.requireUsername(auth);
        // A change of provider requires showing the updated privacy notice first.
        if (!online.provider().equals(query.provider)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        return online.search(owner,query.label);
    }

    @PostMapping("/places/lookup")
    List<LocalGazetteer.Match> lookup(Authentication auth,@RequestBody Lookup query) {
        String owner = accounts.requireUsername(auth);
        if (query.label==null || query.label.length()>240 || (query.context!=null && query.context.length()>240))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String input = query.label.strip();
        if (input.isEmpty()) return List.of();
        // Keep personal matches out of the installation-wide reference index.
        var matches = db.sql("""
                SELECT DISTINCT label,address,latitude,longitude FROM place_pins
                WHERE owner_name=? AND latitude IS NOT NULL
                AND (LOWER(address)=LOWER(?) OR LOWER(label)=LOWER(?))
                ORDER BY label,address,latitude,longitude LIMIT 6
                """).params(owner,input,input)
                .query((r,i) -> new LocalGazetteer.Match(r.getString(1),r.getString(2),
                        r.getDouble(3),r.getDouble(4),false,true)).list();
        var results = new java.util.ArrayList<>(matches);
        for (var candidate : gazetteer.search(input,query.context==null ? "" : query.context,false)) {
            if (results.size()>=6) break;
            if (matches.stream().noneMatch(p -> p.latitude()==candidate.latitude()
                    && p.longitude()==candidate.longitude() && p.label().equals(candidate.label())))
                results.add(candidate);
        }
        return results;
    }

    @GetMapping("/places/suggestions")
    List<Candidate> suggestions(Authentication auth,@RequestParam(required=false) Long memoryId) {
        String sql = """
                SELECT s.id,s.memory_id,m.title,s.label,s.context_text
                FROM place_suggestions s JOIN memories m ON m.id=s.memory_id AND m.owner_name=s.owner_name
                WHERE s.owner_name=? AND s.source_revision=m.content_revision
                """ + (memoryId==null ? "" : " AND s.memory_id=?") + " ORDER BY s.memory_id DESC,s.id LIMIT 20";
        var query = db.sql(sql).param(accounts.requireUsername(auth));
        if (memoryId!=null) query=query.param(memoryId);
        return query.query((r,i)->new Candidate(r.getLong(1),r.getLong(2),r.getString(3),r.getString(4),
                r.getString(5),memoryId==null ? List.of() : gazetteer.search(r.getString(4),r.getString(5),true))).list();
    }

    @DeleteMapping("/places/suggestions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void dismiss(Authentication auth,@PathVariable long id) {
        db.sql("DELETE FROM place_suggestions WHERE id=? AND owner_name=?")
                .params(id,accounts.requireUsername(auth)).update();
    }

    // Older clients edit the first pin. New clients use a stable pin ID for each operation.
    @GetMapping("/memories/{id}/place")
    ResponseEntity<NearbyPlaces.Place> get(Authentication auth, @PathVariable long id) {
        return places.list(accounts.requireUsername(auth),id,false).stream().findFirst()
                .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PutMapping({"/memories/{id}/place","/memories/{id}/place/{pinId}"})
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void pin(Authentication auth,@PathVariable long id,@PathVariable(required=false) Long pinId,@RequestBody Pin pin) {
        save(accounts.requireUsername(auth),id,pinId,pin,false);
    }

    @PostMapping("/memories/{id}/place")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void create(Authentication auth,@PathVariable long id,@RequestBody Pin pin) {
        save(accounts.requireUsername(auth),id,null,pin,true);
    }

    private void save(String owner,long id,Long pinId,Pin pin,boolean create) {
        String address = pin.address==null ? "" : pin.address.strip();
        boolean unlocated = pin.latitude==null && pin.longitude==null && !address.isBlank();
        if (pin.address!=null && (pin.address.length()>240 || pin.address.codePoints().anyMatch(Character::isISOControl)))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String rawLabel = pin.label==null || pin.label.isBlank()
                ? address.substring(0, Math.min(address.length(),120)) : pin.label;
        if (rawLabel.isBlank() || rawLabel.length()>120
                || rawLabel.codePoints().anyMatch(Character::isISOControl)
                || (!unlocated && !NearbyPlaces.valid(pin.latitude,pin.longitude))) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        long revision = db.sql("SELECT content_revision FROM memories WHERE owner_name=? AND id=? FOR UPDATE")
                .params(owner,id).query(Long.class).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (pin.suggestionId!=null && db.sql("""
                DELETE FROM place_suggestions WHERE owner_name=? AND memory_id=? AND source_revision=? AND id=?
                """).params(owner,id,revision,pin.suggestionId).update()!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if (!create && pinId==null) pinId=first(owner,id);
        String label=rawLabel.strip();
        // The note lock serializes duplicate checks even for null coordinates.
        String match = "SELECT id FROM place_pins WHERE owner_name=? AND memory_id=? AND label=? AND ";
        var duplicate = unlocated
                ? db.sql(match+"latitude IS NULL AND address=?").params(owner,id,label,address)
                : db.sql(match+"latitude=? AND longitude=?").params(owner,id,label,pin.latitude,pin.longitude);
        Long same = duplicate.query(Long.class).optional().orElse(null);
        if (same!=null) {
            if (pinId==null) return;
            if (!same.equals(pinId)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        if (pinId==null) {
            db.sql("INSERT INTO place_pins(owner_name,memory_id,label,address,latitude,longitude) VALUES (?,?,?,?,?,?)")
                    .params(owner,id,label,address,pin.latitude,pin.longitude).update();
        } else if (db.sql("""
                UPDATE place_pins SET label=?,address=COALESCE(?,address),latitude=?,longitude=?
                WHERE owner_name=? AND memory_id=? AND id=?
                """).params(label,pin.address==null ? null : address,pin.latitude,pin.longitude,owner,id,pinId).update()==0)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    private Long first(String owner,long id) {
        return db.sql("SELECT id FROM place_pins WHERE owner_name=? AND memory_id=? AND latitude IS NOT NULL ORDER BY id LIMIT 1")
                .params(owner,id).query(Long.class).optional().orElse(null);
    }

    @DeleteMapping({"/memories/{id}/place","/memories/{id}/place/{pinId}"})
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remove(Authentication auth,@PathVariable long id,@PathVariable(required=false) Long pinId) {
        var owner = accounts.requireUsername(auth);
        if (pinId==null) pinId=first(owner,id);
        if (pinId!=null) db.sql("DELETE FROM place_pins WHERE owner_name=? AND memory_id=? AND id=?")
                .params(owner,id,pinId).update();
    }
}
