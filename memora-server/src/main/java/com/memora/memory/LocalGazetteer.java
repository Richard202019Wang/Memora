package com.memora.memory;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.text.Normalizer;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

/** Read-only reference data shared by the installation. Never populated from private pins. */
@Service
class LocalGazetteer {
    record Match(String label, String area, double latitude, double longitude, boolean city) {}
    private record Entry(Match match, List<String> names, String area, int rank) {}
    private record Ranked(Match match, int score) {}
    private static final java.util.regex.Pattern NON_WORD = java.util.regex.Pattern.compile("[^\\p{L}\\p{N}]");
    private final List<Entry> entries = new ArrayList<>();
    final Path region;

    LocalGazetteer(@Value("${memora.maps.directory:${user.home}/.memora-maps}") String directory) throws IOException {
        var root = Path.of(directory);
        region = root.resolve("region.geojson");
        load(new ClassPathResource("places/cities.tsv").getInputStream());
        var file = root.resolve("places.tsv");
        if (Files.isRegularFile(file) && Files.size(file) <= 12L*1024*1024) load(Files.newInputStream(file));
    }

    private void load(InputStream stream) throws IOException {
        try (var reader = new BufferedReader(new InputStreamReader(stream,StandardCharsets.UTF_8))) {
            for (String line; (line=reader.readLine()) != null && entries.size()<110000;) {
                String[] v = line.split("\t");
                if (v.length < 5 || line.length()>1500 || v[4].isBlank()) continue;
                try {
                    int rank = Integer.parseInt(v[0]);
                    var item = new Match(v[4],v[1],Double.parseDouble(v[2]),Double.parseDouble(v[3]),rank>=0);
                    if (!(Math.abs(item.latitude)<=90 && Math.abs(item.longitude)<=180)) continue;
                    var names = Arrays.stream(v,4,v.length).map(LocalGazetteer::key).filter(n -> !n.isEmpty()).distinct().toList();
                    entries.add(new Entry(item,names,key(item.area),rank));
                } catch (NumberFormatException ignored) { /* Ignore malformed reference data. */ }
            }
        }
    }

    private static String key(String s) {
        String decomposed = Normalizer.normalize(s,Normalizer.Form.NFD).toLowerCase(Locale.ROOT);
        return NON_WORD.matcher(decomposed).replaceAll("");
    }

    List<Match> search(String label,String context,boolean exact) {
        String q = key(label), area = key(context);
        if (q.isEmpty()) return List.of();
        var found = new ArrayList<Ranked>();
        for (var entry : entries) {
            int score = 0;
            for (String name : entry.names) {
                if (name.equals(q)) { score=100; break; }
                if (!exact && name.startsWith(q)) score=50;
            }
            if (score==0 && !entry.match.city && entry.area.equals(q)) score=90;
            if (score==0) continue;
            if (!area.isEmpty() && !entry.area.isEmpty() && (entry.area.contains(area) || area.contains(entry.area))) score+=20;
            found.add(new Ranked(entry.match,score - Math.min(10, Math.max(0,entry.rank))));
        }
        return found.stream().sorted(Comparator.comparingInt(Ranked::score).reversed())
                .map(Ranked::match).distinct().limit(6).toList();
    }
}
