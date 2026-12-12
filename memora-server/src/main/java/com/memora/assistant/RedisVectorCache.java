package com.memora.assistant;

import com.memora.ops.LocalTracing.Call;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import jakarta.annotation.PreDestroy;
import org.apache.commons.pool2.impl.GenericObjectPoolConfig;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import redis.clients.jedis.Connection;
import redis.clients.jedis.DefaultJedisClientConfig;
import redis.clients.jedis.RedisClient;

/** Stores only query vectors. Every request still reads current, owner-scoped evidence. */
@Component
final class RedisVectorCache {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(RedisVectorCache.class);
    private final RedisClient redis;
    private final SecretKeySpec key;
    private volatile long resumeAt = System.nanoTime();

    @Autowired
    RedisVectorCache(@Value("${MEMORA_CACHE_PASSWORD:}") String password) {
        this(password, connect(password));
    }

    RedisVectorCache(String password, RedisClient redis) {
        this.redis = redis;
        this.key = redis == null ? null : new SecretKeySpec(password.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    private static RedisClient connect(String password) {
        if (password.isEmpty()) return null;
        if (!password.matches("[A-Za-z0-9_-]{32,}")) {
            log.warn("Redis cache disabled. Use a random alphanumeric secret of at least 32 characters.");
            return null;
        }
        var pool = new GenericObjectPoolConfig<Connection>();
        pool.setMaxTotal(2);
        pool.setMaxIdle(1);
        pool.setBlockWhenExhausted(false);
        var config = DefaultJedisClientConfig.builder().password(password)
                .connectionTimeoutMillis(90).socketTimeoutMillis(100).build();
        return RedisClient.builder().hostAndPort("127.0.0.1", 56379).clientConfig(config).poolConfig(pool).build();
    }

    @PreDestroy
    void close() {
        if (redis != null) redis.close();
    }

    String lookup(String owner, String model, String question, Supplier<String> compute) {
        if (redis == null || System.nanoTime() - resumeAt < 0) return compute.get();
        String id = "memora:qv:1:" + HexFormat.of().formatHex(mac("key\0" + owner + "\0" + model + "\0" + question));
        try {
            String value = Call.CACHE_GET.trace(() -> redis.get(id));
            if (value != null && value.length() > 64 && value.length() < 24000) {
                String vector = value.substring(64);
                // Bind the value to the full key. A copied or corrupt entry cannot change retrieval.
                if (MessageDigest.isEqual(mac(id + vector), HexFormat.of().parseHex(value, 0, 64))) return vector;
            }
        } catch (RuntimeException unavailable) {
            pause();
            return compute.get();
        }
        String vector = compute.get();
        try {
            Call.CACHE_SET.trace(() -> redis.setex(id, 300, HexFormat.of().formatHex(mac(id + vector)) + vector));
        } catch (RuntimeException unavailable) {
            pause();
        }
        return vector;
    }

    private void pause() {
        resumeAt = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
        log.warn("Skipping Redis for 30 seconds. Local embeddings remain available.");
    }

    private byte[] mac(String text) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(text.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
