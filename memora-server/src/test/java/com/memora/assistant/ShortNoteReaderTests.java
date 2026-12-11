package com.memora.assistant;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.test.util.ReflectionTestUtils;
import reactor.core.publisher.Flux;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ShortNoteReaderTests {
    @Test
    void backgroundIndexingResumesAfterTheForegroundQuestionFinishes() throws Exception {
        var reader = new ShortNoteReader(mock(ChatModel.class), null, "local", true);
        var started = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            reader.foreground(true);
            var background = executor.submit(() -> {
                started.countDown();
                reader.awaitBackgroundTurn();
            });
            try {
                assertTrue(started.await(2, TimeUnit.SECONDS));
                assertThrows(TimeoutException.class, () -> background.get(100, TimeUnit.MILLISECONDS));
            } finally {
                reader.foreground(false);
            }
            background.get(2, TimeUnit.SECONDS);
        }
    }

    @Test
    void newQuestionsCancelAnActivePreloadAndHoldTheNextOne() {
        var chat = mock(ChatModel.class);
        var cancelled = new AtomicBoolean();
        when(chat.stream(any(Prompt.class))).thenReturn(Flux.<ChatResponse>never().doOnCancel(() -> cancelled.set(true)));
        var reader = new ShortNoteReader(chat, null, "local", true);
        reader.prepare("owner", 1, "Dinner", "We ate at Juniper.");
        reader.prepare("owner", 2, "Lunch", "We ate at Maple.");
        reader.prepareNext();
        verifyNoInteractions(chat);
        ReflectionTestUtils.setField(reader, "idleSince", System.nanoTime() - 2_000_000_000L);
        reader.prepareNext();
        reader.foreground(true);
        assertTrue(cancelled.get());
        reader.prepareNext();
        verify(chat, times(1)).stream(any(Prompt.class));
    }
}
