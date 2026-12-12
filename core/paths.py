"""Thư mục gốc cho từng luật Dọn nhanh (Windows & macOS)."""

import os
import glob
import tempfile
from typing import List

from .common import IS_WIN, CleanItem, dir_size


def get_capcut_junk_bases() -> List[str]:
    if IS_WIN:
        local = os.environ.get("LOCALAPPDATA", "")
        ud = os.path.join(local, "CapCut", "User Data")
        targets = [
            os.path.join(ud, "Cache"),
            os.path.join(ud, "Download"),
            os.path.join(ud, "CEF"),
            os.path.join(ud, "Log"),
            os.path.join(ud, "ByteBench"),
        ]
    else:
        home = os.path.expanduser("~")
        ud1 = os.path.join(home, "Movies", "CapCut", "User Data")
        ud2 = os.path.join(home, "Library", "Containers", "com.lemon.lvoverseas", "Data", "Movies", "CapCut", "User Data")
        targets = []
        for ud in [ud1, ud2]:
            for sub in ["Cache", "Download", "CEF", "Log", "ByteBench"]:
                targets.append(os.path.join(ud, sub))
    return [t for t in targets if os.path.exists(t)]


def get_ide_vsix_cache_bases() -> List[str]:
    if IS_WIN:
        root = os.environ.get("APPDATA", "")
    else:
        root = os.path.join(os.path.expanduser("~"), "Library", "Application Support")
    bases = []
    for ide in ["Code", "Antigravity", "Kiro", "Cursor"]:
        for sub in ["CachedExtensionVSIXs", "CachedData"]:
            p = os.path.join(root, ide, sub)
            if os.path.exists(p):
                bases.append(p)
    return bases


_PROFILE_CACHES = ["Cache", "Code Cache", "GPUCache", "DawnCache", "DawnWebGPUCache", "DawnGraphiteCache"]
_ROOT_CACHES = ["ShaderCache", "GrShaderCache", "GraphiteDawnCache", "component_crx_cache", "extensions_crx_cache"]


def get_browser_cache_bases() -> List[str]:
    # ponytail: chỉ thư mục cache, không bao giờ History/Cookies/Login Data/Storage
    home = os.path.expanduser("~")
    if IS_WIN:
        local = os.environ.get("LOCALAPPDATA", "")
        user_data = [os.path.join(local, *p, "User Data") for p in [
            ("Google", "Chrome"), ("Microsoft", "Edge"), ("BraveSoftware", "Brave-Browser"),
            ("CocCoc", "Browser"), ("Chromium",), ("Vivaldi",)]]
        extra = [os.path.join(local, "Opera Software", "Opera Stable", "Cache")]
        ff_root = os.path.join(local, "Mozilla", "Firefox", "Profiles")
    else:
        sup, caches = os.path.join(home, "Library", "Application Support"), os.path.join(home, "Library", "Caches")
        user_data = [os.path.join(sup, *p) for p in [
            ("Google", "Chrome"), ("Microsoft Edge",), ("BraveSoftware", "Brave-Browser"), ("Chromium",)]]
        user_data += [os.path.join(caches, *p) for p in [
            ("Google", "Chrome"), ("Microsoft Edge",), ("BraveSoftware", "Brave-Browser"), ("Chromium",)]]
        extra = []
        ff_root = os.path.join(caches, "Firefox", "Profiles")

    bases = list(extra)
    for ud in user_data:
        if not os.path.isdir(ud):
            continue
        bases += [os.path.join(ud, c) for c in _ROOT_CACHES]
        try:
            profiles = [e.path for e in os.scandir(ud) if e.is_dir(follow_symlinks=False)
                        and (e.name in ("Default", "Guest Profile", "System Profile") or e.name.startswith("Profile "))]
        except OSError:
            profiles = []
        for prof in profiles:
            bases += [os.path.join(prof, c) for c in _PROFILE_CACHES]
    if os.path.isdir(ff_root):
        try:
            bases += [os.path.join(e.path, "cache2") for e in os.scandir(ff_root) if e.is_dir(follow_symlinks=False)]
        except OSError:
            pass
    return [b for b in bases if os.path.isdir(b)]


def get_user_temp_bases() -> List[str]:
    bases = []
    t = os.environ.get("TEMP") or tempfile.gettempdir()
    if t and os.path.exists(t):
        bases.append(t)
    if IS_WIN:
        local_temp = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Temp")
        if local_temp and os.path.exists(local_temp) and local_temp not in bases:
            bases.append(local_temp)
    return bases


def get_windows_temp_bases() -> List[str]:
    if IS_WIN:
        win = os.environ.get("WINDIR", r"C:\Windows")
        p = os.path.join(win, "Temp")
        return [p] if os.path.exists(p) else []
    else:
        # Trên macOS: ~/Library/Logs
        p = os.path.join(os.path.expanduser("~"), "Library", "Logs")
        return [p] if os.path.exists(p) else []


