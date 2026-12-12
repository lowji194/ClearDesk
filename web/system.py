"""Ứng dụng, Tình trạng ổ cứng, Docker, cập nhật."""

import os
import sys
import webbrowser
from threading import Event, Lock
from dataclasses import asdict

from core import apps, health, scoped_cleanup, shortcuts, startup, update
from core.icons import icon_url
from core.common import is_admin, open_path, IS_WIN

DOCKER_VHDX = os.path.expandvars(r"%LOCALAPPDATA%\Docker\wsl\disk\docker_data.vhdx")


class SystemApi:
    def _init_cleanup(self):
        self._cleanup_lock = Lock()
        self._cleanup_stop = Event()
        self._cleanup_rows = {}

    def cleanup_scopes(self, kind):
        return shortcuts.scopes() if kind == "shortcut" else scoped_cleanup.scopes(kind)

    def cleanup_scan(self, kind, ids):
        self._check_cleanup(kind)
        if not self._cleanup_lock.acquire(blocking=False):
            raise ValueError("Đã có một thao tác dọn dẹp đang chạy.")
        try:
            self._cleanup_stop.clear()
            self._cleanup_rows[kind] = {}
            ignored = {shortcuts._key(path) for path in shortcuts.read_ignored(kind)}
            progress = lambda data: self._emit({"t": "cleanup", "kind": kind, **data})
            if kind == "shortcut":
                found, stats = shortcuts.scan(shortcuts.selected_roots(ids), ignored, self._cleanup_stop.is_set, progress)
                rows = {path: (target, True, signature) for path, (target, signature) in found.items()}
            else:
                rows, stats = scoped_cleanup.scan(kind, ids, ignored, self._cleanup_stop.is_set, progress)
            self._cleanup_rows[kind] = rows
            return dict(stats, rows=[{"path": path, "target": row[0], "removable": row[1]}
                                     for path, row in sorted(rows.items())])
        finally:
            self._cleanup_lock.release()

    def cleanup_cancel(self):
        self._cleanup_stop.set()

    def _check_cleanup(self, kind):
        if kind not in ("shortcut", "empty", "registry"):
            raise ValueError("Công cụ không hợp lệ.")

    def cleanup_ignored(self, kind):
        self._check_cleanup(kind)
        return shortcuts.read_ignored(kind)

    def cleanup_action(self, kind, action, paths):
        self._check_cleanup(kind)
        if (not isinstance(paths, list) or not paths
                or any(not isinstance(path, str) for path in paths)):
            raise ValueError("Chọn ít nhất một mục.")
        with self._cleanup_lock:
            if action == "restore":
                shortcuts.save_ignored([path for path in shortcuts.read_ignored(kind) if path not in paths], kind)
                return {"done": paths, "failed": []}
            rows = self._cleanup_rows.get(kind, {})
            selected = {path: rows[path] for path in paths if path in rows}
            if len(selected) != len(set(paths)):
                raise ValueError("Kết quả quét đã thay đổi. Hãy quét lại.")
            if action == "ignore":
                shortcuts.save_ignored(shortcuts.read_ignored(kind) + list(selected), kind)
                result = {"done": list(selected), "failed": []}
            elif action == "clean":
                if kind == "shortcut":
                    result = shortcuts.recycle({path: (row[0], row[2]) for path, row in selected.items()})
                else:
                    result = scoped_cleanup.clean(kind, selected)
            else:
                raise ValueError("Thao tác dọn dẹp không hợp lệ.")
            for path in result["done"]:
                rows.pop(path, None)
            return result

    def open_support(self):
        if not webbrowser.open("https://theloi.io.vn/pay/"):
            raise OSError("Không mở được trang ủng hộ.")

    def window_action(self, action):
        if not self._win:
            return {"maximized": False}
        if action == "minimize":
            self._win.minimize()
            return {"maximized": False}
        if action == "close":
            self._win.destroy()
            return {"maximized": False}
        if action == "maximize":
            native = getattr(self._win, "native", None)
            if IS_WIN and native is not None:
                try:
                    import clr
                    clr.AddReference("System.Windows.Forms")
                    clr.AddReference("System.Drawing")
                    import System.Windows.Forms as WF
                    import System.Drawing as Drawing
                    is_max = native.WindowState == WF.FormWindowState.Maximized
                    if is_max:
                        self._win.restore()
                        native.MaximumSize = Drawing.Size(0, 0)
                        return {"maximized": False}
                    area = WF.Screen.FromControl(native).WorkingArea
                    native.MaximumSize = Drawing.Size(area.Width, area.Height)
                    self._win.maximize()
                    return {"maximized": True}
                except Exception:
                    pass
            self._win.maximize()
            return {"maximized": True}
        raise ValueError("Thao tác cửa sổ không hợp lệ.")

    def startup_list(self):
        self._startup = startup.items()
        return [startup.public(item, i) for i, item in enumerate(self._startup)]

    def startup_change(self, i, action):
        try:
            if type(i) is not int or i < 0:
                raise ValueError("Mục khởi động không hợp lệ.")
            startup.update(self._startup[i], action)
            return {"ok": True}
        except PermissionError:
            return {"ok": False, "error": "Windows yêu cầu quyền quản trị cho mục này."}
        except (OSError, ValueError, IndexError) as error:
            return {"ok": False, "error": str(error)}

    def apps_list(self):
        self._apps = apps.unused_apps(apps.installed_apps())[:80]
        return [{"i": i, "name": a.name, "size": a.size, "last": a.last_used} for i, a in enumerate(self._apps)]

    def app_icons(self):
        return [icon_url(a.icon or a.location, a.location) for a in self._apps]

    def apps_uninstall(self, i):
        a = self._apps[i]
        try:
            return {"ok": True, "msg": apps.uninstall(a), "reload": sys.platform == "darwin"}
        except Exception as e:
            return {"ok": False, "msg": f"Không gỡ được {a.name}: {e}"}

    def health(self):
        admin = is_admin()
        m = self._elev.call({"cmd": "health"}) if not admin and self._elev.ready else {}
        disks = [health.Disk(**d) for d in m["disks"]] if m.get("t") == "done" else health.disks()
        out = []
        for d in disks:
            level, issues = d.verdict()
            out.append({**asdict(d), "pct": d.health_pct, "smart": d.has_smart, "level": level, "issues": issues})
        return {"disks": out, "vols": [{"root": r, "total": t, "free": f} for r, t, f in health.volumes()],
                "os": sys.platform, "admin": admin or m.get("t") == "done"}

    def license_info(self):
        return {
            "version": update.VERSION,
            "license": self._read_notice("LICENSE.txt", "LICENSE"),
            "notices": self._read_notice("THIRD_PARTY_NOTICES.txt"),
        }

    def _read_notice(self, bundled_name: str, root_name: str = "") -> str:
        base = getattr(sys, "_MEIPASS", None)
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        candidates = []
        if base:
            candidates.append(os.path.join(base, "notices", bundled_name))
        candidates.append(os.path.join(root, "notices", bundled_name))
        if root_name:
            candidates.append(os.path.join(root, root_name))
        for path in candidates:
            try:
                with open(path, encoding="utf-8-sig", errors="replace") as f:
                    text = f.read().strip()
                    if text:
                        return text
            except OSError:
                pass
        return ""

    def docker(self):
        return IS_WIN and os.path.exists(DOCKER_VHDX)

    def docker_compact(self):
        base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        os.startfile(os.path.join(base, "compact_docker.bat"))

    def update_check(self):
        return None

    def _update_install(self):
        try:
            path = update.download(self._upd, lambda r: self._emit({"t": "update", "ratio": r}, 0.2))
        except OSError as e:
            return str(e)
        self._elev.close()
        update.install_on_exit(path)
        self._win.destroy()
