"""Dọn chuyên sâu và Cây thư mục: một lần quét dùng chung."""

import os
import sys
import time
import shutil
from collections import Counter

from core import disk_rules as dr, disk_scan as ds, mft
from core.common import is_admin, open_path
from .elevated import tree_from

MAX_ROWS = 80
GROUP_ROWS = 30
HOME = os.path.expanduser("~")


def _short(p: str) -> str:
    return "~" + p[len(HOME):] if p.lower().startswith(HOME.lower()) else p


def _file_date(timestamp):
    try:
        return "sửa " + time.strftime("%d/%m/%Y", time.localtime(timestamp))
    except (OSError, OverflowError, ValueError):
        return "Không rõ ngày sửa"


class DiskApi:
    def drives(self):
        out = []
        for d in ds.drives():
            try:
                u = shutil.disk_usage(d)
            except OSError:
                continue
            out.append({"root": d, "free": u.free, "total": u.total, "sys": d == ds.system_drive()})
        return out

    def fast_info(self):
        return {"win": sys.platform == "win32", "admin": is_admin() or self._elev.ready}

    def elevate(self):
        return is_admin() or self._elev.start()

    def open_path(self, path, select=False):
        open_path(path, select)

    def disk_scan(self, root, fast):
        self._stop_disk = False
        t0 = time.time()
        helper = fast and not is_admin() and self._elev.ready
        fast = fast and (helper or mft.supported(root))
        unit = "bản ghi MFT" if fast else "tệp"

        def progress(path, n):
            self._emit({"t": "disk", "text": f"Đang quét {n:,} {unit} · {int(time.time() - t0)}s · {_short(path)}"}, 0.15)

        stop = lambda: self._stop_disk
        tree = None
        try:
            if helper:
                m = self._elev.call({"cmd": "scan", "root": root}, progress)
                if m.get("t") == "stopped":
                    return None
                tree = tree_from(m["tree"]) if m.get("t") == "done" else None
            elif fast:
                tree = mft.scan_mft(root, progress, stop)
            tree = tree or ds.scan_disk(root, progress, stop)
        except InterruptedError:
            return None
        except OSError:
            if not fast:
                raise
            try:
                tree = ds.scan_disk(root, progress, stop)
            except InterruptedError:
                return None
        self._tree, self._sugg = tree, dr.suggestions(tree)
        return {"root": tree.root, "scanned": tree.scanned, "used": tree.used, "secs": time.time() - t0,
                "stopped": self._stop_disk, "sel": {s.path: s.size for s in self._sugg if s.deletable and s.default}}

    def disk_cancel(self):
        self._stop_disk = True
        if self._elev.ready:
            self._elev.cancel()

    def disk_sugg(self):
        groups = {}
        for s in self._sugg:
            groups.setdefault(s.rule.group, []).append(s)
        return [{"group": g, "total": sum(s.size for s in groups[g]), "can": sum(s.size for s in groups[g] if s.deletable),
                 "rows": [{"path": s.path, "name": _short(s.path), "size": s.size, "note": s.note,
                           "deletable": s.deletable, "file": s.is_file} for s in groups[g][:GROUP_ROWS]]}
                for g in dr.GROUP_ORDER if g in groups]

    def disk_dir(self, path):
        t = self._tree
        if path not in t.sizes:
            path = t.root
        rows = [{"path": k, "name": os.path.basename(k.rstrip("\\/")) or k, "size": t.sizes[k], "kids": k in t.kids,
                 "note": dr.hint(k), "deletable": dr.can_delete(k, manual=True)} for k in t.kids.get(path, [])[:MAX_ROWS]]
        own = t.files_here.get(path, 0)
        if own >= 1024 ** 2:
            rows.append({"path": "", "name": "Tệp nằm trực tiếp trong thư mục này", "size": own})
        if path == t.root and os.path.ismount(t.root) and t.used - t.scanned > 1024 ** 3:
            rows.append({"path": "", "name": "Không đọc được (System Volume Information, quyền admin...)",
                         "size": t.used - t.scanned})
        parent = "" if path == t.root else os.path.dirname(path.rstrip("\\/"))
        return {"path": path, "name": _short(path), "total": t.sizes.get(path, 0),
                "parent": parent if not parent or parent in t.sizes else t.root, "rows": rows}

    def disk_big(self):
        files = self._tree.big_files[:MAX_ROWS]
        dup = Counter(s for s, _, _ in files)
        return [{"path": p, "name": _short(p), "size": s, "file": True, "deletable": dr.can_delete(p, manual=True),
                 "note": ("Có thể trùng (cùng dung lượng) · " if dup[s] > 1 else "")
                 + (dr.hint(p) or _file_date(m))} for s, p, m in files]

    def disk_delete(self, paths, manual):
        self._stop_disk = False
        top = ds.top_level(paths)
        done, failed = dr.delete_paths(
            top, lambda i, p: self._emit({"t": "disk", "text": f"Đang xoá {i + 1}/{len(top)}: {_short(p)}"}, 0.1), manual,
            lambda: self._stop_disk)
        for p in done:
            ds.forget(self._tree, p)
        self._sugg = dr.suggestions(self._tree)
        return {"done": done, "failed": failed, "stopped": self._stop_disk}
