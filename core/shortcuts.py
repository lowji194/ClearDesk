"""Find missing Windows shortcut targets in explicitly selected locations."""

import ctypes
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import time

from .disk_scan import local_fixed
from .maintenance import _local_path, _missing_local, _safe_path, resolve_shortcuts

_OFFLINE = stat.FILE_ATTRIBUTE_REPARSE_POINT | stat.FILE_ATTRIBUTE_OFFLINE
_SKIP = {"$recycle.bin", "system volume information"}
_BATCH = 80


def _key(path):
    return os.path.normcase(os.path.normpath(path))


def default_roots():
    import winreg
    roots = [Path.home() / "Desktop", Path(os.environ["PUBLIC"]) / "Desktop",
             Path(os.environ["APPDATA"]) / "Microsoft/Windows/Start Menu/Programs",
             Path(os.environ["PROGRAMDATA"]) / "Microsoft/Windows/Start Menu/Programs"]
    for hive, values in ((winreg.HKEY_CURRENT_USER, ("Desktop", "Start Menu")),
                         (winreg.HKEY_LOCAL_MACHINE, ("Common Desktop", "Common Start Menu"))):
        try:
            with winreg.OpenKey(hive, r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders") as key:
                for name in values:
                    try:
                        value, _ = winreg.QueryValueEx(key, name)
                        root = _local_path(value) if isinstance(value, str) else None
                        if root is not None:
                            roots.append(root)
                    except OSError:
                        continue
        except OSError:
            continue
    return list(dict.fromkeys(root for root in roots if root.is_dir()))


def scopes():
    if os.name != "nt":
        return []
    kernel = ctypes.windll.kernel32
    mask = kernel.GetLogicalDrives()
    result = [{"id": "default", "name": "Vị trí mặc định", "detail": "Desktop và menu Start, gồm cả vị trí dùng chung"}]
    for index in range(26):
        drive = f"{chr(65 + index)}:\\"
        if not mask & (1 << index) or not local_fixed(drive):
            continue
        label = ctypes.create_unicode_buffer(261)
        kernel.GetVolumeInformationW(drive, label, len(label), None, None, None, None, 0)
        result.append({"id": drive, "name": f"{label.value or 'Ổ đĩa cục bộ'} ({drive[:2]})", "detail": drive})
    return result


def selected_roots(ids):
    allowed = {item["id"] for item in scopes()}
    if not isinstance(ids, list) or not ids or any(not isinstance(item, str) or item not in allowed for item in ids):
        raise ValueError("Chọn ít nhất một vị trí quét còn khả dụng.")
    roots = [Path(item) for item in dict.fromkeys(ids) if item != "default"]
    if "default" in ids:
        roots.extend(root for root in default_roots() if local_fixed(root.anchor) and not any(root.is_relative_to(drive) for drive in roots))
    return roots


def _signature(path):
    info = path.stat(follow_symlinks=False)
    if info.st_file_attributes & _OFFLINE or not stat.S_ISREG(info.st_mode):
        raise OSError("Shortcut bị chuyển hướng hoặc không phải tệp.")
    return (info.st_size, info.st_mtime_ns, info.st_ino)


def _advertised(path):
    product = ctypes.create_unicode_buffer(39)
    feature = ctypes.create_unicode_buffer(256)
    component = ctypes.create_unicode_buffer(39)
    return ctypes.windll.msi.MsiGetShortcutTargetW(str(path), product, feature, component) == 0


def _ordinary_missing(path, target):
    local = _local_path(target) if target else None
    if local is None or not local_fixed(local.anchor) or not _missing_local(local):
        return False
    # A missing component behind a reparse point may be temporarily offline.
    for parent in local.parents:
        try:
            if parent.lstat().st_file_attributes & (stat.FILE_ATTRIBUTE_REPARSE_POINT | stat.FILE_ATTRIBUTE_OFFLINE):
                return False
        except FileNotFoundError:
            continue
        except OSError:
            return False
    return not _advertised(path)


def scan(roots, ignored, stopped, progress, resolve=resolve_shortcuts):
    counts = dict(folders=0, checked=0, skipped=0, found=0)
    rows, batch, seen = {}, [], set()
    last = 0.0

    def emit(path, force=False):
        nonlocal last
        now = time.monotonic()
        if force or now - last >= 0.3:
            last = now
            progress(dict(counts, path=str(path)))

    def flush():
        if not batch:
            return
        requested = dict(batch)
        batch.clear()
        try:
            records = resolve(list(requested))
        except (OSError, ValueError, subprocess.SubprocessError):
            counts["skipped"] += len(requested)
            return
        counts["skipped"] += max(0, len(requested) - len(records))
        for item in records:
            if stopped():
                break
            path = item["path"]
            target = item.get("target", "")
            if path not in requested:
                continue
            counts["checked"] += 1
            try:
                unchanged = _signature(Path(path)) == requested[path]
                broken = unchanged and _ordinary_missing(Path(path), target)
            except OSError:
                counts["skipped"] += 1
                continue
            if broken:
                rows[path] = (target, requested[path])
                counts["found"] += 1
        emit(next(reversed(requested)))

    visited = set()
    for root in roots:
        if stopped():
            break
        if not _safe_path(root):
            counts["skipped"] += 1
            continue
        stack = [root]
        while stack and not stopped():
            folder = stack.pop()
            folder_key = _key(folder)
            if folder_key in visited:
                continue
            visited.add(folder_key)
            try:
                if folder.lstat().st_file_attributes & _OFFLINE:
                    continue
            except OSError:
                counts["skipped"] += 1
                continue
            counts["folders"] += 1
            emit(folder)
            try:
                with os.scandir(folder) as children:
                    for child in children:
                        if stopped():
                            break
                        if child.name.casefold() in _SKIP:
                            continue
                        try:
                            info = child.stat(follow_symlinks=False)
                        except OSError:
                            counts["skipped"] += 1
                            continue
                        if info.st_file_attributes & _OFFLINE:
                            continue
                        if stat.S_ISDIR(info.st_mode):
                            stack.append(Path(child.path))
                            continue
                        if not stat.S_ISREG(info.st_mode) or not child.name.lower().endswith(".lnk"):
                            continue
                        identity = _key(child.path)
                        if identity in seen or identity in ignored:
                            continue
                        seen.add(identity)
                        try:
                            batch.append((child.path, _signature(Path(child.path))))
                        except OSError:
                            counts["skipped"] += 1
                            continue
                        if len(batch) >= _BATCH:
                            flush()
            except OSError:
                counts["skipped"] += 1
    if not stopped():
        flush()
    emit("", True)
    return rows, dict(counts, stopped=stopped())


def recycle(rows):
    from send2trash import send2trash
    safe, done, failed = {}, [], []
    for path, scanned in rows.items():
        try:
            signature = _signature(Path(path))
            if not _safe_path(Path(path)) or scanned[1] != signature:
                raise OSError()
            safe[path] = scanned
        except OSError:
            failed.append(path)

    paths = list(safe)
    for index in range(0, len(paths), _BATCH):
        batch = paths[index:index + _BATCH]
        try:
            targets = {row["path"]: row.get("target", "") for row in resolve_shortcuts(batch)}
        except (OSError, ValueError, subprocess.SubprocessError):
            failed.extend(batch)
            continue
        for path in batch:
            try:
                target, signature = safe[path]
                if (targets.get(path) != target or not _safe_path(Path(path))
                        or _signature(Path(path)) != signature or not _ordinary_missing(Path(path), target)):
                    raise OSError()
                send2trash(path)
                done.append(path)
            except OSError:
                failed.append(path)
    return {"done": done, "failed": failed}


def ignored_file(kind="shortcut"):
    return Path(os.environ["LOCALAPPDATA"]) / "ClearDesk" / f"{kind}-ignore.json"


def read_ignored(kind="shortcut"):
    try:
        data = json.loads(ignored_file(kind).read_text(encoding="utf-8"))
        return [item for item in data if isinstance(item, str)] if isinstance(data, list) else []
    except FileNotFoundError:
        return []


def save_ignored(paths, kind="shortcut"):
    target = ignored_file(kind)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=target.parent, encoding="utf-8", delete=False) as stream:
        temp = Path(stream.name)
        try:
            json.dump(list(dict.fromkeys(paths)), stream, ensure_ascii=False)
        except Exception:
            stream.close()
            temp.unlink(missing_ok=True)
            raise
    try:
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)

