# Phase 32 · Helm and Argo CD lab

**Off by default.** The [workload chart](../deploy/helm/memora-lab) and [Argo CD registration chart](../deploy/argocd) both render zero resources from the checked-in values. No launcher, Compose profile, CI workflow or [Phase 8 experiment](cluster.md) installs them. A push, merge or release cannot activate this lab through the repository's workflows.

## Check without deploying

Use Helm (tested with 3.21.2), Python 3.9+ and PyYAML. Set `HELM_BIN` if Helm is outside your PATH. Run from the repository root.

```sh
python3 scripts/check-gitops.py
```

The script runs `helm lint --strict` and [local template rendering](https://helm.sh/docs/helm/helm_template/) with an empty kubeconfig. It passes the rendered Application's Helm values into the workload chart, including a synthetic revision for the positive cases. No Docker daemon, Kubernetes context, Argo CD installation, credentials or private data are needed.

| Offline scenario | Registration objects | Workload objects |
| --- | ---: | ---: |
| Checked-in defaults | 0 | 0 |
| Workload requested through disabled registration | 0 | 0 |
| Registration only, pinned revision | 2 | 0 |
| Both requested, pinned revision | 2 | 7 |

The tests also reject an ambiguous string such as `"false"`, a missing or mutable revision, unexpected keys, the wrong namespace and worker counts outside 1–2. These checks cover rendering only. Live scheduling, image startup, migrations, delivery to the test inbox and Argo CD sync still need a disposable cluster test.

## How an approved trial would work

1. Use a fresh disposable cluster with a dedicated kubeconfig, Argo CD in `argocd` and an empty `memora-lab` namespace. Argo CD needs read access to the public repository. Use fictional accounts and notes only. Keep the personal Mac installation, real mail settings and backup keys outside the lab.
2. Choose a reviewed 40-character Git commit containing the charts. Build the JAR from that checkout and use [the existing Dockerfile](../docker/worker.Dockerfile) with only the JAR named `memora.jar` in a temporary build context. Tag it `memora-lab:<commit>`. Preload it and the exact pgvector and Mailpit images in the chart onto each node. All four deployments use `imagePullPolicy: Never`. The commit tag is a local naming convention. Verify image provenance before loading.
3. Create a fresh Secret named `memora-lab-db` with a random `password` key in `memora-lab`. Keep it out of Git and Helm values. The lab database uses `emptyDir`. Replacing its pod erases the test data.
4. Only after approval, supply local overrides to the registration chart. Set `revision` to the reviewed commit and `enabled` to true to register an AppProject and Application. The [project](https://argo-cd.readthedocs.io/en/stable/operator-manual/project-specification/) limits the repository, cluster, namespace and permitted resource kinds. The Application points only at the workload chart. Its `workload.enabled` override defaults to false. A direct Helm render of that chart has its own default of `enabled: false`.
5. To stage a workload diff, explicitly request `workload.enabled` in the registration chart. Argo CD [renders Helm templates](https://argo-cd.readthedocs.io/en/stable/user-guide/helm/) from the same commit as the image tag. Use one deployment owner. Review the diff before a **manual** sync. The Application omits [automatic sync](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/), pruning, self-healing, namespace creation and cascading deletion.

The first sync wave prepares PostgreSQL with pgvector and the Mailpit test inbox. Spring Boot then applies Flyway migrations and serves the packaged React client. The final wave runs one or two standalone import workers using the same image. The web process disables its embedded import worker and background model indexing. This lab covers the web and import path. It does not provision Ollama, OCR, native media tools, real SMTP or a public endpoint.

All three Services are cluster-internal. Anyone with access to the test inbox can read its codes. For a future trial, use loopback-only port forwarding on separate ports such as 18080 for web and 18026 for Mailpit. Verify synthetic registration, a batch import and its receipt before treating the rollout as tested.

**Stopping a future trial** requires explicit cleanup. Reverting a values file does not stop existing pods. Retire the dedicated disposable cluster after confirming its identity. For a new trial with a different schema, start with a fresh database. No pipeline publishes an image, changes the Mac's port 8080 service or rolls back a database.
