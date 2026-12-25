package com.memora.assistant;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class IndexBatchesTests {
    private final ScheduledExecutorService worker = mock(ScheduledExecutorService.class);
    private final ArrayDeque<Runnable> tasks = new ArrayDeque<>();
    private final ArrayList<String> processed = new ArrayList<>();

    IndexBatchesTests() {
        doAnswer(call -> {
            tasks.addLast(call.getArgument(0));
            return null;
        }).when(worker).execute(any());
    }

    @Test
    void coalescesBurstAndContinuesFullBatchesWithoutWaitingForRecoveryScan() {
        var batches = new NoteIndex.IndexBatches(owner -> {
            processed.add(owner);
            return processed.size() < 4;
        }, worker);
        for (int i = 0; i < 1000; i++) batches.request("alice", false);
        for (int i = 0; i < 4; i++) {
            assertThat(tasks).hasSize(1);
            tasks.removeFirst().run();
        }
        assertThat(tasks).isEmpty();
        assertThat(processed).containsExactly("alice", "alice", "alice", "alice");
    }

    @Test
    void runningOwnerGoesToBackAndForegroundQuestionsMoveToFront() {
        var batches = new NoteIndex.IndexBatches(owner -> {
            processed.add(owner);
            return processed.size() == 1;
        }, worker);
        batches.request("alice", false);
        batches.request("bob", false);
        batches.request("chris", false);
        tasks.removeFirst().run();
        batches.request("chris", true);
        for (int i = 0; i < 3; i++) tasks.removeFirst().run();
        assertThat(tasks).isEmpty();
        assertThat(processed).containsExactly("alice", "chris", "bob", "alice");
    }

    @Test
    void anInFlightSaveGetsAnotherTurnEvenWhenTheCurrentBatchWasShort() throws Exception {
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1), done = new CountDownLatch(1);
        AtomicInteger calls = new AtomicInteger();
        var batches = new NoteIndex.IndexBatches(owner -> {
            if (calls.incrementAndGet() == 1) {
                started.countDown();
                try {
                    release.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            } else {
                done.countDown();
            }
            return false;
        }, Executors.newSingleThreadScheduledExecutor(Thread.ofVirtual().factory()));
        try {
            batches.request("alice", false);
            assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
            for (int i = 0; i < 200; i++) batches.request("alice",false);
            release.countDown();
            assertThat(done.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(calls.get()).isEqualTo(2);
        } finally {
            release.countDown();
            batches.stop();
        }
        assertThat(batches.request("alice",true)).isFalse();
    }

    @Test
    void aQuestionWaitsForItsOwnWorkAndWakesWhileAnotherOwnerIsStillIndexing() throws Exception {
        var aliceStarted = new CountDownLatch(1);
        var finishAlice = new CountDownLatch(1);
        var bobStarted = new CountDownLatch(1);
        var finishBob = new CountDownLatch(1);
        var batches = new NoteIndex.IndexBatches(owner -> {
            boolean alice = owner.equals("alice");
            (alice ? aliceStarted : bobStarted).countDown();
            try {
                (alice ? finishAlice : finishBob).await(5, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return false;
        }, Executors.newSingleThreadScheduledExecutor(Thread.ofVirtual().factory()));
        try (var callers = Executors.newVirtualThreadPerTaskExecutor()) {
            batches.request("alice", true);
            assertThat(aliceStarted.await(5, TimeUnit.SECONDS)).isTrue();
            batches.request("bob", false);
            var alice = callers.submit(() -> batches.awaitIdle("alice", 5000));
            var bob = callers.submit(() -> batches.awaitIdle("bob", 5000));
            callers.submit(() -> batches.awaitIdle("other", 5000)).get(1, TimeUnit.SECONDS);
            assertThat(alice.isDone()).isFalse();
            assertThat(bob.isDone()).isFalse();
            finishAlice.countDown();
            assertThat(bobStarted.await(2, TimeUnit.SECONDS)).isTrue();
            alice.get(1, TimeUnit.SECONDS);
            assertThat(bob.isDone()).isFalse();
            finishBob.countDown();
            bob.get(1, TimeUnit.SECONDS);
        } finally {
            finishAlice.countDown();
            finishBob.countDown();
            batches.stop();
        }
    }

    @Test
    @org.junit.jupiter.api.Timeout(3)
    void aShortWaitLeavesUnfinishedWorkQueued() {
        var batches = new NoteIndex.IndexBatches(owner -> {
            processed.add(owner);
            return false;
        }, worker);
        batches.request("alice", true);
        batches.awaitIdle("alice", 10);
        assertThat(tasks).hasSize(1);
        tasks.removeFirst().run();
        assertThat(processed).containsExactly("alice");
    }

    @Test
    void oneDelayedRetryPerFailedOwnerAndNoBusyLoopOrBlockingOtherOwners() {
        var batches = new NoteIndex.IndexBatches(owner -> {
            processed.add(owner);
            if (processed.size() == 1) throw new IllegalStateException("Service unavailable");
            return false;
        }, worker);
        batches.request("alice", false);
        batches.request("bob", false);
        tasks.removeFirst().run();
        assertThat(batches.request("alice", true)).isFalse();
        for (int i = 0; i < 100; i++) batches.request("alice", false);
        tasks.removeFirst().run();
        assertThat(tasks).isEmpty();
        assertThat(processed).containsExactly("alice","bob");
        var retry = org.mockito.ArgumentCaptor.forClass(Runnable.class);
        verify(worker).schedule(retry.capture(), eq(15L), eq(TimeUnit.SECONDS));
        retry.getValue().run();
        tasks.removeFirst().run();
        assertThat(processed).containsExactly("alice", "bob", "alice");
        assertThat(tasks).isEmpty();
    }
}
