#!/usr/bin/env python3
"""
ROM Cat · CO.DCC-001-ROMCAT
Catalog of producers and their ROM SKUs.
Built from DCO REQ. Library card energy. Not a sticky board.
"""

from __future__ import annotations

import os
import json
import re
import secrets
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("ROMCAT_CATALOG") or (ROOT / "data" / "catalog.json"))
VENDOR = ROOT / "vendor"


def _deck_cases() -> Path | None:
    """ROM Deck's built-in case-pack folder (Maker_CC/ROM_DECK/cases) when ROM CAT
    sits inside the Pocket ROM collection; None otherwise."""
    try:
        cand = ROOT.parents[2] / "ROM_DECK" / "cases"
    except IndexError:
        return None
    return cand if (cand / "CLASSIC.romfit").is_dir() else None


# The case paint and the tint presets live in CLASSIC.romfit (ROM Deck's built-in case pack).
# Inside the collection that is Maker_CC/ROM_DECK/cases; a standalone checkout uses
# the bundled copy in prod/romcat_sys/vendor/cases.
CASES = _deck_cases() or (VENDOR / "cases")
CLASSIC_FIT = CASES / "CLASSIC.romfit"
_FIT = None


def fitlib_mod():
    """Load shared case-pack helper living next to the .romfit folders."""
    global _FIT
    if _FIT is not None:
        return _FIT
    cases = Path(os.environ.get("ROMFIT_PACKS") or CASES)
    fit_dir = next((d for d in (cases, CASES, ROOT) if (d / "fitlib.py").is_file()), None)
    if not fit_dir:
        _FIT = False
        return None
    if str(fit_dir) not in sys.path:
        sys.path.insert(0, str(fit_dir))
    try:
        import fitlib as _fitlib
    except ImportError:
        _FIT = False
        return None
    usage = Path(os.environ.get("DECK_HOST_USAGE") or "") if os.environ.get("DECK_HOST_USAGE") else None
    installed = Path(os.environ.get("DECK_HOST_CASES") or "") if os.environ.get("DECK_HOST_CASES") else None
    if usage is None:
        usage = _fitlib.default_usage_path()
    if installed is None:
        installed = _fitlib.default_installed_path()
    _FIT = _fitlib.FitLib(cases, installed, usage)
    return _FIT


def _send_bytes(handler, code: int, ctype: str, body: bytes, cache: str = "no-store") -> None:
    handler.send_response(code)
    handler.send_header("Content-Type", ctype)
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", cache)
    handler.end_headers()
    handler.wfile.write(body)
FIT_KEY_RE = re.compile(r"[a-z0-9][a-z0-9-]{0,31}")
FIT_LOOK_RE = re.compile(r"[a-z0-9]+\.[a-z0-9]{3}/[a-z0-9-]{1,32}")


def tint_presets() -> set[str]:
    try:
        doc = json.loads((CLASSIC_FIT / "romfit.manifest").read_text(encoding="utf-8"))
        return {str(t.get("id") or "").strip().lower() for t in doc.get("tints") or []} - {""}
    except (OSError, ValueError, AttributeError):
        return set()


def tint_ok(raw: Any) -> str:
    """Preset id (CLASSIC.romfit) or #rgb/#rrggbb/#rrggbbaa. '' when neither."""
    low = str(raw or "").strip().lower()
    if low in tint_presets():
        return low
    if low.startswith("#") and len(low) in (4, 7, 9) and all(c in "0123456789abcdef#" for c in low):
        return low
    return ""
HOST = os.environ.get("ROMCAT_HOST", "0.0.0.0")
PORT = int(os.environ.get("ROMCAT_PORT", "43132"))

def _colorpick_lib(start: Path) -> Path:
    """Shared color picker library, in order:

    1. COLORPICK_DIR, if set.
    2. A parent .mypi/libs/colorpick folder, if one exists (so ROM CAT dropped
       inside a ROM Surface uses the Surface's shared library).
    3. The bundled prod/romcat_sys/vendor/colorpick copy (standalone checkout).
    """
    env = os.environ.get("COLORPICK_DIR", "").strip()
    if env:
        return Path(os.path.expandvars(os.path.expanduser(env)))
    for p in [start, *start.resolve().parents]:
        cand = p / ".mypi" / "libs" / "colorpick"
        if (cand / "colorpick_host.py").is_file():
            return cand
    bundled = start / "vendor" / "colorpick"
    if (bundled / "colorpick_host.py").is_file():
        return bundled
    return Path()


_CP_LIB = _colorpick_lib(Path(__file__).resolve().parent)
if _CP_LIB.is_dir() and str(_CP_LIB) not in sys.path:
    sys.path.insert(0, str(_CP_LIB))
try:
    import colorpick_host as _colorpick_host
