"""Scoped scanning for empty directories and orphaned uninstall entries."""

import os
from functools import lru_cache
from pathlib import Path
import subprocess
import time

from . import maintenance, shortcuts
from .disk_scan import local_fixed


_REGISTRY_SCOPES = {
    "user": ("HKCU", r"Software\Microsoft\Windows\CurrentVersion\Uninstall", "Ứng dụng của người dùng"),
    "machine": ("HKLM", r"Software\Microsoft\Windows\CurrentVersion\Uninstall", "Ứng dụng toàn máy · 64-bit"),
    "machine32": ("HKLM", r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall", "Ứng dụng toàn máy · 32-bit"),
}
_SYSTEM_FOLDERS = ("WINDIR", "ProgramFiles", "ProgramFiles(x86)", "PROGRAMDATA", "ProgramW6432")


def scopes(kind):
    if os.name != "nt":
        return []
    if kind == "registry":
        return [{"id": id, "name": name, "detail": hive + "\\" + path}
                for id, (hive, path, name) in _REGISTRY_SCOPES.items()]
    if kind == "empty":
        return [{"id": "default", "name": "Vị trí mặc định", "detail": "Thư mục Temp của người dùng"},
                *shortcuts.scopes()[1:]]
    raise ValueError("Công cụ không hợp lệ.")


@lru_cache(maxsize=26)
def _protected_roots(anchor):
    forbidden = {Path(os.environ[key]) for key in _SYSTEM_FOLDERS if os.environ.get(key)}
    forbidden.update({Path(anchor) / "$Recycle.Bin", Path(anchor) / "System Volume Information"})
    return tuple(forbidden)


def _protected(path):
    return any(path.is_relative_to(root) for root in _protected_roots(path.anchor))


def _empty_roots(ids):
    selected = shortcuts.selected_roots([item for item in ids if item != "default"]) if any(
        item != "default" for item in ids) else []
    if "default" in ids:
        temp = Path(os.environ["LOCALAPPDATA"]) / "Temp"
        if local_fixed(temp.anchor) and not any(temp.is_relative_to(drive) for drive in selected):
            selected.append(temp)
    return selected


def _scan_empty(ids, ignored, stopped, progress, counts):
    rows = {}
    visited = set()
    for root in _empty_roots(ids):
        if not maintenance._safe_path(root):
            counts["skipped"] += 1
            continue
        stack = [root]
        while stack and not stopped():
            folder = stack.pop()
            key = shortcuts._key(folder)
            if key in visited or _protected(folder):
                continue
            visited.add(key)
            try:
                if folder.lstat().st_file_attributes & shortcuts._OFFLINE:
                    continue
            except OSError:
                counts["skipped"] += 1
                continue
            counts["folders"] += 1
            counts["checked"] += 1
            progress(folder)
            try:
                with os.scandir(folder) as entries:
                    empty = True
                    for entry in entries:
                        empty = False
                        if stopped():
                            break
                        try:
                            if (entry.is_dir(follow_symlinks=False)
                                    and not entry.stat(follow_symlinks=False).st_file_attributes & shortcuts._OFFLINE):
                                stack.append(Path(entry.path))
                        except OSError:
                            counts["skipped"] += 1
                if empty and folder != root and key not in ignored and not stopped():
                    info = folder.stat(follow_symlinks=False)
                    if not info.st_file_attributes & shortcuts._OFFLINE:
                        rows[str(folder)] = ("Thư mục trống", True, (info.st_ino, info.st_mtime_ns))
                        counts["found"] += 1
            except OSError:
                counts["skipped"] += 1
    return rows


def _scan_registry(ids, ignored, stopped, progress, counts):
    import winreg
    from .apps import _reg_values

    rows = {}
    for id in dict.fromkeys(ids):
        scope, path, _ = _REGISTRY_SCOPES[id]
        hive = winreg.HKEY_CURRENT_USER if scope == "HKCU" else winreg.HKEY_LOCAL_MACHINE
        try:
            with winreg.OpenKey(hive, path) as root:
                for index in range(winreg.QueryInfoKey(root)[0]):
                    if stopped():
                        break
                    try:
                        name = winreg.EnumKey(root, index)
                    except OSError:
                        counts["skipped"] += 1
                        continue
                    relative = path + "\\" + name
                    full = scope + "\\" + relative
                    counts["checked"] += 1
                    progress(full)
                    if shortcuts._key(full) in ignored:
                        continue
                    values = dict(_reg_values(hive, relative))
                    target = values.get("InstallLocation")
                    local = maintenance._local_path(target) if isinstance(target, str) else None
                    if local is not None and local_fixed(local.anchor) and maintenance._missing_local(local):
                        rows[full] = (target, maintenance._orphan_uninstaller(values), values)
                        counts["found"] += 1
        except FileNotFoundError:
            continue
        except OSError:
            counts["skipped"] += 1
    return rows


def scan(kind, ids, ignored, stopped, update):
    allowed = {scope["id"] for scope in scopes(kind)}
    if not isinstance(ids, list) or not ids or any(not isinstance(id, str) or id not in allowed for id in ids):
        raise ValueError("Chọn ít nhất một phạm vi quét.")
    counts = dict(folders=0, checked=0, skipped=0, found=0)
    last = 0

    def progress(path, force=False):
        nonlocal last
        now = time.monotonic()
        if force or now - last >= .3:
            last = now
            update(dict(counts, path=str(path)))

    method = _scan_empty if kind == "empty" else _scan_registry
    rows = method(ids, ignored, stopped, progress, counts)
    progress("", True)
    return rows, dict(counts, stopped=stopped())


def clean(kind, rows):
    done, failed, backups = [], [], []
    for path, (_, removable, signature) in rows.items():
        try:
            if not removable:
                raise ValueError("Mục chỉ để đối chiếu.")
            if kind == "empty":
                directory = Path(path)
                if directory == Path(directory.anchor) or _protected(directory) or not maintenance._safe_path(directory):
                    raise ValueError("Thư mục không đủ điều kiện xóa.")
                info = directory.stat(follow_symlinks=False)
                if (info.st_ino, info.st_mtime_ns) != signature:
                    raise ValueError("Thư mục đã thay đổi.")
                directory.rmdir()
            else:
                backups.append(maintenance.remove_orphan_registry(path, signature))
            done.append(path)
        except (OSError, ValueError, subprocess.SubprocessError):
            failed.append(path)
    return dict(done=done, failed=failed, backups=backups)
