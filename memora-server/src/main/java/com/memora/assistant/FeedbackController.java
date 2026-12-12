package com.memora.assistant;

import java.util.List;
import java.util.Map;

import com.memora.account.Accounts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/assistant/feedback")
class FeedbackController {
    record Input(@NotBlank @Size(max = 500) String question,
                 @NotNull @Pattern(regexp = "helpful|incorrect|correction") String kind,
                 @Size(max = 100) List<@NotNull @Positive Long> sourceIds,
                 @Size(max = 100) List<@NotNull @Positive Long> rejectedIds,
                 @Size(max = 2000) String answer, @Size(max = 1000) String reason,
                 @Positive Long revision,
                 @Size(max = 200) Map<@Positive Long, @NotNull @PositiveOrZero Long> sourceVersions) {
        Input {
            sourceIds = sourceIds == null ? List.of() : sourceIds;
            rejectedIds = rejectedIds == null ? List.of() : rejectedIds;
            answer = answer == null ? "" : answer.strip();
            reason = reason == null ? "" : reason.strip();
        }
    }

    private final Accounts accounts;
    private final AnswerFeedback feedback;
    private final FeedbackMatcher matcher;

    FeedbackController(Accounts accounts, AnswerFeedback feedback, FeedbackMatcher matcher) {
        this.accounts = accounts;
        this.feedback = feedback;
        this.matcher = matcher;
    }

    @GetMapping
    List<AnswerFeedback.Entry> list(Authentication auth) {
        return feedback.list(accounts.requireUsername(auth));
    }

    @GetMapping("/{id}")
    AnswerFeedback.Entry get(Authentication auth, @PathVariable long id) {
        return feedback.get(accounts.requireUsername(auth), id);
    }

    @GetMapping("/notes")
    List<AnswerFeedback.Note> notes(Authentication auth, @RequestParam(defaultValue = "") @Size(max = 500) String q) {
        return feedback.notes(accounts.requireUsername(auth), q.strip());
    }

    @PostMapping
    AnswerFeedback.Entry create(Authentication auth, @Valid @RequestBody Input input) {
        return store(accounts.requireUsername(auth), null, input);
    }

    @PutMapping("/{id}")
    AnswerFeedback.Entry update(Authentication auth, @PathVariable long id, @Valid @RequestBody Input input) {
        return store(accounts.requireUsername(auth), id, input);
    }

    private AnswerFeedback.Entry store(String owner, Long id, Input input) {
        feedback.validate(input);
        // Never hold a database transaction while waiting for local inference.
        String vector = input.kind().equals("correction") ? matcher.embed(owner, input.question().strip()) : null;
        return feedback.save(owner, id, input, vector);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(Authentication auth, @PathVariable long id, @RequestParam @Positive long revision) {
        feedback.delete(accounts.requireUsername(auth), id, revision);
    }
}
