"""Shared Windows path, shell-link and Registry operations for cleanup."""

import json
import os
from pathlib import Path
import re
import stat
import subprocess
from uuid import uuid4


def _safe_path(path):
    try:
        return all(
            not item.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
            for item in (path, *path.parents)
        )
    except OSError:
        return False


def _local_path(value):
    path = os.path.expandvars(value.strip().strip('"'))
    return Path(path) if re.match(r"^[A-Za-z]:[\\/]", path) else None


def _missing_local(path):
    if path is None or not _safe_path(Path(path.anchor)):
        return False
    import ctypes
    if ctypes.windll.kernel32.GetDriveTypeW(path.anchor) != 3:
        return False
    try:
        path.stat()
    except FileNotFoundError:
        return True
    except OSError:
        pass
    return False


def resolve_shortcuts(links):
    if not links:
        return []
    script = r"""
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$shell = New-Object -ComObject WScript.Shell
$result = foreach ($link in ([Console]::In.ReadToEnd() | ConvertFrom-Json)) {
    try {
        $shortcut = $shell.CreateShortcut($link)
        @{ path = $link; target = $shortcut.TargetPath; icon = $shortcut.IconLocation }
    } catch {}
}
ConvertTo-Json -InputObject @($result) -Compress
"""
    executable = Path(os.environ["WINDIR"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    completed = subprocess.run([str(executable), "-NoProfile", "-NonInteractive", "-Command", script],
                               input=json.dumps(links), text=True, encoding="utf-8", capture_output=True,
                               timeout=45, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    return json.loads(completed.stdout)


def _orphan_uninstaller(values):
    from .icons import _split

    if (not values.get("DisplayName") or values.get("SystemComponent") or
            values.get("WindowsInstaller") or values.get("ParentKeyName")):
        return False
    location = values.get("InstallLocation")
    command = values.get("UninstallString")
    if not isinstance(location, str) or not isinstance(command, str):
        return False
    folder = _local_path(location)
    executable = _local_path(_split(command)[0])
    return (executable is not None and folder is not None and executable.is_relative_to(folder)
            and _missing_local(folder) and _missing_local(executable))


def remove_orphan_registry(path, snapshot=None):
    import winreg
    from .apps import _reg_values

    scope, key = path.split(chr(92), 1)
    allowed = (r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
               r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall")
    if scope not in ("HKCU", "HKLM") or key.rpartition(chr(92))[0] not in allowed:
        raise ValueError("Mục Registry nằm ngoài nhánh gỡ ứng dụng.")
    hive = winreg.HKEY_CURRENT_USER if scope == "HKCU" else winreg.HKEY_LOCAL_MACHINE
    data = dict(_reg_values(hive, key))
    if (snapshot is not None and data != snapshot) or not _orphan_uninstaller(data):
        raise ValueError("Thông tin gỡ ứng dụng đã thay đổi.")
    with winreg.OpenKey(hive, key) as entry:
        if winreg.QueryInfoKey(entry)[0]:
            raise ValueError("Mục có khóa con, cần kiểm tra thủ công.")
    folder = Path(os.environ["LOCALAPPDATA"]) / "ClearDesk" / "registry-backups"
    folder.mkdir(parents=True, exist_ok=True)
    if not _safe_path(folder):
        raise ValueError("Thư mục sao lưu Registry bị chuyển hướng.")
    exported = folder / (uuid4().hex + ".reg")
    executable = Path(os.environ["WINDIR"]) / "System32/reg.exe"
    subprocess.run([str(executable), "export", path, str(exported)], capture_output=True,
                   timeout=20, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    if not exported.is_file() or not exported.stat().st_size or dict(_reg_values(hive, key)) != data:
        raise ValueError("Không xác nhận được bản sao Registry hoặc mục đã thay đổi.")
    winreg.DeleteKey(hive, key)
    return str(exported)
