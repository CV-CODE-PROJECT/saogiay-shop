"""Refresh immutable QR asset names and the offline manifest after editing label JS."""
import base64
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]


def digest(file):
    return hashlib.sha256(file.read_bytes())


def fingerprint(name, ext="js"):
    file, = (ROOT / "assets").glob(name + "-*." + ext)
    target = file.with_name(f"{name}-{digest(file).hexdigest()[:12]}.{ext}")
    if file != target:
        file.rename(target)
    return target


def update(file, text):
    data = text.encode("utf8")
    if file.read_bytes() != data:
        file.write_bytes(data)


def reference(file, stem, target):
    source = file.read_text(encoding="utf8")
    text, count = re.subn(stem + r"-[0-9a-f]{12}" + re.escape(target.suffix), target.name, source)
    if count != 1:
        raise ValueError(f"Expected one reference to {stem} in {file}")
    update(file, text)


def main():
    sw = ROOT / "sw.js"
    _, manifest, body = sw.read_text(encoding="utf8").split("\n", 2)
    entries = json.loads(manifest.removeprefix("const FILES=").removesuffix(";"))
    paths = {p for p, _ in entries if not p.startswith(("/assets/labels-", "/assets/label-pdf-", "/assets/mj809-"))}
    paths.add("/assets/qrcode-v2.0.4.js")
    # A Windows checkout made before .gitattributes may still have CRLF bytes.
    # Keep local HTTP and the LF blobs deployed by Git identical for SRI.
    files_to_check = [ROOT / (path[1:] or "index.html") for path in paths]
    files_to_check.extend((ROOT / "assets").glob("label*-*.js"))
    files_to_check.extend((ROOT / "assets").glob("mj809-*"))
    for file in files_to_check:
        if file.suffix in {".js", ".css", ".html", ".svg", ".webmanifest"}:
            data = file.read_bytes()
            if b"\r\n" in data:
                file.write_bytes(data.replace(b"\r\n", b"\n"))
    pdf = fingerprint("label-pdf")
    labels, = (ROOT / "assets").glob("labels-*.js")
    reference(labels, "label-pdf", pdf)
    labels = fingerprint("labels")
    reference(ROOT / "index.html", "labels", labels)
    paths.update("/assets/" + file.name for file in (pdf, labels))
    for ext in ("js", "css"):
        usb = fingerprint("mj809", ext)
        reference(ROOT / "index.html", "mj809", usb)
        paths.add("/assets/" + usb.name)
    files = []
    for path in sorted(paths):
        file = ROOT / (path[1:] or "index.html")
        integrity = base64.b64encode(digest(file).digest()).decode("ascii")
        files.append([path, "sha256-" + integrity])
    data = json.dumps(files, separators=(",", ":"))
    version = hashlib.sha256(data.encode()).hexdigest()[:20]
    update(sw, f"const VERSION='{version}';\nconst FILES={data};\n" + body)
    print(labels.name, pdf.name, version, len(files))


if __name__ == "__main__":
    main()
