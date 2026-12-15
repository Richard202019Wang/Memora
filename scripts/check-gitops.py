"""Offline contract tests. Only Helm lint and local template rendering are used."""

import json
import os
from pathlib import Path
import subprocess
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[1]
BOOTSTRAP = "deploy/argocd"
LAB = "deploy/helm/memora-lab"
REVISION = "0123456789abcdef" * 2 + "01234567"
DESTINATION = {"namespace": "memora-lab", "server": "https://kubernetes.default.svc"}


def helm(*args, values=None):
    env = dict(os.environ, KUBECONFIG=os.devnull, HELM_PLUGINS=os.devnull)
    return subprocess.run(
        [env.get("HELM_BIN", "helm"), *args], cwd=ROOT, env=env, capture_output=True,
        input=json.dumps(values or {}), text=True, timeout=30,
    )


class GitOpsTest(unittest.TestCase):
    def render(self, chart, values=None, namespace=None, reject=False):
        ns = namespace or ("argocd" if chart == BOOTSTRAP else "memora-lab")
        result = helm("template", "memora-lab", chart, "--namespace", ns, "-f", "-", values=values)
        if reject:
            self.assertNotEqual(result.returncode, 0, values)
            self.assertFalse(result.stdout.strip())
            return
        self.assertEqual(result.returncode, 0, result.stderr)
        return [doc for doc in yaml.safe_load_all(result.stdout) if doc]

    def test_defaults(self):
        for chart in (BOOTSTRAP, LAB):
            result = helm("lint", "--strict", chart)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(self.render(chart), [])
            self.assertEqual(self.render(chart, {"revision": REVISION}), [])
        self.assertEqual(self.render(BOOTSTRAP, {"workload": {"enabled": True}, "revision": REVISION}), [])

    def test_invalid_settings(self):
        for chart in (BOOTSTRAP, LAB):
            for values in ({"enabled": "false"}, {"enabled": True}, {"enable": True},
                           {"enabled": True, "revision": "main"}):
                self.render(chart, values, reject=True)
            self.render(chart, {"enabled": True, "revision": REVISION}, "default", reject=True)
        self.render(BOOTSTRAP, {"workload": {"enabled": "false"}}, reject=True)
        self.render(LAB, {"workers": 3}, reject=True)

    def application(self, **overrides):
        docs = self.render(BOOTSTRAP, {"enabled": True, "revision": REVISION, **overrides})
        self.assertCountEqual([doc["kind"] for doc in docs], ["Application", "AppProject"])
        for doc in docs:
            self.assertEqual(doc["metadata"], {"namespace": "argocd", "name": "memora-lab"})
        project = next(doc["spec"] for doc in docs if doc["kind"] == "AppProject")
        app = next(doc for doc in docs if doc["kind"] == "Application")
        self.assertNotIn("operation", app)
        spec = app["spec"]
        self.assertNotIn("syncPolicy", spec)
        self.assertEqual(spec["project"], "memora-lab")
        self.assertEqual(spec["destination"], DESTINATION)
        self.assertEqual(project["destinations"], [DESTINATION])
        self.assertEqual(project["clusterResourceWhitelist"], [])
        self.assertCountEqual(project["namespaceResourceWhitelist"],
                              [{"group": "apps", "kind": "Deployment"}, {"group": "", "kind": "Service"}])
        source = spec["source"]
        self.assertEqual(source["repoURL"], "https://github.com/Richard202019Wang/Memora.git")
        self.assertEqual(project["sourceRepos"], [source["repoURL"]])
        self.assertEqual(source["targetRevision"], REVISION)
        self.assertEqual(source["path"], LAB)
        self.assertEqual(source["helm"]["releaseName"], "memora-lab")
        return self.render(source["path"], source["helm"]["valuesObject"], spec["destination"]["namespace"])

    def test_registration_alone_renders_no_workload(self):
        self.assertEqual(self.application(), [])

    def test_manual_lab(self):
        for workers in (1, 2):
            docs = self.application(workload={"enabled": True, "workers": workers})
            self.assertEqual(len(docs), 7)
            for doc in docs:
                self.assertEqual(doc["metadata"]["namespace"], "memora-lab")
            services = {d["metadata"]["name"]: d["spec"] for d in docs if d["kind"] == "Service"}
            apps = {d["metadata"]["name"]: d for d in docs if d["kind"] == "Deployment"}
            self.assertEqual(set(services), {"memora-web", "memora-db", "memora-mail"})
            self.assertEqual(set(apps), set(services) | {"memora-imports"})
            for name, svc in services.items():
                self.assertEqual(svc["type"], "ClusterIP")
                self.assertNotIn("externalIPs", svc)
                self.assertEqual(svc["selector"], apps[name]["spec"]["template"]["metadata"]["labels"])
            for name, app in apps.items():
                pod = app["spec"]["template"]["spec"]
                self.assertIs(pod["automountServiceAccountToken"], False)
                self.assertFalse(pod.get("hostNetwork"))
                for volume in pod.get("volumes", []):
                    self.assertIn("emptyDir", volume)
                container, = pod["containers"]
                self.assertEqual(container["imagePullPolicy"], "Never")
                self.assertFalse(any("hostPort" in p for p in container.get("ports", [])))
                if name in ("memora-web", "memora-imports"):
                    self.assertEqual(container["image"], "memora-lab:" + REVISION)
                if name != "memora-mail":
                    password = next(e for e in container["env"] if e["name"].endswith("_PASSWORD"))
                    self.assertEqual(password["valueFrom"]["secretKeyRef"],
                                     {"name": "memora-lab-db", "key": "password"})
            self.assertEqual(apps["memora-web"]["spec"]["replicas"], 1)
            self.assertEqual(apps["memora-imports"]["spec"]["replicas"], workers)


if __name__ == "__main__":
    unittest.main(verbosity=2)
