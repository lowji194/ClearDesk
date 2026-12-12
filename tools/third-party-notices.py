"""Gom giấy phép mọi thành phần được đóng vào bản build, ghi ra notices/.

Chạy sau pip install + npm run build, trong đúng môi trường Python dùng để build:
    python tools/third-party-notices.py
Ra notices/LICENSE.txt và notices/THIRD_PARTY_NOTICES.txt (UTF-8 có BOM để Inno Setup đọc đúng tiếng Việt).
"""

import os
import re
import sys
from importlib.metadata import distributions

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "notices")
BUILD_ONLY = {"pip", "setuptools", "wheel", "pyinstaller", "pyinstaller-hooks-contrib", "altgraph", "macholib",
              "pefile", "pywin32-ctypes"}
WEB = ["react", "react-dom", "scheduler", "@phosphor-icons/react", "tailwindcss", "vite"]
LIC_NAME = re.compile(r"^(LICEN[CS]E|COPYING|NOTICE)", re.I)
RULE = "-" * 78


def _read(path: str) -> str:
    with open(path, encoding="utf-8", errors="replace") as f:
        return f.read().strip()


def python_packages():
    """[(tên==bản, văn bản giấy phép)] của các gói Python đang cài, bỏ công cụ build."""
    out = []
    for d in distributions():
        name = d.metadata["Name"]
        if not name or name.lower() in BUILD_ONLY:
            continue
        texts = [d.locate_file(f).read_text(errors="replace").strip() for f in d.files or []
                 if ".dist-info" in str(f) and LIC_NAME.match(os.path.basename(str(f)))]
        if not texts:  # gói không kèm file giấy phép: ghi tên giấy phép + tác giả + nơi lấy mã
            m = d.metadata
            url = m.get("Home-page") or next((u.split(",")[-1].strip() for u in m.get_all("Project-URL") or []), "")
            texts = [f"{m.get('License-Expression') or m.get('License') or 'Không rõ giấy phép'} License\n"
                     f"Copyright (c) {m.get('Author') or m.get('Author-email') or name}\n{url}".strip()]
        out.append((f"{name} {d.version}", "\n\n".join(texts)))
    return sorted(out, key=lambda x: x[0].lower())


def python_runtime():
    for p in (os.path.join(sys.base_prefix, "LICENSE.txt"), os.path.join(os.path.dirname(os.__file__), "LICENSE.txt")):
        if os.path.isfile(p):
            return f"Python {sys.version.split()[0]}", _read(p)
    return f"Python {sys.version.split()[0]}", "Python Software Foundation License (https://docs.python.org/3/license.html)"


def web_packages():
    out = []
    for pkg in WEB:
        base = os.path.join(ROOT, "webui", "node_modules", *pkg.split("/"))
        lic = next((os.path.join(base, f) for f in sorted(os.listdir(base)) if LIC_NAME.match(f)), None) \
            if os.path.isdir(base) else None
        if not lic:
            sys.exit(f"thiếu giấy phép của {pkg}: chạy npm ci trong webui trước")
        with open(os.path.join(base, "package.json"), encoding="utf-8") as f:
            ver = re.search(r'"version"\s*:\s*"([^"]+)"', f.read())
        text = _read(lic).split("# Licenses of bundled dependencies")[0].strip()  # vite: chỉ phần lõi vào app
        out.append((f"{pkg} {ver.group(1) if ver else ''}".strip(), text))
    return out


def main():
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding="utf-8")  # console Windows (cp1252) không in được tiếng Việt
    os.makedirs(OUT, exist_ok=True)
    groups = {}  # gộp các gói cùng nội dung giấy phép (vd. hàng chục gói pyobjc)
    for title, text in [python_runtime()] + python_packages() + web_packages() + \
            [("Google Sans Flex (font)", _read(os.path.join(ROOT, "webui", "public", "fonts", "OFL.txt")))]:
        groups.setdefault(text, []).append(title)
    parts = ["THÀNH PHẦN BÊN THỨ BA / THIRD-PARTY NOTICES",
             "",
             "ClearDesk có dùng các thành phần mã nguồn mở dưới đây. Mỗi thành phần theo giấy phép riêng của nó.",
             "ClearDesk includes the open-source components below, each under its own license."]
    for text, titles in groups.items():
        parts += ["", RULE, "\n".join(titles), RULE, "", text]
    with open(os.path.join(OUT, "THIRD_PARTY_NOTICES.txt"), "w", encoding="utf-8-sig", newline="\r\n") as f:
        f.write("\n".join(parts) + "\n")
    with open(os.path.join(OUT, "LICENSE.txt"), "w", encoding="utf-8-sig", newline="\r\n") as f:
        f.write(_read(os.path.join(ROOT, "LICENSE")) + "\n")
    print(f"notices: {sum(len(t) for t in groups.values())} thành phần, {len(groups)} giấy phép")


if __name__ == "__main__":
    main()
