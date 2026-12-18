package com.memora.memory;

import com.memora.account.Accounts;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** Only user-confirmed coordinates. Never send addresses or notebook text to a geocoder. */
@RestController
@RequestMapping("/api/v1")
class PlaceController {
    private final JdbcClient db;
    private final Accounts accounts;

    PlaceController(JdbcClient db, Accounts accounts) {
        this.db = db;
        this.accounts = accounts;
    }

    record Pin(String label, Double latitude, Double longitude) {}
    record Place(long memoryId, String title, String provider, String label, double latitude, double longitude) {}

    private static final String LOOKUP = """
            SELECT p.memory_id,m.title,m.source_provider,p.label,p.latitude,p.longitude
            FROM note_places p JOIN memories m ON m.owner_name=p.owner_name AND m.id=p.memory_id
            WHERE p.owner_name=?
            """;
    private static final RowMapper<Place> ROW = (r,i) -> new Place(r.getLong(1),r.getString(2),
            r.getString(3),r.getString(4),r.getDouble(5),r.getDouble(6));

    @GetMapping("/places")
    List<Place> list(Authentication auth) {
        return db.sql(LOOKUP+" ORDER BY p.memory_id DESC").param(accounts.requireUsername(auth)).query(ROW).list();
    }

    @GetMapping("/memories/{id}/place")
    ResponseEntity<Place> get(Authentication auth, @PathVariable long id) {
        return db.sql(LOOKUP+" AND p.memory_id=?").params(accounts.requireUsername(auth),id).query(ROW).optional()
                .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PutMapping("/memories/{id}/place")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void pin(Authentication auth, @PathVariable long id, @RequestBody Pin pin) {
        if (pin.label == null || pin.label.isBlank() || pin.label.length() > 120
                || pin.label.codePoints().anyMatch(Character::isISOControl)
                || pin.latitude == null || !Double.isFinite(pin.latitude) || Math.abs(pin.latitude)>90
                || pin.longitude == null || !Double.isFinite(pin.longitude) || Math.abs(pin.longitude)>180) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        String owner = accounts.requireUsername(auth);
        if (db.sql("SELECT id FROM memories WHERE owner_name=? AND id=? FOR UPDATE")
                .params(owner,id).query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if (db.sql("UPDATE note_places SET label=?,latitude=?,longitude=? WHERE owner_name=? AND memory_id=?")
                .params(pin.label.strip(),pin.latitude,pin.longitude,owner,id).update()==0) {
            db.sql("INSERT INTO note_places(owner_name,memory_id,label,latitude,longitude) VALUES (?,?,?,?,?)")
                    .params(owner,id,pin.label.strip(),pin.latitude,pin.longitude).update();
        }
    }

    @DeleteMapping("/memories/{id}/place")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remove(Authentication auth, @PathVariable long id) {
        db.sql("DELETE FROM note_places WHERE owner_name=? AND memory_id=?")
                .params(accounts.requireUsername(auth),id).update();
    }
}
