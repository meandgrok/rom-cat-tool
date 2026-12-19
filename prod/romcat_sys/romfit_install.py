#!/usr/bin/env python3
"""Install a .romfit case pack (a zip) into the Deck Host cases folder, for ROM Cat's
"Install .romfit..." button.

The same checks the ROM Launcher makes before it seats a pack: a plain zip holding only
css and images plus romfit.manifest, nothing that reaches outside the pack, no scripts in
svgs. The source file is only read. Nothing is written unless every check passes, and the
scratch folder is always removed.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

FIT_ID_RE = re.compile(r"[a-z0-9][a-z0-9-]{0,31}")
CODE_RE = re.compile(r"[a-z0-9]+\.[a-z0-9]{3}")
NAME_RE = re.compile(r"[A-Za-z0-9._-]{1,64}")
ARCHIVE_SUFFIXES = {".romfit", ".zip"}
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
FILE_SUFFIXES = {".css"} | IMAGE_SUFFIXES
SVG_TAGS = {"svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
            "title", "desc", "defs", "lineargradient", "radialgradient", "stop"}
MAX_FILES = 400
MAX_BYTES = 20 * 1024 * 1024


def read_manifest(folder: Path) -> dict[str, Any] | None:
    try:
        man = json.loads((folder / "romfit.manifest").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return None
    if not isinstance(man, dict):
        return None
    code = str(man.get("code") or "").strip()
    name = str(man.get("name") or "").strip()
    if not CODE_RE.fullmatch(code) or not NAME_RE.fullmatch(name):
        return None
    types = [t for t in (man.get("types") or []) if isinstance(t, dict) and FIT_ID_RE.fullmatch(str(t.get("id") or ""))]
    looks = [x for x in (man.get("looks") or []) if isinstance(x, dict) and FIT_ID_RE.fullmatch(str(x.get("id") or ""))]
    glyphs = man.get("glyphs") if isinstance(man.get("glyphs"), dict) else {}
    return {**man, "code": code, "name": name, "types": types, "looks": looks, "glyphs": glyphs}


def svg_safe(raw: bytes) -> bool:
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return False
    low = text.lower()
    if "<!" in low.replace("<!--", "") or "<?xml-stylesheet" in low or "javascript:" in low or "url(" in low:
        return False
    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        return False
    for el in root.iter():
        if not isinstance(el.tag, str):
            continue
        if el.tag.rsplit("}", 1)[-1].lower() not in SVG_TAGS:
            return False
        for k in el.attrib:
            name = k.rsplit("}", 1)[-1].lower()
            if name.startswith("on") or name in ("href", "style") or name.endswith("href"):
                return False
    return True


def check_folder(folder: Path) -> str:
    """'' when the unpacked pack is only css/images + romfit.manifest, else why not."""
    man = read_manifest(folder)
    if man is None:
        return "romfit.manifest missing or bad (needs code <maker>.<abc> and a name without spaces)"
    if not man["types"] and not man["looks"]:
        return "romfit.manifest lists no types or looks"
    base = folder.resolve()
    refs = [str(man.get("base") or "")] + [str(t.get("css") or "") for t in man["types"]]
    refs += [str(x.get("css") or "") for x in man["looks"]] + [str(x.get("preview") or "") for x in man["looks"]]
    refs += [str(v) for v in man["glyphs"].values()]
    for ref in [r for r in refs if r]:
        f = (base / ref).resolve()
        if not str(f).startswith(str(base) + os.sep) or not f.is_file():
            return f"romfit.manifest points at a missing file: {ref}"
    for f in folder.rglob("*"):
        if f.is_dir():
            continue
        rel = f.relative_to(folder).as_posix()
        if rel == "romfit.manifest":
            continue
        suf = f.suffix.lower()
        if suf not in FILE_SUFFIXES:
            return f"not allowed in a romfit: {rel}"
        if suf == ".css":
            css = f.read_text(encoding="utf-8", errors="replace")
            if re.search(r"@import|url\(\s*['\"]?\s*(?:[a-z]+:|//)|expression\(|behavior\s*:", css, re.I):
                return f"{rel} reaches outside the romfit (@import or remote url)"
        if suf == ".svg" and not svg_safe(f.read_bytes()):
            return f"{rel} is not a plain svg (no scripts, links, styles or entities)"
    return ""


def safe_extract(zf: zipfile.ZipFile, dest: Path) -> None:
    dest = dest.resolve()
    infos = zf.infolist()
    if len(infos) > MAX_FILES or sum(i.file_size for i in infos) > MAX_BYTES:
        raise ValueError("that romfit is too big")
    for info in infos:
        target = (dest / info.filename).resolve()
        if dest != target and not str(target).startswith(str(dest) + os.sep):
            raise ValueError("refusing zip path that escapes the pack")
    zf.extractall(dest)


def install_fit(src: Path, cases_dir: Path, known_codes: set[str]) -> dict[str, Any]:
    """Seat a .romfit (zip) in cases_dir as <name>.romfit. Copies; src is left alone.
    known_codes: pack codes already installed or built in (a repeat is refused)."""
    try:
        src = src.expanduser().resolve()
    except OSError as e:
        return {"ok": False, "error": str(e)}
    if not src.exists():
        return {"ok": False, "error": f"not found: {src}"}
    if not (src.is_file() and src.suffix.lower() in ARCHIVE_SUFFIXES):
        return {"ok": False, "error": "choose a .romfit case pack"}
    if not zipfile.is_zipfile(src):
        return {"ok": False, "error": "not a .romfit (expected a zip payload)"}
    tmp = Path(tempfile.mkdtemp(prefix="romcat-fit-"))
    try:
        with zipfile.ZipFile(src) as zf:
            safe_extract(zf, tmp)
        folder = tmp
        if not (folder / "romfit.manifest").is_file():
            kids = [p for p in tmp.iterdir() if p.is_dir() and not p.name.startswith(".")]
            files = [p for p in tmp.iterdir() if p.is_file()]
            if len(kids) == 1 and not files:
                folder = kids[0]
        why = check_folder(folder)
        if why:
            return {"ok": False, "error": why}
        man = read_manifest(folder) or {}
        if man["code"] in known_codes:
            return {"ok": False, "error": f"a romfit with code {man['code']} is already installed"}
        cases_dir.mkdir(parents=True, exist_ok=True)
        dest = cases_dir / f"{man['name']}.romfit"
        n = 2
        while dest.exists():
            dest = cases_dir / f"{man['name']}-{n}.romfit"
            n += 1
            if n > 80:
                return {"ok": False, "error": "too many copies of that romfit"}
        shutil.copytree(folder, dest)
        return {"ok": True, "code": man["code"], "name": man["name"], "folder": str(dest),
                "message": f"installed romfit {man['name']}"}
    except (OSError, zipfile.BadZipFile, ValueError, RuntimeError) as e:
        return {"ok": False, "error": str(e)}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
