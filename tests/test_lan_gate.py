"""ROM-CAT LAN passphrase gate.

Uses a scratch passphrase file and a scratch catalog path only.
Never reads or writes the live catalog, and never prints a passphrase.
"""
from __future__ import annotations

import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlparse

HERE = Path(__file__).resolve().parent
ROM = HERE.parent
SERVER_DIR = ROM / "prod" / "romcat_sys"


class FakeHandler:
    def __init__(self, ip: str, path: str = "/api/health", command: str = "GET", cookie: str = "") -> None:
        self.client_address = (ip, 54321)
        self.path = path
        self.command = command
        self.headers = {"Cookie": cookie} if cookie else {}
        self.close_connection = False
        self._code = None
        self._body = b""
        self._headers: dict[str, str] = {}
        self.wfile = io.BytesIO()

    def send_response(self, code: int) -> None:
        self._code = code

    def send_header(self, k: str, v: str) -> None:
        self._headers[k] = v

    def end_headers(self) -> None:
        return

    def send_error(self, code: int, message: str | None = None) -> None:
        self._code = code


class LanGateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = Path(tempfile.mkdtemp(prefix="romcat-langate-"))
        cls.lan = cls.tmp / "lan.local"
        cls.secret = "scratch-romcat-gate-not-real"
        cls.lan.write_text("SURFACE_LAN_PASS=" + cls.secret + "\n", encoding="utf-8")
        cls.catalog = cls.tmp / "catalog.json"
        os.environ["ROMCAT_LAN_FILE"] = str(cls.lan)
        os.environ["ROMCAT_CATALOG"] = str(cls.catalog)
        os.environ.pop("SURFACE_LAN_FILE", None)
        if str(SERVER_DIR) not in sys.path:
            sys.path.insert(0, str(SERVER_DIR))
        # Import after env is set so the server loads the scratch file, not Surface's.
        import lan_gate as lg  # noqa: WPS433
        import server as srv  # noqa: WPS433
        cls.lg = lg
        cls.srv = srv

    @classmethod
    def tearDownClass(cls) -> None:
        try:
            for p in cls.tmp.glob("*"):
                p.unlink()
            cls.tmp.rmdir()
        except OSError:
            pass

    def test_scratch_secret_loaded_not_surface_catalog(self) -> None:
        self.assertTrue(self.srv.LAN_PASS == self.secret)
        self.assertEqual(Path(self.srv.LAN_FILE), self.lan)
        self.assertEqual(self.srv.DATA, self.catalog)
        self.assertFalse(self.catalog.is_file())

    def test_loopback_let_in(self) -> None:
        h = FakeHandler("127.0.0.1")
        # Bind the methods from Handler
        ok = self.srv.Handler._let_in(h)  # type: ignore[arg-type]
        self.assertTrue(ok)

    def test_lan_api_without_cookie_is_401(self) -> None:
        h = FakeHandler("203.0.113.28", "/api/health")
        ok = self.srv.Handler._let_in(h)  # type: ignore[arg-type]
        self.assertFalse(ok)
        self.assertEqual(h._code, 401)
        self.assertIn(b"passphrase needed", h.wfile.getvalue() or h._body)

    def test_lan_gate_module_loopback_and_api(self) -> None:
        local = FakeHandler("127.0.0.1")
        self.assertTrue(self.lg.is_local(local))
        remote = FakeHandler("203.0.113.28", "/api/health")
        self.assertFalse(self.lg.is_local(remote))
        self.assertFalse(self.lg.gate(remote, self.secret, "rcat_lan", "ROM CAT"))
        self.assertEqual(remote._code, 401)


if __name__ == "__main__":
    unittest.main()
