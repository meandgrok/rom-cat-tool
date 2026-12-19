"""ROM Cat polish tests: .romfit install, local skin loader, and the page pieces.

Runs the server on a free loopback port against a scratch copy of the catalog and a scratch
cases folder. Never opens the real catalog.json for writing and never touches the Deck Host folder.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

SYS = Path(__file__).resolve().parents[1] / "prod" / "romcat_sys"
sys.path.insert(0, str(SYS))
import romfit_install  # noqa: E402

MANIFEST = {
    "code": "zz.tst", "name": "TESTPACK", "version": 1,
    "types": [{"id": "testbox", "name": "Test box", "css": "types/testbox.css"}],
    "looks": [],
}


def make_pack(path: Path, manifest: dict | None = None, extra: dict[str, bytes] | None = None, nest: str = "") -> Path:
    with zipfile.ZipFile(path, "w") as z:
        z.writestr(nest + "romfit.manifest", json.dumps(manifest or MANIFEST))
        z.writestr(nest + "types/testbox.css", ".rf-case { color: inherit; }\n")
        for name, raw in (extra or {}).items():
            z.writestr(nest + name, raw)
    return path


class InstallFit(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp(prefix="romcat-test-"))
        self.cases = self.tmp / "cases"

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_valid_pack_is_seated_and_source_kept(self) -> None:
        src = make_pack(self.tmp / "ok.romfit")
        res = romfit_install.install_fit(src, self.cases, set())
        self.assertTrue(res["ok"], res)
        self.assertTrue((self.cases / "TESTPACK.romfit" / "romfit.manifest").is_file())
        self.assertTrue(src.is_file())

    def test_pack_inside_one_folder(self) -> None:
        src = make_pack(self.tmp / "nest.romfit", nest="TESTPACK/")
        res = romfit_install.install_fit(src, self.cases, set())
        self.assertTrue(res["ok"], res)

    def test_known_code_refused_and_nothing_written(self) -> None:
        src = make_pack(self.tmp / "ok.romfit")
        res = romfit_install.install_fit(src, self.cases, {"zz.tst"})
        self.assertFalse(res["ok"])
        self.assertIn("already installed", res["error"])
        self.assertFalse(self.cases.exists())

    def test_refusals_leave_nothing_behind(self) -> None:
        bad = {
            "script.js": b"alert(1)",
            "types/evil.svg": b"<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>",
            "types/remote.css": b"a{background:url(http://x.test/a.png)}",
        }
        for name, raw in bad.items():
            src = make_pack(self.tmp / "bad.romfit", extra={name: raw})
            res = romfit_install.install_fit(src, self.cases, set())
            self.assertFalse(res["ok"], name)
        self.assertFalse(self.cases.exists())

    def test_not_a_zip_missing_and_wrong_suffix(self) -> None:
        txt = self.tmp / "x.romfit"
        txt.write_text("nope")
        self.assertFalse(romfit_install.install_fit(txt, self.cases, set())["ok"])
        self.assertFalse(romfit_install.install_fit(self.tmp / "gone.romfit", self.cases, set())["ok"])
        other = self.tmp / "x.txt"
        other.write_text("nope")
        self.assertFalse(romfit_install.install_fit(other, self.cases, set())["ok"])

    def test_zip_path_escape_refused(self) -> None:
        src = self.tmp / "slip.romfit"
        with zipfile.ZipFile(src, "w") as z:
            z.writestr("../escape.css", "a{}")
            z.writestr("romfit.manifest", json.dumps(MANIFEST))
        res = romfit_install.install_fit(src, self.cases, set())
        self.assertFalse(res["ok"])
        self.assertFalse((self.tmp / "escape.css").exists())


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


class Served(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = Path(tempfile.mkdtemp(prefix="romcat-srv-"))
        cls.catalog = cls.tmp / "catalog.json"
        real = SYS / "data" / "catalog.json"
        if real.is_file():
            shutil.copyfile(real, cls.catalog)
        cls.cases = cls.tmp / "cases"
        cls.port = _free_port()
        env = dict(os.environ, ROMCAT_CATALOG=str(cls.catalog), ROMCAT_HOST="127.0.0.1",
                   ROMCAT_PORT=str(cls.port), DECK_HOST_CASES=str(cls.cases),
                   DECK_HOST_USAGE=str(cls.tmp / "usage.json"))
        cls.proc = subprocess.Popen([sys.executable, str(SYS / "server.py")], env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            try:
                cls.get("/api/health")
                break
            except OSError:
                time.sleep(0.25)
        else:
            raise RuntimeError("test server did not start")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.proc.terminate()
        try:
            cls.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @classmethod
    def get(cls, path: str) -> tuple[int, bytes]:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{cls.port}{path}", timeout=10) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    @classmethod
    def post(cls, path: str, body: object, ctype: str = "text/plain") -> tuple[int, dict]:
        req = urllib.request.Request(f"http://127.0.0.1:{cls.port}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": ctype}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_skin_loader_is_local(self) -> None:
        code, body = self.get("/skins/dsc-load.js")
        self.assertEqual(code, 200)
        self.assertGreater(len(body), 1000)
        code, html = self.get("/")
        self.assertEqual(code, 200)
        self.assertIn(b'src="/skins/dsc-load.js"', html)
        self.assertNotIn(b"43170", html)

    def test_install_route(self) -> None:
        before = _sha(self.catalog) if self.catalog.is_file() else ""
        self.assertEqual(self.post("/cases/install", {})[0], 400)
        self.assertEqual(self.post("/cases/install", {"path": str(self.tmp / "gone.romfit")})[0], 400)
        self.assertEqual(self.post("/cases/install", ["not", "an", "object"])[0], 400)
        src = make_pack(self.tmp / "ok.romfit")
        code, res = self.post("/cases/install", {"path": str(src)})
        self.assertEqual(code, 200, res)
        self.assertTrue((self.cases / "TESTPACK.romfit").is_dir())
        code, listing = self.get("/cases/list")
        self.assertIn(b"zz.tst", listing)
        code, res = self.post("/cases/install", {"path": str(src)})
        self.assertEqual(code, 400)
        self.assertIn("already installed", res["error"])
        self.assertEqual(before, _sha(self.catalog) if self.catalog.is_file() else "")

    def test_page_pieces(self) -> None:
        html = (SYS / "index.html").read_text(encoding="utf-8")
        js = (SYS / "app.js").read_text(encoding="utf-8")
        rp = (SYS / "rom-page.css").read_text(encoding="utf-8")
        self.assertIn('<option value="desk">desk</option>', html)
        self.assertIn('aria-live="polite"', html)
        self.assertNotIn("alert(", js)
        self.assertIn('r.id === "rom-cat"', js)
        self.assertIn('r.chip_code === "cc.rom"', js)
        self.assertIn(".rc-shelf-item:focus-visible", rp)
        self.assertIn("#viewProducers .rc-btn:focus-visible", rp)
        self.assertIsNone(re.search(r"font-size:\s*0\.(4|5[0-5]?)\d*rem", (SYS / "app.css").read_text(encoding="utf-8")))


if __name__ == "__main__":
    unittest.main()