except ImportError:
    _colorpick_host = None

# LAN passphrase gate, same pattern as FIND / File Cabinet / ROSEDOC MED:
# loopback is always let in; other devices need the shared Surface passphrase
# (ROMCAT_LAN_FILE or SURFACE_LAN_FILE, else Maker_CC/ROM_DECK/rom-surface/lan.local).
# Bound to the LAN with no passphrase = loopback only.
def _lan_file() -> Path | None:
    env = (os.environ.get("ROMCAT_LAN_FILE") or os.environ.get("SURFACE_LAN_FILE") or "").strip()
    if env:
        return Path(env)
    try:
        cand = ROOT.parents[2] / "ROM_DECK" / "rom-surface" / "lan.local"
    except IndexError:
        return None
    return cand if cand.is_file() else None


LAN_FILE = _lan_file()
LAN_PASS = ""
if LAN_FILE:
    try:
        for _ln in Path(LAN_FILE).read_text(encoding="utf-8-sig").splitlines():
            _k, _, _v = _ln.strip().partition("=")
            if _k.strip() in ("ROMCAT_LAN_PASS", "SURFACE_LAN_PASS") and _v.strip() and not LAN_PASS:
                LAN_PASS = _v.strip()
    except OSError:
        LAN_PASS = ""

if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
import lan_gate  # noqa: E402  (ROM CAT's own copy; cookie rcat_lan)
import romfit_install  # noqa: E402  (installs a .romfit into the Deck Host cases folder)


def _skins_dir(start: Path) -> Path:
    """Shared skin loader, in order:

    1. DECK_BUILTIN_SKINS, if set.
    2. A parent .mypi/skins folder, if one exists (Surface layout).
    3. Maker_CC/ROM_DECK/skins above the app (the Pocket ROM collection).
    4. The bundled prod/romcat_sys/vendor/skins copy (standalone checkout).
    """
    env = os.environ.get("DECK_BUILTIN_SKINS", "").strip()
    if env:
        return Path(os.path.expandvars(os.path.expanduser(env)))
    for p in [start, *start.resolve().parents]:
        cand = p / ".mypi" / "skins"
        if (cand / "dsc_serve.py").is_file():
            return cand
    for p in [start, *start.resolve().parents]:
        cand = p / "Maker_CC" / "ROM_DECK" / "skins"
        if (cand / "dsc_serve.py").is_file():
            return cand
    bundled = start / "vendor" / "skins"
    if (bundled / "dsc_serve.py").is_file():
        return bundled
    return Path()


# theme loader on ROM CAT's own origin, so the LAN / phone copy is skinned too
# (was http://127.0.0.1:43170/skins/dsc-load.js). Same pattern as FIND.
_SK = _skins_dir(ROOT)
if _SK.is_dir() and str(_SK) not in sys.path:
    sys.path.insert(0, str(_SK))
try:
    import dsc_serve as _dsc_serve  # noqa: E402
except ImportError:
    _dsc_serve = None


def load_catalog() -> dict[str, Any]:
    if not DATA.is_file():
        return {
            "schema": "rom-cat.v1",
            "house": "CO.DCC",
            "sku": "CO.DCC-001-ROMCAT",
            "title": "ROM Cat",
            "whisper": "empty drawer",
            "producers": [],
            "roms": [],
        }
    return json.loads(DATA.read_text(encoding="utf-8"))