def get_crash_dump_bases() -> List[str]:
    bases = []
    if IS_WIN:
        local = os.environ.get("LOCALAPPDATA", "")
        dumps = os.path.join(local, "CrashDumps")
        if os.path.exists(dumps):
            bases.append(dumps)

        progdata = os.environ.get("PROGRAMDATA", r"C:\ProgramData")
        for sub in ["ReportArchive", "ReportQueue", "Temp"]:
            p = os.path.join(progdata, "Microsoft", "Windows", "WER", sub)
            if os.path.exists(p):
                bases.append(p)
    else:
        home = os.path.expanduser("~")
        for p in [
            os.path.join(home, "Library", "Logs", "DiagnosticReports"),
            os.path.join(home, "Library", "Application Support", "CrashReporter"),
        ]:
            if os.path.exists(p):
                bases.append(p)
    return bases


def get_delivery_optimization_bases() -> List[str]:
    if IS_WIN:
        win = os.environ.get("WINDIR", r"C:\Windows")
        targets = [
            os.path.join(win, "SoftwareDistribution", "DeliveryOptimization"),
            os.path.join(win, "Logs"),
        ]
        return [t for t in targets if os.path.exists(t)]
    else:
        # Trên macOS: Xcode DerivedData (nếu có)
        p = os.path.join(os.path.expanduser("~"), "Library", "Developer", "Xcode", "DerivedData")
        return [p] if os.path.exists(p) else []


def get_npm_pip_cache_bases() -> List[str]:
    bases = []
    home = os.path.expanduser("~")
    if IS_WIN:
        local = os.environ.get("LOCALAPPDATA", "")
        appdata = os.environ.get("APPDATA", "")
        candidates = [
            os.path.join(local, "npm-cache"),
            os.path.join(appdata, "npm-cache"),
            os.path.join(local, "pip", "cache"),
            os.path.join(local, "NuGet", "v3-cache"),
        ]
    else:
        candidates = [
            os.path.join(home, ".npm", "_cacache"),
            os.path.join(home, ".npm", "_npx"),
            os.path.join(home, "Library", "Caches", "pip"),
            os.path.join(home, "Library", "Caches", "Yarn"),
            os.path.join(home, "Library", "pnpm", "store"),
        ]
    for p in candidates:
        if os.path.exists(p) and p not in bases:
            bases.append(p)
    return bases


def get_huggingface_cache_bases() -> List[str]:
    user = os.path.expanduser("~")
    hf = os.path.join(user, ".cache", "huggingface", "hub")
    return [hf] if os.path.exists(hf) else []


def _zalo() -> str:
    if IS_WIN:
        return os.path.join(os.environ.get("APPDATA", ""), "ZaloData")
    return os.path.expanduser("~/Library/Application Support/ZaloData")  # ponytail: chưa thử trên Mac thật


def get_zalo_cache_bases() -> List[str]:
    r = _zalo()
    t = [os.path.join(r, d) for d in ("Cache", "Code Cache", "GPUCache", "DawnCache", "DawnGraphiteCache",
                                       "DawnWebGPUCache", os.path.join("media", "update"))]
    t += glob.glob(os.path.join(glob.escape(r), "Partitions", "*", "*Cache"))
    if IS_WIN:
        t.append(os.path.join(os.environ.get("LOCALAPPDATA", ""), "ZaloCallCrashDumps"))
    return [x for x in t if os.path.isdir(x)]


def get_zalo_media_bases() -> List[str]:
    dl = glob.glob(os.path.join(glob.escape(_zalo()), "media", "*", "ZaloDownloads"))
    t = [os.path.join(d, s) for d in dl for s in ("resource", "picture", "video", "voice", "richThumb", "fileThumb", "Cache")]
    return [x for x in t if os.path.isdir(x)]




def _hf_name(folder: str) -> str:
    kind, sep, rest = folder.partition("--")
    return rest.replace("--", "/") + ("" if kind == "models" else f" ({kind})") if sep else folder


def _once(path: str, seen: set) -> int:
    try:
        st = os.stat(path, follow_symlinks=False)
    except OSError:
        return 0
    key = (st.st_dev, st.st_ino)
    if os.path.islink(path) or key in seen:
        return 0
    seen.add(key)
    return st.st_size


def scan_hf_models():
    """Mỗi model một tên org/model; blob ở kho dùng chung lấy tên model từ file .refs."""
    bases = get_huggingface_cache_bases()
    items, seen = [], set()
    for base in bases:
        shared = os.path.join(base, "blobs")
        for e in os.scandir(base):
            if e.is_dir(follow_symlinks=False) and not e.name.startswith(".") and e.path != shared:
                size = sum(_once(os.path.join(r, f), seen) for r, _, fs in os.walk(e.path) for f in fs)
                items.append(CleanItem(e.path, size, "huggingface_cache", True, _hf_name(e.name)))
        for r, _, fs in os.walk(shared):
            for f in fs:
                p = os.path.join(r, f)
                try:
                    with open(p.removesuffix(".refs") + ".refs", encoding="utf-8") as fh:
                        owner = fh.readline().split("/")[0].strip()
                except OSError:
                    owner = ""
                name = _hf_name(owner) if owner else "Không rõ model"
                if owner and not os.path.isdir(os.path.join(base, owner)):
                    name += " · đã gỡ, còn sót"
                items.append(CleanItem(p, _once(p, seen), "huggingface_cache", False, name))
    return items, bases
