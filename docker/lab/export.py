"""Export Docker's native-platform manifest without the optional multi-platform OCI index."""
import json
import subprocess
import sys
import tarfile


def export(destination, images):
    arch = subprocess.check_output(["docker", "image", "inspect", images[0], "--format", "{{.Architecture}}"],
                                   text=True).strip()
    command = ["docker", "image", "save", "--platform=linux/" + arch, *images]
    members = set()
    with subprocess.Popen(command, stdout=subprocess.PIPE) as process:
        with tarfile.open(fileobj=process.stdout, mode="r|", bufsize=1048576) as source, \
                tarfile.open(destination, mode="w") as output:
            for item in source:
                if item.name in ("index.json", "oci-layout"):
                    continue
                members.add(item.name)
                output.addfile(item, source.extractfile(item) if item.isfile() else None)
        if process.wait() != 0:
            raise SystemExit("Could not save the local images")
    with tarfile.open(destination) as archive:
        manifest = json.load(archive.extractfile("manifest.json"))
    tags = {t.removeprefix("docker.io/library/") for entry in manifest for t in entry.get("RepoTags", [])}
    if not set(images).issubset(tags):
        raise SystemExit("Export is missing a lab image tag")
    for entry in manifest:
        if not set([entry["Config"], *entry["Layers"]]).issubset(members):
            raise SystemExit("Export is missing a required layer")
    print("Prepared a local linux/" + arch + " image archive")


if __name__ == "__main__":
    export(sys.argv[1], sys.argv[2:])