def save_catalog(doc: dict[str, Any]) -> None:
    DATA.parent.mkdir(parents=True, exist_ok=True)
    DATA.write_text(
        json.dumps(doc, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def slug_id(text: str) -> str:
    words = re.findall(r"[a-zA-Z0-9]+", (text or "").lower())
    base = "-".join(words[:5]) if words else "item"
    return f"{base}-{secrets.token_hex(2)}"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _json(self, code: int, obj: Any) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict[str, Any]:
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0:
            return {}
        body = self.rfile.read(n)
        return json.loads(body.decode("utf-8"))


    def _let_in(self) -> bool:
        if lan_gate.is_local(self):
            return True
        if not LAN_PASS:  # on the LAN with no passphrase: nobody but this PC
            self.close_connection = True
            self._json(403, {"ok": False, "error": "ROM CAT is local only"})
            return False
        return lan_gate.gate(self, LAN_PASS, "rcat_lan", "ROM CAT")

    def do_GET(self) -> None:
        if not self._let_in():
            return
        path = urlparse(self.path).path
        if path == "/api/health":
            self._json(200, {"ok": True, "sku": "cc.rom", "service": "rom-cat"})
            return
        if path.startswith("/skins/") and _dsc_serve is not None and _dsc_serve.try_serve(self, path, start=_SK):
            return
        if _colorpick_host is not None:
            hit = _colorpick_host.handle_get(path)
            if hit is not None:
                code, ctype, body = hit
                if code != 200:
                    self.send_error(code)
                    return
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "public, max-age=60")
                self.end_headers()
                self.wfile.write(body)
                return
            if path == "/api/colorpick/favorites":
                self._json(200, {"ok": True, **_colorpick_host.read_clr_favorites()})
                return
        if path == "/api/catalog":
            self._json(200, load_catalog())
            return
        if path.startswith("/cases/"):
            lib = fitlib_mod()
            if not lib:
                self.send_error(404, "case packs")
                return
            q = parse_qs(urlparse(self.path).query)
            hit = lib.serve_get(path, q)
            if not hit:
                self.send_error(404, "case packs")
                return
            _send_bytes(self, hit[0], hit[1], hit[2], "no-store" if path.endswith((".js", ".css")) or path in ("/cases/list", "/cases/usage") else "public, max-age=600")
            return
        if path == "/rom-cart-face.css":
            f = CLASSIC_FIT / "types" / "cart.css"
            if not f.is_file():
                self.send_error(404, "CLASSIC.romfit cart.css")
                return
            body = f.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/css; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path in ("/", ""):
            self.path = "/index.html"
        return SimpleHTTPRequestHandler.do_GET(self)

    def _cases_install(self, payload: Any) -> None:
        """POST /cases/install {"path": "<path to pack.romfit>"}: seat a case pack in the Deck Host cases folder.
        Reads a file from this computer, so it is for this computer only."""
        if not lan_gate.is_local(self):
            self._json(403, {"ok": False, "error": "installing a .romfit works from this computer only"})
            return
        raw = str(payload.get("path") or "").strip().strip('"') if isinstance(payload, dict) else ""
        if not raw:
            self._json(400, {"ok": False, "error": "path required"})
            return
        lib = fitlib_mod()
        dest = getattr(lib, "installed", None) if lib else None
        if dest is None:
            self._json(400, {"ok": False, "error": "no case-pack folder on this computer"})
            return
        res = romfit_install.install_fit(Path(raw), Path(dest), {str(p["code"]) for p in lib.fit_list()})
        self._json(200 if res.get("ok") else 400, res)

    def do_POST(self) -> None:
        if not self._let_in():
            return
        path = urlparse(self.path).path
        try:
            payload = self._read_json()
        except Exception as e:
            self._json(400, {"ok": False, "error": str(e)})
            return

        if path == "/cases/install":
            self._cases_install(payload)
            return

        doc = load_catalog()
        producers: list[dict[str, Any]] = list(doc.get("producers") or [])
        roms: list[dict[str, Any]] = list(doc.get("roms") or [])

        if path == "/api/producer":
            action = (payload.get("action") or "upsert").lower()
            if action in ("delete", "hide", "show"):
                # ROM CAT never deletes: "delete" (older pages) hides from the catalog, like "hide".
                # "show" brings it back. Every file and field stays as it was.
                pid = payload.get("id") or ""
                for p in producers:
                    if p.get("id") == pid:
                        if action == "show":
                            p.pop("catalog_hidden", None)
                        else:
                            p["catalog_hidden"] = True
                doc["producers"] = producers
                save_catalog(doc)
                self._json(200, {"ok": True, "catalog": doc})
                return

            pid = (payload.get("id") or "").strip()
            name = (payload.get("name") or "").strip()
            if not name and not pid:
                self._json(400, {"ok": False, "error": "name required"})
                return
            if not pid:
                pid = slug_id(name)
            row = {
                "id": pid,
                "name": name or pid,
                "chip_code": (payload.get("chip_code") or "").strip(),
                "mission": (payload.get("mission") or "").strip(),
                "hands_ven": (payload.get("hands_ven") or "").strip(),
                "notes": (payload.get("notes") or "").strip(),
                "address": (payload.get("address") or "").strip(),
            }
            found = False
            for i, p in enumerate(producers):
                if p.get("id") == pid:
                    producers[i] = {**p, **row}
                    found = True
                    break
            if not found:
                producers.append(row)
            doc["producers"] = producers
            save_catalog(doc)
            self._json(200, {"ok": True, "catalog": doc, "id": pid})
            return

        if path == "/api/rom":
            action = (payload.get("action") or "upsert").lower()
            if action in ("delete", "hide", "show"):
                # ROM CAT never deletes: "delete" (older pages) hides from the catalog, like "hide".
                rid = payload.get("id") or ""
                for r in roms:
                    if r.get("id") == rid:
                        if action == "show":
                            r.pop("catalog_hidden", None)
                        else:
                            r["catalog_hidden"] = True
                doc["roms"] = roms
                save_catalog(doc)
                self._json(200, {"ok": True, "catalog": doc})
                return

            rid = (payload.get("id") or "").strip()
            name = (payload.get("name") or "").strip()
            producer_id = (payload.get("producer_id") or "").strip()
            if not producer_id:
                self._json(400, {"ok": False, "error": "producer_id required"})
                return
            if not name and not rid:
                self._json(400, {"ok": False, "error": "name required"})
                return
            if not rid:
                rid = slug_id(name)
            status = (payload.get("status") or "").strip().lower()
            if status not in ("idea", "desk", "live", "shipped", "mausoleum", "broken", "archive"):
                # blank / unknown from the form: keep the status already on file (new ROM -> idea)
                _prev = next((r for r in roms if r.get("id") == rid), None)
                status = str((_prev or {}).get("status") or "idea")
            launcher_show = payload.get("launcher_show")
            if isinstance(launcher_show, str):
                launcher_show = launcher_show.lower() in ("1", "true", "yes", "on")
            elif launcher_show is None:
                launcher_show = None
            else:
                launcher_show = bool(launcher_show)
            row = {
                "id": rid,
                "producer_id": producer_id,
                "name": name or rid,
                "chip_code": (payload.get("chip_code") or "").strip(),
                "description": (payload.get("description") or "").strip(),
                "status": status,
                "address": (payload.get("address") or "").strip(),
                "notes": (payload.get("notes") or "").strip(),
            }
            if launcher_show is not None:
                row["launcher_show"] = launcher_show
            # Logo plate CSS (launcher cart sticker). Only touch when client sends it
            # so hide/show toggle does not wipe custom plates.
            if "plate_css" in payload:
                pc = str(payload.get("plate_css") or "").strip()
                # light guard: declarations only, desk-local
                low = pc.lower()
                if any(
                    b in low
                    for b in ("</", "<script", "expression(", "javascript:")
                ):
                    pc = ""
                if len(pc) > 4000:
                    pc = pc[:4000]
                row["plate_css"] = pc
            # Case shell: classicboi | julie (+ julie_tint presets)
            if "case_shell" in payload:
                shell = str(payload.get("case_shell") or "classicboi").strip().lower()
                if shell not in ("classicboi", "julie"):
                    shell = "classicboi"
                row["case_shell"] = shell
            if "julie_tint" in payload:
                # preset id (CLASSIC.romfit tints) OR #rgb/#rrggbb/#rrggbbaa (custom intense plastics)
                tint = tint_ok(payload.get("julie_tint") or "red") or "red"
                row["julie_tint"] = tint
            # .romfit case fields (wardrobe). Only touched when sent; "" / null clears the field.
            fit_clear: list[str] = []
            for key in ("case_type", "case_look", "case_tint", "case_decay", "daily"):
                if key not in payload:
                    continue
                v = payload.get(key)
                if key == "case_type":
                    v = str(v or "").strip().lower()
                    v = v if FIT_KEY_RE.fullmatch(v) else ""
                elif key == "case_look":
                    v = str(v or "").strip()
                    v = v if FIT_LOOK_RE.fullmatch(v) else ""
                elif key == "case_tint":
                    v = tint_ok(v)
                elif key == "case_decay":
                    v = v if isinstance(v, bool) else ""
                else:
                    v = True if v is True else ""
                if v == "":
                    fit_clear.append(key)
                else:
                    row[key] = v
            found = False
            for i, r in enumerate(roms):
                if r.get("id") == rid:
                    merged = {**r, **row}
                    if launcher_show is None and "launcher_show" in r:
                        merged["launcher_show"] = r["launcher_show"]
                    # empty string clears plate customization
                    if row.get("plate_css") == "":
                        merged.pop("plate_css", None)
                    for key in fit_clear:
                        merged.pop(key, None)
                    roms[i] = merged
                    found = True
                    break
            if not found:
                if launcher_show is None:
                    row["launcher_show"] = status in ("desk", "shipped") and bool(
                        row.get("address")
                    )
                if row.get("plate_css") == "":
                    row.pop("plate_css", None)
                if "case_shell" not in row:
                    row["case_shell"] = "classicboi"
                if "julie_tint" not in row:
                    row["julie_tint"] = "red"
                roms.append(row)
            doc["roms"] = roms
            save_catalog(doc)
            self._json(200, {"ok": True, "catalog": doc, "id": rid})
            return

        self._json(404, {"ok": False, "error": "unknown api"})


def main() -> None:
    if not DATA.is_file():
        save_catalog(load_catalog())
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    lan = "LAN gate on" if LAN_PASS else ("LAN bound, no passphrase: loopback only" if HOST not in ("127.0.0.1", "::1") else "loopback")
    print(f"ROM Cat  http://{HOST}:{PORT}/ ({lan})")
    print(f"SKU CO.DCC-001-ROMCAT · drawer {DATA}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nclosed the drawer")


if __name__ == "__main__":
    main()
