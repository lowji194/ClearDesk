"""Bản mới từ GitHub Releases: kiểm tra, tải, cài."""

import os
import sys
import atexit
import json
import time
import hashlib
import subprocess
import tempfile

VERSION = "1.0.0"
REPO = "lowji194/ClearDesk"
NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
CURL = ["curl", "-fsSL", "-A", "ClearDesk"]


def _ver(s: str) -> tuple:
    return tuple(int(x) for x in s.lstrip("v").split(".") if x.isdigit())


def latest(current: str = VERSION) -> dict | None:
    try:
        r = json.loads(subprocess.run(CURL + [f"https://api.github.com/repos/{REPO}/releases/latest"],
                                      capture_output=True, check=True, timeout=20, creationflags=NO_WINDOW).stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        return None
    ext = ".exe" if sys.platform == "win32" else ".dmg"
    a = next((a for a in r.get("assets", []) if a["name"].endswith(ext)), None)
    if not a or _ver(r.get("tag_name", "")) <= _ver(current):
        return None
    return {"version": r["tag_name"].lstrip("v"), "name": a["name"], "url": a["browser_download_url"],
            "size": a["size"], "digest": a.get("digest") or ""}


def download(u: dict, progress=lambda r: None) -> str:
    dest = os.path.join(tempfile.gettempdir(), u["name"])
    p = subprocess.Popen(CURL + ["-o", dest, u["url"]], creationflags=NO_WINDOW)
    while p.poll() is None:
        time.sleep(0.3)
        if os.path.exists(dest):
            progress(min(os.path.getsize(dest) / u["size"], 1))
    if p.returncode or os.path.getsize(dest) != u["size"]:
        raise OSError("Tải bản mới bị lỗi, thử lại sau.")
    if u["digest"].startswith("sha256:"):
        with open(dest, "rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != u["digest"][7:]:
                raise OSError("File tải về không khớp mã kiểm tra.")
    return dest


def install_on_exit(path: str):
    if sys.platform == "win32":
        # chờ helper admin thoát
        atexit.register(lambda: (time.sleep(1.5), os.startfile(path, arguments="/SILENT /SUPPRESSMSGBOXES /NORESTART /SP-")))
    else:
        atexit.register(subprocess.Popen, ["open", path])


if __name__ == "__main__":
    assert _ver("v2.10.0") > _ver("2.9.9") > _ver("2.0") and _ver("v2.1.0") == (2, 1, 0)
    u = latest("0.0.1")
    print("selfcheck update: ok", u and u["version"])
