"""Manage logon items from Run keys and Startup folders."""

from dataclasses import dataclass
import os
from pathlib import Path
import struct
import time

from .icons import icon_url
from .maintenance import _safe_path, resolve_shortcuts

if os.name == "nt":
    import winreg

RUN = r"Software\Microsoft\Windows\CurrentVersion\Run"
WOW_RUN = r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run"
APPROVED = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved"


@dataclass(frozen=True)
class Item:
    scope: str
    source: str
    approval: str
    name: str
    value: str
    value_type: int | None
    enabled: bool | None
    icon: str = ""
    signature: tuple = ()

    @property
    def hive(self):
        return winreg.HKEY_CURRENT_USER if self.scope == "user" else winreg.HKEY_LOCAL_MACHINE


def _view():
    return winreg.KEY_WOW64_64KEY


def _state(hive, category, name):
    try:
        with winreg.OpenKey(hive, APPROVED + "\\" + category, 0, winreg.KEY_READ | _view()) as key:
            data, kind = winreg.QueryValueEx(key, name)
    except FileNotFoundError:
        return True
    except PermissionError:
        return None
    if kind != winreg.REG_BINARY or len(data) != 12 or data[1:4] != bytes(3):
        return None
    return {2: True, 3: False}.get(data[0])


def _set_state(item, enabled):
    timestamp = 0 if enabled else time.time_ns() // 100 + 116444736000000000
    data = struct.pack("<IQ", 2 if enabled else 3, timestamp)
    with winreg.CreateKeyEx(item.hive, APPROVED + "\\" + item.approval, 0,
                            winreg.KEY_SET_VALUE | _view()) as key:
        winreg.SetValueEx(key, item.name, 0, winreg.REG_BINARY, data)


def _approval_writable(item):
    for path in (APPROVED + "\\" + item.approval, APPROVED):
        try:
            with winreg.OpenKey(item.hive, path, 0, winreg.KEY_WRITE | _view()):
                return True
        except FileNotFoundError:
            continue
        except OSError:
            return False
    return item.scope == "user"


def _source_writable(item):
    if item.value_type is None:
        return item.scope == "user" or os.access(item.source, os.W_OK)
    try:
        with winreg.OpenKey(item.hive, item.source, 0, winreg.KEY_SET_VALUE | _view()):
            return True
    except OSError:
        return False


def _file_signature(path):
    current = path.stat()
    return current.st_size, current.st_mtime_ns, current.st_ino


def items():
    if os.name != "nt":
        return []
    result = []
    for scope, source, label in [("user", RUN, "Run"), ("all", RUN, "Run"), ("all", WOW_RUN, "Run32")]:
        hive = winreg.HKEY_CURRENT_USER if scope == "user" else winreg.HKEY_LOCAL_MACHINE
        try:
            with winreg.OpenKey(hive, source, 0, winreg.KEY_READ | _view()) as key:
                for i in range(winreg.QueryInfoKey(key)[1]):
                    name, value, value_type = winreg.EnumValue(key, i)
                    if not name or value_type not in (winreg.REG_SZ, winreg.REG_EXPAND_SZ) or not value:
                        continue
                    result.append(Item(scope, source, label, name, value, value_type,
                                       _state(hive, label, name), icon_url(value)))
        except OSError:
            continue

    for scope, base in [("user", os.environ.get("APPDATA")), ("all", os.environ.get("PROGRAMDATA"))]:
        if not base:
            continue
        folder = Path(base) / "Microsoft/Windows/Start Menu/Programs/Startup"
        if not _safe_path(folder):
            continue
        hive = winreg.HKEY_CURRENT_USER if scope == "user" else winreg.HKEY_LOCAL_MACHINE
        try:
            candidates = [path for path in folder.iterdir() if _safe_path(path) and path.is_file()
                          and path.suffix.lower() in {".lnk", ".exe", ".cmd", ".bat", ".vbs", ".js"}]
        except OSError:
            continue
        try:
            targets = {row["path"]: (row.get("icon", ""), row.get("target", "")) for row in
                       resolve_shortcuts([str(path) for path in candidates if path.suffix.lower() == ".lnk"])}
        except Exception:
            targets = {}
        for path in candidates:
            try:
                signature = _file_signature(path)
            except OSError:
                continue
            custom_icon, target = targets.get(str(path), ("", str(path)))
            result.append(Item(scope, str(folder), "StartupFolder", path.name, str(path), None,
                               _state(hive, "StartupFolder", path.name),
                               (icon_url(custom_icon) if custom_icon else "") or icon_url(target), signature))
    return sorted(result, key=lambda item: item.name.casefold())


def public(item, index):
    return dict(id=index, name=item.name, command=item.value, source=item.source, scope=item.scope,
                enabled=item.enabled, icon=item.icon, canToggle=item.enabled is not None and _approval_writable(item),
                canDelete=_source_writable(item))


def update(item, action):
    if action not in ("enable", "disable", "delete"):
        raise ValueError("Thao tác không hợp lệ.")
    if item.value_type is None:
        path = Path(item.value)
        if not _safe_path(path) or _file_signature(path) != item.signature:
            raise ValueError("Mục khởi động đã thay đổi. Hãy làm mới danh sách.")
        if action == "delete":
            from send2trash import send2trash
            send2trash(str(path))
            return
    else:
        access = winreg.KEY_QUERY_VALUE | (winreg.KEY_SET_VALUE if action == "delete" else 0)
        with winreg.OpenKey(item.hive, item.source, 0, access | _view()) as key:
            if winreg.QueryValueEx(key, item.name) != (item.value, item.value_type):
                raise ValueError("Mục khởi động đã thay đổi. Hãy làm mới danh sách.")
            if action == "delete":
                winreg.DeleteValue(key, item.name)
                return
    if _state(item.hive, item.approval, item.name) != item.enabled or item.enabled is None:
        raise ValueError("Trạng thái đã thay đổi hoặc chưa được Windows nhận diện.")
    _set_state(item, action == "enable")
