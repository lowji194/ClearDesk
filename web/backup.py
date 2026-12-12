"""Per-profile configuration and Windows Task Scheduler integration."""

from datetime import datetime, timedelta
import getpass
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from xml.etree.ElementTree import Element, SubElement, tostring

from core import ai_backup

WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
MONTHS = ("January", "February", "March", "April", "May", "June",
          "July", "August", "September", "October", "November", "December")
OPTIONS = dict(frequency="daily", weekday=0, monthday=1, keep=0, closeApps=False)

CONFIG = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "ClearDesk" / "ai-backup"


def _write(path, data):
    CONFIG.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=CONFIG, delete=False) as stream:
        try:
            json.dump(data, stream, ensure_ascii=False)
        except Exception:
            stream.close()
            Path(stream.name).unlink(missing_ok=True)
            raise
    try:
        os.replace(stream.name, path)
    finally:
        Path(stream.name).unlink(missing_ok=True)


def _read(path, fallback):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return fallback


def profile(kind):
    _, default_path = ai_backup.DEFAULTS[kind]
    saved = _read(CONFIG / f"{kind}.json", {"destination": default_path, "time": "02:00", "enabled": False})
    return {**OPTIONS, **saved, "last": _read(CONFIG / f"{kind}-last.json", None)}


def _schtasks(*args):
    program = Path(os.environ["WINDIR"]) / "System32" / "schtasks.exe"
    return subprocess.run([str(program), *args], capture_output=True, timeout=20,
                          creationflags=subprocess.CREATE_NO_WINDOW)


def _configure_task(kind, time, enabled, frequency="daily", weekday=0, monthday=1):
    name = f"Windows-AI-Backup-{kind}"
    if not enabled:
        if _schtasks("/Query", "/TN", name).returncode == 0 and _schtasks("/Delete", "/TN", name, "/F").returncode:
            raise ValueError("Không thể xóa lịch trong Windows Task Scheduler.")
        return
    hours, minutes = map(int, time.split(":"))
    now = datetime.now(ai_backup.VN)
    start = now.replace(hour=hours, minute=minutes, second=0, microsecond=0)
    if start <= now:
        start += timedelta(days=1)
    ns = "http://schemas.microsoft.com/windows/2004/02/mit/task"
    task = Element("Task", {"version": "1.2", "xmlns": ns})
    triggers = SubElement(task, "Triggers")
    daily = SubElement(triggers, "CalendarTrigger")
    SubElement(daily, "StartBoundary").text = start.isoformat()
    SubElement(daily, "Enabled").text = "true"
    if frequency == "weekly":
        weekly = SubElement(daily, "ScheduleByWeek")
        SubElement(weekly, "WeeksInterval").text = "1"
        SubElement(SubElement(weekly, "DaysOfWeek"), WEEKDAYS[weekday])
    elif frequency == "monthly":
        monthly = SubElement(daily, "ScheduleByMonth")
        SubElement(SubElement(monthly, "DaysOfMonth"), "Day").text = str(monthday)
        months = SubElement(monthly, "Months")
        for month in MONTHS:
            SubElement(months, month)
    else:
        SubElement(SubElement(daily, "ScheduleByDay"), "DaysInterval").text = "1"
    principal = SubElement(SubElement(task, "Principals"), "Principal", {"id": "User"})
    domain = os.environ.get("USERDOMAIN")
    SubElement(principal, "UserId").text = f"{domain}\\{getpass.getuser()}" if domain else getpass.getuser()
    SubElement(principal, "LogonType").text = "InteractiveToken"
    import ctypes
    is_admin = bool(ctypes.windll.shell32.IsUserAnAdmin()) if os.name == "nt" else False
    SubElement(principal, "RunLevel").text = "HighestAvailable" if (getattr(sys, "frozen", False) or is_admin) else "LeastPrivilege"
    settings = SubElement(task, "Settings")
    SubElement(settings, "MultipleInstancesPolicy").text = "IgnoreNew"
    SubElement(settings, "DisallowStartIfOnBatteries").text = "false"
    SubElement(settings, "StopIfGoingOnBatteries").text = "false"
    SubElement(settings, "StartWhenAvailable").text = "true"
    action = SubElement(SubElement(task, "Actions", {"Context": "User"}), "Exec")
    SubElement(action, "Command").text = sys.executable
    args = ["--ai-backup", kind]
    if not getattr(sys, "frozen", False):
        args.insert(0, str(Path(__file__).resolve().parents[1] / "main.py"))
    SubElement(action, "Arguments").text = subprocess.list2cmdline(args)
    CONFIG.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=CONFIG, suffix=".xml", delete=False) as stream:
        stream.write(tostring(task, encoding="utf-16", xml_declaration=True))
    try:
        result = _schtasks("/Create", "/TN", name, "/XML", stream.name, "/F")
        if result.returncode:
            raise ValueError("Windows Task Scheduler từ chối đăng ký lịch.")
    finally:
        Path(stream.name).unlink(missing_ok=True)


