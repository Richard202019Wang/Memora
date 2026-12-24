package com.memora.memory;

import java.util.Comparator;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class NearbyPlaces {
    public record Area(Double latitude,Double longitude,Double radiusKm) {}
    public record Place(long id,long memoryId,String title,String provider,String label,
                        String address,Double latitude,Double longitude,Double meters) {}
    private static final String SELECT = """
            SELECT p.id,p.memory_id,m.title,m.source_provider,p.label,p.address,p.latitude,p.longitude
            FROM place_pins p JOIN memories m ON m.owner_name=p.owner_name AND m.id=p.memory_id
            WHERE p.owner_name=?
            """;
    private static final RowMapper<Place> ROW = (r,i) -> new Place(r.getLong(1),r.getLong(2),r.getString(3),
            r.getString(4),r.getString(5),r.getString(6),r.getObject(7,Double.class),r.getObject(8,Double.class),null);
    private final JdbcClient db;
    private final javax.sql.DataSource datasource;
    private volatile Boolean spatial;

    public NearbyPlaces(JdbcClient db,javax.sql.DataSource datasource) {
        this.db=db;
        this.datasource=datasource;
    }

    boolean postgis() {
        if (spatial==null) {
            var jdbc=new org.springframework.jdbc.core.JdbcTemplate(datasource);
            spatial=jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Boolean>) connection -> {
                if (!"PostgreSQL".equals(connection.getMetaData().getDatabaseProductName())) return false;
                try (var statement=connection.prepareStatement("SELECT 1 FROM pg_extension WHERE extname='postgis'");
                     var rows=statement.executeQuery()) { return rows.next(); }
            });
        }
        return spatial;
    }

    List<Place> list(String owner,Long noteId,boolean includeUnlocated) {
        String sql = SELECT + (includeUnlocated ? "" : " AND p.latitude IS NOT NULL")
                + (noteId==null ? "" : " AND p.memory_id=?") + " ORDER BY p.memory_id DESC,p.id";
        var query = db.sql(sql).param(owner);
        if (noteId!=null) query=query.param(noteId);
        return query.query(ROW).list();
    }

    static boolean valid(Double lat,Double lon) {
        return lat!=null && lon!=null && Math.abs(lat)<=90 && Math.abs(lon)<=180;
    }

    public List<Place> within(String owner,Area area) {
        if (area==null || !valid(area.latitude,area.longitude) || area.radiusKm==null
                || !(area.radiusKm>0 && area.radiusKm<=500)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        double limit = area.radiusKm*1000;
        // The GiST index is optional. Both paths apply the same final spherical distance and cutoff.
        var candidates = postgis() ? db.sql(SELECT+"""
                AND p.latitude IS NOT NULL AND ST_DWithin(ST_SetSRID(ST_MakePoint(p.longitude,p.latitude),4326)::geography,
                               ST_SetSRID(ST_MakePoint(?,?),4326)::geography,?,false)
                """).params(owner,area.longitude,area.latitude,limit+1).query(ROW).list() : list(owner,null,false);
        return candidates.stream().map(p -> new Place(p.id,p.memoryId,p.title,p.provider,p.label,p.address,
                p.latitude,p.longitude,distance(area,p))).filter(p->p.meters<=limit)
                .sorted(Comparator.comparingDouble(Place::meters).thenComparingLong(Place::id)).toList();
    }

    private static double distance(Area a,Place b) {
        double y = Math.sin(Math.toRadians(a.latitude-b.latitude)/2);
        double x = Math.sin(Math.toRadians(a.longitude-b.longitude)/2);
        double h = y*y+Math.cos(Math.toRadians(a.latitude))*Math.cos(Math.toRadians(b.latitude))*x*x;
        return 2*6371008.8*Math.asin(Math.sqrt(Math.min(1,h)));
    }
}
