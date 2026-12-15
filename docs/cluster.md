# Phase 8 · Local import worker lab

Run this optional Kubernetes exercise to see two independent consumers process a shared PostgreSQL queue. Daily use only requires the built-in import worker. The lab does not read your notes, start an AI model or send mail.

The separate [Phase 32 Helm and Argo CD lab](gitops.md) is disabled. Running this Phase 8 experiment does not register an Argo CD application or invoke either chart.

## Requirements

Use local Docker Desktop with native-platform image export, Python 3.9 or newer, a Java 21 build of Memora, Maven, kubectl, OpenSSL and [kind v0.31.0](https://github.com/kubernetes-sigs/kind/releases/tag/v0.31.0). The lab pins that release's Kubernetes v1.32.11 node, PostgreSQL 17 and Eclipse Temurin 21 JRE images by digest. The export helper reads Docker's native-platform manifest and validates the required image layers. Removing the optional multi-platform index keeps containerd from requesting layers for other architectures. The first run downloads the missing images and needs several gigabytes of free disk space.

From the repository root, run

```sh
(cd memora-server && mvn -B -ntp verify)
./scripts/cluster-smoke.sh
```

If kind is outside your PATH, set `KIND_BIN` to its absolute executable path. For an existing build, `MEMORA_LAB_JAR` can point to the packaged JAR from the same checkout. The script does not require an existing web server or a configured Kubernetes account.

## Isolation

- The script checks for a local Docker socket and refuses an existing cluster or node named `memora-day-lab`. It creates a private temporary kubeconfig. Every kubectl operation uses this file, and cluster requests use an explicit kind context and validated 127.0.0.1 API endpoint.
- The worker image gets the packaged application only. Its Java entry point runs the [Phase 7 batch consumer](batches.md) with a 128 MiB maximum heap, a read-only root filesystem, one PostgreSQL connection and no application HTTP listener.
- PostgreSQL runs on a cluster-only service with a fresh random test password and ephemeral pod storage. No database port or project directory is published. The SQL setup applies the text import schema including V19. It omits the pgvector triggers and seeds synthetic jobs directly. The separate browser checks cover submission through the authenticated API.
- The cleanup trap checks the created control-plane container ID before deleting this specific kind lab. It removes the temporary image tags and private working files. Downloaded base images and normal Docker build caches can remain. A forced process kill or Docker outage can interrupt cleanup. The next invocation refuses to overwrite leftovers.

## What to observe

A synthetic dataset contains 32 owners and 20 notes per owner. Different accounts deliberately share titles. An audit trigger records the JDBC application name supplied by each worker pod. After the first worker writes notes, the script samples progress for roughly eight seconds, scales the deployment from one to two replicas, waits for a write from the other pod and samples again. Both periods must have an unfinished backlog.

PostgreSQL row locks keep each batch in order. A second worker can concurrently claim an unlocked batch. One batch alone cannot exercise this concurrency. Each worker processes at most five notes per 500 ms cycle. Timing includes the database work and scheduler pauses. Machine load, container startup and the number of independent queues can change the result.

The exercise verifies 640 distinct memory IDs and all 32 completed receipts. A two-way SQL multiset comparison checks every owner, title and body, including duplicate counts. The test also requires two separate writer identities and zero remaining staged items. These checks cover import and persistence. They do not measure vector indexing, model throughput or fault tolerance across physical hosts.

## Local run on December 12, 2026

The first kind image transfer on this ARM Mac failed when containerd encountered a missing foreign-platform digest. The native export helper resolved that issue. An isolated run with Docker Desktop and an Apple M1 Pro measured these two successive windows while the queue still contained work.

| Worker pods | Committed notes at start | Committed notes at end | Duration | Notes per second |
| --- | ---: | ---: | ---: | ---: |
| 1 | 15 | 70 | 8.76 s | 6.28 |
| 2 | 170 | 330 | 8.49 s | 18.84 |

The earlier sample included more startup activity. The observed difference combines scaling, warmup and changing host load. Use repeated, randomized windows for a capacity estimate.

Both pods committed work, with 390 and 250 notes respectively. All 32 batches completed. The final verification found 640 distinct IDs, exactly matching content and ownership, and zero queued items. Cleanup removed the lab control plane and its temporary database.
