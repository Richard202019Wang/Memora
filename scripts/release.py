"""Assemble and verify the public release files from a tested build."""
import hashlib
from pathlib import Path
import re
import shutil
import sys
from zipfile import ZipFile, ZIP_DEFLATED

JAR = "memora-server.jar"
TAG = re.compile(r"v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-rc\.([1-9]\d*))?", re.ASCII)
SITE = ("index.html", "site.css", "site.js", "credits.txt", "mark.svg",
        "privacy.html", "privacy.zh.html", "terms.html", "terms.zh.html", "policies.css",
        "caveat-license.txt", "dm-sans-license.txt", "fraunces-license.txt",
        *(f"photos/{key}.webp" for key in ("clay", "coffee", "fuji", "shop", "street", "sushi")))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def version(tag):
    match = TAG.fullmatch(tag)
    require(match, "Expected vX.Y.Z or vX.Y.Z-rc.N")
    return tuple(map(int, match.groups()[:3])) + (match[4] is None, int(match[4] or 0))


def checksum(file):
    with file.open("rb") as stream:
        digest = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
        return digest.hexdigest()


def jar_tag(file, candidate=True):
    with ZipFile(file) as jar:
        manifest = jar.read("META-INF/MANIFEST.MF").decode().splitlines()
        tag, = ["v" + line.split(": ", 1)[1] for line in manifest if line.startswith("Implementation-Version: ")]
        version(tag)
        require("Start-Class: com.memora.MemoraApplication" in manifest, "Expected the Memora server")
        for entry in ("static/index.html", "static/assets/memora.js", "com/memora/MemoraApplication.class"):
            require(jar.getinfo("BOOT-INF/classes/" + entry).file_size, "Missing packaged app")
        if candidate:
            jar.getinfo("BOOT-INF/classes/com/memora/ops/DeliveryGate.class")
        return tag


def verify(folder, tag, server_only=False):
    version(tag)
    files = [JAR] if server_only else [JAR, "Memora.html", f"Memora-{tag[1:]}-site.zip"]
    lines = (folder / "SHA256SUMS").read_text().splitlines()
    for name in files:
        file = folder / name
        require(file.is_file() and not file.is_symlink(), "Missing release file")
        matches = [line for line in lines if line.endswith("  " + name)]
        require(matches == [checksum(file) + "  " + name], "Checksum mismatch for " + name)
    require(jar_tag(folder / JAR, candidate=not server_only) == tag, "Tag and packaged version disagree")


def package(root, folder, expected=None):
    source = root / "memora-server/target" / JAR
    tag = jar_tag(source)
    require(not expected or tag == expected, "Use a version tag matching the Maven version")
    folder.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(source, folder / JAR)
    web = root / "web/target"
    shutil.copyfile(web / "Memora.html", folder / "Memora.html")
    with ZipFile(folder / f"Memora-{tag[1:]}-site.zip", "w", ZIP_DEFLATED) as archive:
        archive.writestr(".nojekyll", b"")
        for name in SITE:
            path = web / "site" / name
            require(path.resolve() == path.absolute(), "Unexpected symlink in public site")
            if name == "index.html":
                require("data-local-reader" not in path.read_text(), "Local reader enabled")
            archive.write(path, name)
    lines = [f"{checksum(file)}  {file.name}\n" for file in sorted(folder.iterdir())]
    (folder / "SHA256SUMS").write_text("".join(lines))
    verify(folder, tag)
    return tag


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    folder = Path(sys.argv[2]).resolve()
    if sys.argv[1] == "pack":
        print(package(root, folder, sys.argv[3] if len(sys.argv) > 3 else None))
    elif sys.argv[1] == "verify":
        verify(folder, sys.argv[3])
    else:
        raise SystemExit("Use pack or verify.")