def save_profile(kind, destination, time, enabled, frequency, weekday, monthday, keep, close_apps=False):
    old = profile(kind)
    path = Path(destination)
    if not path.is_absolute() or not ai_backup.safe_tree(path) or not path.is_dir():
        raise ValueError("Chọn thư mục đích đang tồn tại và không chuyển hướng.")
    if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", time):
        raise ValueError("Giờ phải có dạng HH:MM.")
    if frequency not in ("daily", "weekly", "monthly"):
        raise ValueError("Tần suất không hợp lệ.")
    if any(type(value) is not int or not low <= value <= high
           for value, low, high in [(weekday, 0, 6), (monthday, 1, 28), (keep, 0, 999)]):
        raise ValueError("Ngày hoặc số bản giữ lại không hợp lệ.")
    new = dict(destination=str(path), time=time, enabled=bool(enabled),
               frequency=frequency, weekday=weekday, monthday=monthday, keep=keep, closeApps=bool(close_apps))
    _write(CONFIG / f"{kind}.json", new)
    try:
        _configure_task(kind, time, enabled, frequency, weekday, monthday)
    except Exception:
        old.pop("last", None)
        _write(CONFIG / f"{kind}.json", old)
        raise
    return profile(kind)


def run(kind, destination=None, keep=None, progress=None, close_apps=None):
    import msvcrt
    CONFIG.mkdir(parents=True, exist_ok=True)
    with (CONFIG / f"{kind}.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            return {"error": "Đã có một lượt sao lưu loại này đang chạy."}
        try:
            try:
                config = profile(kind)
                keep = config["keep"] if keep is None else keep
                close_apps = bool(config.get("closeApps", False)) if close_apps is None else bool(close_apps)
                if type(keep) is not int or not 0 <= keep <= 999:
                    raise ValueError("Số bản giữ lại không hợp lệ.")
                report = ai_backup.backup(kind, destination or config["destination"], progress=progress, close_apps=close_apps)
                if report.get("complete") and report.get("verified") and report.get("path") and keep:
                    removed, skipped = ai_backup.prune_verified(kind, Path(report["path"]), keep)
                    report.update(removed=removed, retentionSkipped=skipped)
                    if progress:
                        progress({
                            "stage": "retention",
                            "ratio": 0.99,
                            "message": f"Dọn bản sao lưu cũ: đã xóa {removed} bản" + (f", giữ lại {skipped} bản" if skipped else ""),
                            "detail": report["path"],
                            "level": "warn" if skipped else "ok",
                            "log": True,
                            "time": datetime.now(ai_backup.VN).strftime("%H:%M:%S"),
                            "stats": {
                                "files": report.get("files", 0),
                                "bytes": report.get("bytes", 0),
                                "sanitized": report.get("sanitized", 0),
                                "skipped": report.get("skipped", 0),
                                "totalFiles": report.get("files", 0),
                            },
                        })
                if progress and report.get("path"):
                    progress({
                        "stage": "done",
                        "ratio": 1.0,
                        "message": "Sao lưu hoàn tất và đã kiểm chứng.",
                        "detail": report["path"],
                        "level": "ok",
                        "log": True,
                        "time": datetime.now(ai_backup.VN).strftime("%H:%M:%S"),
                        "stats": {
                            "files": report.get("files", 0),
                            "bytes": report.get("bytes", 0),
                            "sanitized": report.get("sanitized", 0),
                            "skipped": report.get("skipped", 0),
                            "totalFiles": report.get("files", 0),
                        },
                    })
            except (OSError, ValueError, KeyError) as error:
                report = {"error": str(error)}
                if progress:
                    progress({
                        "stage": "error",
                        "ratio": 1.0,
                        "message": str(error),
                        "detail": "",
                        "level": "error",
                        "log": True,
                        "time": datetime.now(ai_backup.VN).strftime("%H:%M:%S"),
                    })
            report["at"] = datetime.now(ai_backup.VN).isoformat(timespec="seconds")
            _write(CONFIG / f"{kind}-last.json", report)
            return report
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


class BackupApi:
    def backup_profile(self, kind):
        return profile(kind)

    def backup_choose(self):
        import webview
        choices = self._win.create_file_dialog(webview.FileDialog.FOLDER)
        return choices[0] if choices else None

    def backup_save(self, kind, destination, time, enabled, frequency, weekday, monthday, keep, close_apps=False):
        try:
            return {"profile": save_profile(kind, destination, time, enabled, frequency, weekday, monthday, keep, close_apps)}
        except (OSError, ValueError, KeyError) as error:
            return {"error": str(error)}

    def backup_run(self, kind, destination, keep=0, close_apps=None):
        return run(kind, destination, keep, progress=lambda evt: self._emit({"t": "backup", "kind": kind, **evt}), close_apps=close_apps)
