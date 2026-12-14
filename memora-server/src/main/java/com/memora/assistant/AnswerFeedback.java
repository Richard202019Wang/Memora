package com.memora.assistant;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class AnswerFeedback {
    record Source(long id, String title, long revision) {}
    record Note(long id, String title, String excerpt, boolean hasImage, long revision) {}
    record Entry(long id, String question, String kind, String answer, String reason, List<Source> sources,
                 List<Source> rejected, boolean stale, Instant updatedAt, long revision) {}
    record Correction(long id, String question, String answer, String reason) {}
    record Match(long id, long revision) {}

    private final JdbcClient db;
    private final FeedbackMatcher matcher;

    AnswerFeedback(JdbcClient db, FeedbackMatcher matcher) {
        this.db = db;
        this.matcher = matcher;
    }

    private static final String PREVIEW = """
            SUBSTRING(COALESCE(NULLIF(m.content,''),NULLIF(m.photo_description,''),NULLIF(m.ocr_text,''),m.title),1,320)
            """;

    List<Note> notes(String owner, String query) {
        String needle = query.replace("!", "!!").replace("%", "!%").replace("_", "!_");
        return db.sql("""
                SELECT m.id,m.title,%s,m.image_type IS NOT NULL,m.content_revision FROM memories m
                WHERE m.owner_name=? AND LOWER(CONCAT_WS(' ',m.title,m.content,m.photo_description,m.ocr_text,
                    m.alternate_title,m.alternate_description)) LIKE LOWER(?) ESCAPE '!'
                ORDER BY m.id DESC LIMIT 50
                """.formatted(PREVIEW)).params(owner, "%" + needle + "%")
                .query((r,n) -> new Note(r.getLong(1), r.getString(2), r.getString(3), r.getBoolean(4), r.getLong(5))).list();
    }

    void validate(FeedbackController.Input input) {
        var ids = new HashSet<>(input.sourceIds());
        ids.addAll(input.rejectedIds());
        if (ids.size() != input.sourceIds().size() + input.rejectedIds().size()
                || input.kind().equals("correction") && input.sourceIds().isEmpty() && input.answer().isBlank()
                || input.question().contains("\0") || input.answer().contains("\0") || input.reason().contains("\0")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
    }

    @Transactional
    Entry save(String owner, Long id, FeedbackController.Input input, String vector) {
        String question = input.question().strip();
        // Serialize conflicting submissions from the same account without locking any other notebooks.
        db.sql("SELECT username FROM accounts WHERE username=? FOR UPDATE").param(owner).query(String.class).single();
        if (id != null) {
            long revision = db.sql("SELECT revision FROM answer_feedback WHERE id=? AND owner_name=? FOR UPDATE")
                    .params(id, owner).query(Long.class).optional()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
            if (input.revision() == null || input.revision() != revision) throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        var previous = db.sql("SELECT id,kind FROM answer_feedback WHERE owner_name=? AND question=? FOR UPDATE")
                .params(owner, question).query((r,n) -> {
                    boolean protectedCorrection = r.getString(2).equals("correction")
                            && (id == null || !input.kind().equals("correction"));
                    if (protectedCorrection || (id != null && id != r.getLong(1))) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT);
                    }
                    return r.getLong(1);
                }).optional().orElse(id);

        long key;
        if (previous == null) {
            var generated = new GeneratedKeyHolder();
            db.sql("INSERT INTO answer_feedback(owner_name,question,kind,answer,reason) VALUES (?,?,?,?,?)")
                    .params(owner, question, input.kind(), input.answer(), input.reason()).update(generated, "id");
            key = generated.getKey().longValue();
        } else {
            key = previous;
            db.sql("""
                    UPDATE answer_feedback SET question=?, kind=?, answer=?, reason=?,
                        updated_at=CURRENT_TIMESTAMP, revision=revision+1 WHERE id=? AND owner_name=?
                    """).params(question, input.kind(), input.answer(), input.reason(), key, owner).update();
            db.sql("DELETE FROM feedback_sources WHERE feedback_id=?").param(key).update();
        }

        var references = new ArrayList<>(input.sourceIds());
        references.addAll(input.rejectedIds());
        if (!references.isEmpty()) {
            var versions = new LinkedHashMap<Long,Long>();
            db.sql("""
                    SELECT id,content_revision FROM memories WHERE owner_name=:owner AND id IN (:ids)
                    ORDER BY id FOR UPDATE
                    """).param("owner",owner).param("ids",references)
                    .query((r,n) -> java.util.Map.entry(r.getLong(1), r.getLong(2))).list()
                    .forEach(v -> versions.put(v.getKey(), v.getValue()));
            if (references.size() != versions.size() || input.sourceVersions() != null
                    && !input.sourceVersions().entrySet().containsAll(versions.entrySet())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT);
            }
            for (int i = 0; i < references.size(); ++i) {
                long note = references.get(i);
                db.sql("""
                        INSERT INTO feedback_sources(feedback_id,ordinal,memory_id,content_revision,rejected)
                        VALUES (?,?,?,?,?)
                        """).params(key, i, note, versions.get(note), i >= input.sourceIds().size()).update();
            }
        }
        if (input.kind().equals("correction")) matcher.replace(key, vector);
        return get(owner, key);
    }

    @Transactional
    void delete(String owner, long id, long revision) {
        int count = db.sql("DELETE FROM answer_feedback WHERE owner_name=? AND id=? AND revision=?")
                .params(owner, id, revision).update();
        if (count == 0) {
            boolean exists = db.sql("SELECT COUNT(*) FROM answer_feedback WHERE owner_name=? AND id=?")
                    .params(owner, id).query(Long.class).single() > 0;
            throw new ResponseStatusException(exists ? HttpStatus.CONFLICT : HttpStatus.NOT_FOUND);
        }
    }

    List<Entry> list(String owner) {
        return load(owner, null).stream().map(Snapshot::entry).toList();
    }

    Entry get(String owner, long id) {
        return load(owner, id).stream().findFirst().map(Snapshot::entry)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private record Snapshot(Entry entry, List<NotebookAssistant.Finding> citations) {}

    private List<Snapshot> load(String owner, Long id) {
        // Re-fetch citations in the same query as their revision check. Deleted references signal
        // staleness without returning a cached title or content from an inaccessible note.
        String sql = """
                SELECT f.id,f.question,f.kind,f.answer,f.reason,f.updated_at,f.revision,
                    s.ordinal,s.rejected,s.content_revision,m.id,m.title,m.content_revision,%s
                FROM answer_feedback f LEFT JOIN feedback_sources s ON s.feedback_id=f.id
                LEFT JOIN memories m ON m.id=s.memory_id AND m.owner_name=f.owner_name
                WHERE f.owner_name=:owner %s ORDER BY f.updated_at DESC,f.id DESC,s.ordinal
                """.formatted(id == null ? "NULL" : PREVIEW, id == null ? "" : "AND f.id=:id");
        var query = db.sql(sql).param("owner",owner);
        if (id != null) query = query.param("id",id);
        return query.query(rs -> {
            List<Snapshot> rows = new ArrayList<>();
            boolean more = rs.next();
            while (more) {
                long key = rs.getLong(1);
                String question = rs.getString(2), kind = rs.getString(3), answer = rs.getString(4), reason = rs.getString(5);
                Instant updated = rs.getTimestamp(6).toInstant();
                long revision = rs.getLong(7);
                List<Source> sources = new ArrayList<>(), rejected = new ArrayList<>();
                var citations = new ArrayList<NotebookAssistant.Finding>();
                boolean stale = false;
                do {
                    if (rs.getObject(8) != null) {
                        if (rs.getObject(11) == null) {
                            stale = true;
                        } else {
                            stale |= rs.getLong(10) != rs.getLong(13);
                            var source = new Source(rs.getLong(11), rs.getString(12), rs.getLong(13));
                            if (rs.getBoolean(9)) rejected.add(source);
                            else {
                                sources.add(source);
                                String quote = rs.getString(14);
                                if (quote != null) citations.add(new NotebookAssistant.Finding(quote,
                                        new NotebookAssistant.Citation(source.id(), source.title(), quote)));
                            }
                        }
                    }
                    more = rs.next();
                } while (more && key == rs.getLong(1));
                rows.add(new Snapshot(new Entry(key, question, kind, answer, reason, sources, rejected, stale, updated,
                        revision), citations));
            }
            return rows;
        });
    }

    Optional<Match> match(String owner, String question) {
        // No model call for owners without corrections, exact matches, or an explicit vote on this question.
        record Decision(Match match, String question, String kind) {}
        var row = db.sql("""
                SELECT id,revision,question,kind FROM answer_feedback WHERE owner_name=?
                AND (question=? OR kind='correction') ORDER BY CASE WHEN question=? THEN 0 ELSE 1 END LIMIT 1
                """).params(owner,question,question).query((r,n) -> new Decision(
                        new Match(r.getLong(1), r.getLong(2)), r.getString(3), r.getString(4))).optional();
        if (row.isEmpty() || !row.get().kind().equals("correction")) return Optional.empty();
        if (question.equals(row.get().question())) return Optional.of(row.get().match());
        return matcher.paraphrase(owner, question);
    }

    NotebookAssistant.Answer apply(String owner, Match match, NotebookAssistant.Answer current) {
        var rows = load(owner, match.id());
        if (rows.isEmpty()) return current;
        Snapshot snapshot = rows.getFirst();
        Entry saved = snapshot.entry();
        if (saved.stale() || match.revision() != saved.revision() || !saved.kind().equals("correction")) return current;

        // Apply only explicit decisions. New evidence still comes through the normal reader.
        var findings = new LinkedHashMap<NotebookAssistant.SourceKey, NotebookAssistant.Finding>();
        for (var source : snapshot.citations()) findings.put(NotebookAssistant.SourceKey.of(source.source()),source);
        // A draft based on the pre-correction set can contradict newly restored evidence.
        // Keep every additional citation, but show verbatim evidence beside a written correction.
        for (var finding : current.findings()) {
            var source = finding.source();
            var key = NotebookAssistant.SourceKey.of(source);
            if (source.origin()!=null) findings.remove(new NotebookAssistant.SourceKey(source.id(),null,null));
            if (saved.answer().isBlank()) findings.put(key, finding);
            else findings.putIfAbsent(key, new NotebookAssistant.Finding(source.quote(), source));
        }
        for (var rejected : saved.rejected()) findings.keySet().removeIf(key -> key.note()==rejected.id());
        return new NotebookAssistant.Answer("answered", List.copyOf(findings.values()),
                new Correction(saved.id(), saved.question(), saved.answer(), saved.reason()));
    }
}
