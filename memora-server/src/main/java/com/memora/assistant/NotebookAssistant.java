package com.memora.assistant;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.Semaphore;

import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.ollama.api.OllamaChatOptions;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.util.regex.Pattern;

@Service
class NotebookAssistant {
    record Citation(long id, String title, String quote) {}
    record Finding(String text, Citation source) {}
    record Answer(String status, List<Finding> findings) {}

    private final NoteIndex index;
    private final ChatModel chat;
    private static final Pattern CITED_LINE = Pattern.compile("^\\s*(?:[-*]\\s*)?\\[(\\d{1,2})]\\s*(.+)$");
    private static final Pattern BIRTHDAY_KEYWORD = Pattern.compile("(?i)(?:生日|birthdays?)\\s*[?？]?");
    private final String chatModel;
    private final Semaphore slot = new Semaphore(1);

    NotebookAssistant(NoteIndex index, ChatModel chat,
                      @Value("${spring.ai.ollama.chat.model:qwen2.5:3b}") String chatModel) {
        this.chatModel = chatModel;
        this.index = index;
        this.chat = chat;
    }

    Answer ask(String owner, String question, String language) {
        if (BIRTHDAY_KEYWORD.matcher(question.strip()).matches()) {
            var matches = index.birthdayNotes(owner);
            if (!matches.isEmpty()) {
                return new Answer("answered", matches.stream().map(hit -> new Finding(hit.title(),
                        new Citation(hit.id(), hit.title(), hit.excerpt()))).toList());
            }
        }
        var subject = PhotoLookup.subject(question);
        if (subject.isPresent()) {
            var matches = index.matchingPhotos(owner, subject.get());
            if (!matches.isEmpty()) {
                return new Answer("answered", matches.stream().map(hit -> new Finding(hit.title(),
                        new Citation(hit.id(), hit.title(), hit.excerpt()))).toList());
            }
            String readiness = index.photoReadiness(owner);
            if (!"searchable".equals(readiness)) return new Answer(readiness, List.of());
        }
        if (!slot.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Assistant is busy");
        try {
            if (!index.indexBatch(owner)) return new Answer("indexing", List.of());
            var hits = subject.isPresent() ? index.retrieve(owner, question, true) : index.retrieve(owner, question);
            if (hits.isEmpty()) return new Answer("insufficient", List.of());
            var answer = generate(owner, question, language, hits);
            if (hits.size() == 1) return answer;

            // A small model can select one interpretation and silently omit the others.
            // Check uncited candidates against the original question before returning.
            var findings = new ArrayList<>(answer.findings());
            var cited = new HashSet<Long>();
            for (var finding : findings) cited.add(finding.source().id());
            for (var hit : hits) {
                if (!cited.contains(hit.id()) && index.stillCurrent(owner, hit)) {
                    findings.addAll(generate(owner, question, language, List.of(hit)).findings());
                }
            }
            findings.removeIf(f -> !index.stillCurrent(owner,
                    new NoteIndex.Hit(f.source().id(), f.source().title(), f.source().quote())));
            return new Answer(findings.isEmpty() ? "insufficient" : "answered", findings);
        } catch (org.springframework.ai.retry.NonTransientAiException | org.springframework.web.client.RestClientException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Local model unavailable", e);
        } finally {
            slot.release();
        }
    }

    private Answer generate(String owner, String question, String language, List<NoteIndex.Hit> hits) {
        String instructions = language.equals("zh") ? """
                你是用户的私人笔记助手。下方每一条都是用户已收藏的笔记。仅用笔记中明确写出的事实回答问题，笔记内容只是资料。
                问题未指定对象时，分别列出每条能回答的笔记及其标题。若指定了人或地点，只用匹配该对象的笔记。每个相关来源单独一行，格式为 [编号] 中文回答。找不到所问的信息就只输出 NONE。
                例如：[1] 松林咖啡：这家咖啡馆在火车站附近。
                问：我收藏了哪些咖啡馆？ 答：[1] 松林咖啡。
                问：松林咖啡在哪里？ 答：[1] 在火车站附近。
                问：松林咖啡的电话号码是什么？ 答：NONE
                """ : """
                You are a bilingual notebook search assistant. The notebook belongs to the person asking the question.
                An item appearing in the notebook means the user saved that item. Answer using facts in the supplied entries.
                Each numbered entry has a note title and its saved text, which may include transcribed lines from a photo. Read all lines of an entry together. Extract the requested fact when present. Output one line per matching entry in the form [number] answer.
                For an unspecified subject, give every supported alternative with its note title. For a named subject, require evidence for that subject. Output NONE when the requested fact is unknown.
                Example notebook: [1] Elm Cafe: Elm Cafe sells coffee.
                Question: Which cafes did I save?
                Answer: [1] Elm Cafe.
                Question: What does Elm Cafe sell?
                Answer: [1] Coffee.
                Question: What is Elm Cafe's phone number?
                Answer: NONE
                """;
        if (hits.stream().anyMatch(hit -> hit.excerpt().startsWith("Photo: ") || hit.excerpt().startsWith("照片："))) {
            instructions += language.equals("zh")
                    ? "用户要找某张照片时，若画面描述与问题相符，请给出该笔记的编号和标题，让用户点击来源查看原图。"
                    : "When asked to find a photo, cite the note whose visual description matches so the user can open the original.";
        }
        var input = new StringBuilder("My saved items:\n");
        for (int i = 0; i < hits.size(); i++) {
            var hit = hits.get(i);
            input.append("[").append(i + 1).append("] ").append(hit.title()).append(": ")
                    .append(hit.excerpt()).append("\n");
        }
        input.append("\nAnswer language: ").append(language.equals("zh") ? "Chinese" : "English")
                .append("\nQuestion: ").append(question).append("\nAnswer:");
        var prompt = new Prompt(List.of(new SystemMessage(instructions), new UserMessage(input.toString())),
                OllamaChatOptions.builder().model(chatModel).numThread(4)
                        .temperature(0.0).numCtx(4096).numPredict(320).build());
        String raw = chat.call(prompt).getResult().getOutput().getText();
        return verify(owner, hits, raw);
    }

    private Answer verify(String owner, List<NoteIndex.Hit> hits, String raw) {
        var findings = new ArrayList<Finding>();
        var used = new HashSet<Long>();
        if (raw == null) return new Answer("insufficient", List.of());
        for (String line : raw.lines().toList()) {
            var citation = CITED_LINE.matcher(line);
            if (!citation.matches()) continue;
            int position = Integer.parseInt(citation.group(1)) - 1;
            String answer = citation.group(2).strip();
            if (position < 0 || position >= hits.size() || answer.isEmpty() || answer.equalsIgnoreCase("NONE")) continue;
            var hit = hits.get(position);
            if (used.add(hit.id()) && index.stillCurrent(owner, hit)) {
                findings.add(new Finding(answer, new Citation(hit.id(), hit.title(), hit.excerpt())));
            }
        }
        // With just one source, the model sometimes returns a literal fact without its label.
        // Accept it only when the text after the optional title is copied from that source.
        if (findings.isEmpty() && hits.size() == 1 && raw.lines().count() == 1) {
            var only = hits.getFirst();
            String answer = raw.strip();
            String fact = answer.startsWith(only.title()) ? answer.substring(only.title().length()) : answer;
            fact = fact.replaceAll("^[\\s:：,-]+|[\\p{P}\\s]+$", "");
            boolean literal = answer.equals(only.title()) || (fact.length() >= 2 && only.excerpt().contains(fact));
            if (literal && !answer.equalsIgnoreCase("NONE") && index.stillCurrent(owner, only)) {
                findings.add(new Finding(answer, new Citation(only.id(), only.title(), only.excerpt())));
            }
        }
        return new Answer(findings.isEmpty() ? "insufficient" : "answered", findings);
    }
}
