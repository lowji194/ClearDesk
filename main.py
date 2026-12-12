"""ClearDesk (pywebview + React). Chạy: python main.py [--dev]"""

import os
import sys
import json
import time
import ctypes
from threading import Lock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import webview

from core.common import IS_WIN
from core.rules import RULES
from core.scanner import Scanner, CategoryScanResult
from core.cleaner import Cleaner
from web.quick import QuickApi
from web.disk import DiskApi
from web.system import SystemApi
from web.backup import BackupApi, run as run_ai_backup
from web.elevated import Elevated, serve

SETTINGS = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~/Library/Application Support"),
                        "ClearDesk", "settings.json")
_SETTINGS_LOCK = Lock()
BG = {"dark": "#0e1420", "light": "#eef3fb"}
FG = {"dark": "#f1f5f9", "light": "#1e293b"}


def _ref(h: str) -> int:
    return int(h[5:7] + h[3:5] + h[1:3], 16)


def _settings() -> dict:
    try:
        with open(SETTINGS, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


class Api(QuickApi, DiskApi, SystemApi, BackupApi):
    def __init__(self):
        self._win = None
        self._init_cleanup()
        self._scanner = Scanner()
        self._cleaner = Cleaner()
        self._res = {r.id: CategoryScanResult(r) for r in RULES}
        self._tree = self._sugg = None
        self._apps = []
        self._stop_disk = False
        self._elev = Elevated()
        self._last = 0.0

    def _emit(self, e: dict, every: float = 0):
        now = time.monotonic()
        if every and now - self._last < every:
            return
        self._last = now
        self._win.evaluate_js(f"window.cleardesk&&window.cleardesk({json.dumps(e)})")

    def _preference(self, key, default, allowed, value):
        with _SETTINGS_LOCK:
            settings = _settings()
            if value in allowed:
                settings[key] = value
                os.makedirs(os.path.dirname(SETTINGS), exist_ok=True)
                pending = SETTINGS + ".partial"
                with open(pending, "w", encoding="utf-8") as stream:
                    json.dump(settings, stream)
                os.replace(pending, SETTINGS)
            return settings.get(key, default)

    def theme(self, value=None):
        selected = self._preference("theme", "light", ("light", "dark"), value)
        if value in ("light", "dark"):
            self._caption(selected)
        return selected

    def language(self, value=None):
        return self._preference("language", "vi", ("en", "vi"), value)

    def _caption(self, theme: str):
        if not IS_WIN or not (self._win and self._win.native):
            return
        try:
            hwnd = self._win.native.Handle.ToInt32()
            dwm = ctypes.WinDLL("dwmapi")
            for attr, v in ((20, int(theme == "dark")), (35, _ref(BG[theme])), (36, _ref(FG[theme]))):
                dwm.DwmSetWindowAttribute(hwnd, attr, ctypes.byref(ctypes.c_int(v)), 4)
            opt = (ctypes.c_uint * 2)(3, 3)
            ctypes.WinDLL("uxtheme").SetWindowThemeAttribute(hwnd, 1, ctypes.byref(opt), 8)
            u = ctypes.WinDLL("user32")
            u.SetWindowPos(hwnd, 0, 0, 0, 0, 0, 0x27)
        except Exception:
            pass


def _page() -> str:
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, "webui", "dist", "index.html")


def main():
    if "--helper" in sys.argv:
        i = sys.argv.index("--helper")
        return serve(int(sys.argv[i + 1]), sys.argv[i + 2])
    if len(sys.argv) == 3 and sys.argv[1] == "--ai-backup" and sys.argv[2] in ("codex", "agy"):
        result = run_ai_backup(sys.argv[2])
        raise SystemExit(0 if result.get("complete") else 1)
    dev = "--dev" in sys.argv
    api = Api()
    t = api.theme()
    api._win = webview.create_window("ClearDesk", ("http://localhost:5173" if dev else _page()) + "#" + t, js_api=api,
                                     width=1180, height=780, min_size=(900, 600), background_color=BG[t])
    api._win.events.shown += lambda: api._caption(api.theme())
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    webview.start(debug=dev, http_server=not dev, icon=os.path.join(base, "app-brand.ico") if IS_WIN else None)


if __name__ == "__main__":
    main()
