package com.memora.assistant;

import java.util.HashMap;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import redis.clients.jedis.RedisClient;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RedisVectorCacheTests {
    @Test
    void fiveMinuteEntriesSeparateAccountsModelsAndQuestionsWithoutSendingUserText() {
        var client = mock(RedisClient.class);
        var secret = UUID.randomUUID().toString();
        var cache = new RedisVectorCache(secret, client);
        var entries = new HashMap<String,String>();
        when(client.get(anyString())).thenAnswer(call -> entries.get(call.<String>getArgument(0)));
        when(client.setex(anyString(), eq(300L), anyString())).thenAnswer(call -> {
            entries.put(call.getArgument(0), call.getArgument(2));
            return "OK";
        });
        String question = "借的书什么时候还？";
        String owner = "synthetic-reader";
        assertEquals("[1]", cache.lookup(owner, "base", question, () -> "[1]"));
        assertEquals("[1]", cache.lookup(owner, "base", question, () -> fail("Missed cache entry")));
        assertEquals("[2]", cache.lookup("visitor", "base", question, () -> "[2]"));
        assertEquals("[3]", cache.lookup(owner, "next", question, () -> "[3]"));
        assertEquals("[4]", cache.lookup(owner, "base", "别的问题", () -> "[4]"));
        assertEquals(4, entries.size());
        assertFalse(entries.toString().contains(owner));
        assertFalse(entries.toString().contains(question));
        assertFalse(entries.toString().contains(secret));

        String copied = entries.values().stream().filter(v -> v.endsWith("[2]")).findFirst().orElseThrow();
        entries.replaceAll((k,v) -> copied);
        assertEquals("[5]", cache.lookup(owner, "base", question, () -> "[5]"));
        entries.replaceAll((k,v) -> v.substring(0,64) + "[0]");
        assertEquals("[6]", cache.lookup(owner, "base", question, () -> "[6]"));
        cache.close();
        verify(client).close();
    }

    @Test
    void failedReadOpensCooldownAndComputesEachRequestedVectorOnce() {
        var client = mock(RedisClient.class);
        when(client.get(anyString())).thenThrow(new IllegalStateException());
        var cache = new RedisVectorCache(UUID.randomUUID().toString(), client);
        var count = new AtomicInteger();
        for (int i = 0; i < 3; i++) {
            assertEquals("[" + (i + 1) + "]", cache.lookup("test", "model", "ask " + i,
                    () -> "[" + count.incrementAndGet() + "]"));
        }
        verify(client).get(anyString());
        verifyNoMoreInteractions(client);
    }

    @Test
    void cacheWriteErrorsCannotLoseAResultAndModelErrorsStillPropagate() {
        var client = mock(RedisClient.class);
        when(client.setex(anyString(), anyLong(), anyString())).thenThrow(new IllegalStateException());
        var cache = new RedisVectorCache(UUID.randomUUID().toString(), client);
        assertEquals("[0]", cache.lookup("test", "model", "ask", () -> "[0]"));
        var offline = new RedisVectorCache("");
        assertEquals("[1]", offline.lookup("test", "model", "ask", () -> "[1]"));
        assertThrows(IllegalArgumentException.class, () ->
                offline.lookup("test", "model", "ask", () -> { throw new IllegalArgumentException(); }));
    }
}
