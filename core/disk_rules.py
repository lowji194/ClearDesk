"""Luật gợi ý dọn trên cây dung lượng: nhóm, xoá được không, kiểm tra an toàn trước khi xoá."""

import os
import re
import sys
import shutil
from dataclasses import dataclass
from typing import Callable, List, Optional, Tuple

from .common import on_rmtree_error
from .disk_scan import DiskTree, scan_disk, system_drive, top_level, forget


BUILD, CACHE, AI, VM, GAME, DL, MEDIA, SYS = (
    "Build code", "Cache lập trình", "AI & model", "Docker / máy ảo", "Game", "Tải về & bộ cài", "Video", "Hệ thống")
GROUP_ORDER = [BUILD, CACHE, AI, VM, DL, MEDIA, GAME, SYS]


@dataclass
class Rule:
    pattern: "re.Pattern"
    text: str
    group: str
    deletable: bool = False
    default: bool = False
    check: Optional[Callable[[str], bool]] = None
    pick: Optional[Callable[[str], bool]] = None  # tick sẵn theo từng đường dẫn, thay cho default


_DS_VER = re.compile(r"^(?:([A-Za-z]+\d+,\d+)\s+)?(\d+(?:\.\d+)*)")


def _ds_key(name: str):
    m = _DS_VER.match(name)
    return (m.group(1) or "", tuple(int(x) for x in m.group(2).split("."))) if m else ("", ())


def _old_device_support(path: str) -> bool:
    """Đã có bản iOS mới hơn cho cùng đời máy thì bản này không dùng nữa."""
    model, ver = _ds_key(os.path.basename(path))
    try:
        sibs = [_ds_key(e.name) for e in os.scandir(os.path.dirname(path)) if e.is_dir(follow_symlinks=False)]
    except OSError:
        return False
    return bool(ver) and any((m == model or not model) and v > ver for m, v in sibs)


def _near(*rel: str) -> Callable[[str], bool]:
    return lambda p: any(os.path.exists(os.path.join(p, r)) for r in rel)


def _in_repo(p: str) -> bool:
    d = os.path.dirname(p)
    for _ in range(12):
        if os.path.exists(os.path.join(d, ".git")):
            return True
        parent = os.path.dirname(d)
        if parent == d:
            break
        d = parent
    return False


def _repo_and(*rel: str) -> Callable[[str], bool]:
    near = _near(*rel)
    return lambda p: _in_repo(p) and near(p)


_RULES = [Rule(re.compile(p, re.I), *rest) for p, *rest in [
    (r"\\node_modules$", "Thư viện npm, npm install lại khi cần", BUILD, True, True, _repo_and("../package.json")),
    (r"\\target$", "Build Rust/Java, như cargo clean", BUILD, True, True,
     _repo_and("../Cargo.toml", "../pom.xml", "CACHEDIR.TAG")),
    (r"\\build$", "Build Flutter/Gradle, build lại được", BUILD, True, True,
     _repo_and("../pubspec.yaml", "../build.gradle", "../build.gradle.kts")),
    (r"\\(\.next|\.turbo|\.parcel-cache|\.dart_tool)$", "Cache build, tạo lại khi build", BUILD, True, True, _in_repo),
    (r"\\dist\d*$", "Bản đóng gói, build lại được", BUILD, True, False, _repo_and("../package.json")),
    (r"\\library\\developer\\xcode\\deriveddata$", "Build Xcode, tạo lại khi build", BUILD, True, True),
    (r"\\library\\developer\\xcode\\archives$", "Bản archive Xcode cũ", BUILD, True, False),
    (r"\\library\\developer\\xcode\\(ios|watchos|tvos|visionos) devicesupport\\[^\\]+$",
     "Symbol debug máy thật, Xcode chép lại khi cắm máy", CACHE, True, False, None, _old_device_support),
    (r"\\library\\developer\\coresimulator\\devices$", "Simulator iOS: dọn bằng xcrun simctl delete unavailable", VM),
    (r"\\library\\caches\\(homebrew|cocoapods|pip|yarn|go-build|jetbrains)$", "Cache, tự tải lại khi cần", CACHE, True, True),
    (r"docker\.raw$|\\library\\containers\\com\.docker\.docker$",
     "Ổ ảo Docker Desktop: dọn ở Dọn nhanh, mục Docker, ổ tự co lại", VM),
    (r"\\application support\\com\.docker\.install\\in_progress$", "Bản cập nhật Docker tải dở", DL, True, False),
    (r"\\(\.gradle|\.nuget\\packages|\.cargo\\registry|go\\pkg\\mod|\.m2\\repository|\.pub-cache|"
     r"uv\\cache|pip\\cache|yarn\\cache|pnpm\\store|npm-cache)$", "Cache thư viện, tự tải lại khi build", CACHE, True, True),
    (r"\\workspacestorage$", "Dữ liệu workspace cũ của VS Code/Cursor", CACHE, True, False),
    (r"\\\.rustup$", "Toolchain Rust: gỡ bản cũ bằng rustup toolchain uninstall", CACHE),
    (r"\\\.cache\\(huggingface|torch|whisper)$|\\ollama\\models$|\\\.lmstudio\\models$",
     "Model tải về, tải lại khi cần", AI, True, False),
    (r"\\\.?venv[\w\-\.]*$", "Môi trường Python, tạo lại bằng pip install", AI, True, False, _near("pyvenv.cfg")),
    (r"\.(pt|pth|safetensors|gguf|ckpt|onnx|engine|plan|trt)$", "File model AI", AI, True, False),
    (r"\\appdata\\local\\docker$|docker_data\.vhdx$|ext4\.vhdx$", "Docker/WSL: dùng nút Docker VHDX", VM),
    (r"\.(vhdx?|vmdk|vdi)$", "Ổ đĩa ảo, chỉ bỏ cùng máy ảo đó", VM),
    (r"\\system-images\\[^\\]+$", "Image Android emulator, tải lại qua SDK Manager", VM, True, False),
    (r"\\\.android\\avd\\[^\\]+\.avd$", "Máy ảo Android (AVD)", VM, True, False),
    (r"\\(steamapps\\common|epic games|riot games)\\[^\\]+$", "Game: gỡ trong Steam/launcher", GAME),
    (r"\\(appdata\\local\\temp|windows\\temp|\$recycle\.bin)$", "Dọn ở màn chính", SYS),
    (r"\\windows\\(winsxs|installer)$", "Hệ thống: dùng Disk Cleanup", SYS),
    (r"\\hiberfil\.sys$", "Ngủ đông: tắt bằng powercfg /h off", SYS),
    (r"\\(pagefile|swapfile)\.sys$", "Bộ nhớ ảo của Windows", SYS),
    (r"\\appdata\\local\\capcut$", "CapCut: xoá dự án cũ trong app", MEDIA),
    (r"\\downloads\\[^\\]+$", "Nằm trong Downloads", DL, True, False),
    (r"\.(iso|msi|exe|zip|rar|7z|dmg)$", "Bộ cài / file nén", DL, True, False),
    (r"\.(mp4|mov|mkv|avi)$", "Video lớn", MEDIA, True, False),
]]

_ENV = os.environ.get
_NO_DELETE = [os.path.normcase(os.path.abspath(p)) for p in [
    _ENV("WINDIR", ""), _ENV("ProgramFiles", ""), _ENV("ProgramFiles(x86)", ""), _ENV("ProgramW6432", ""),
    _ENV("ProgramData", ""), os.path.join(_ENV("LOCALAPPDATA", ""), "Programs"),
    os.path.join(_ENV("LOCALAPPDATA", ""), "Microsoft"), os.path.join(_ENV("LOCALAPPDATA", ""), "Packages"),
    "/System", "/Library", "/Applications", "/usr", "/bin", "/sbin",
] if p]
_HOME = os.path.expanduser("~")
_KEEP = [os.path.normcase(os.path.abspath(p)) for p in [_HOME, _ENV("APPDATA", ""), _ENV("LOCALAPPDATA", "")] + [
    os.path.join(_HOME, d) for d in ("Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Movies",
                                     "OneDrive", "AppData", "Library")] if p]


_CLOUD = [os.path.normcase(os.path.join(_HOME, "Library", d)) for d in ("CloudStorage", "Mobile Documents")] \
    if sys.platform == "darwin" else []
CLOUD_NOTE = "Đồng bộ iCloud/Dropbox: xoá là mất trên mây. Trống ổ: chuột phải → Remove Download trong Finder"


def in_cloud(path: str) -> bool:
    n = os.path.normcase(os.path.abspath(path))
    return any(n == c or n.startswith(c + os.sep) for c in _CLOUD)


def rule_for(path: str) -> Optional[Rule]:
    if in_cloud(path):
        return None
    p = path.replace("/", "\\")
    for r in _RULES:
        if r.pattern.search(p):
            return r if r.check is None or r.check(path) else None
    return None


def hint(path: str) -> str:
    if in_cloud(path):
        return CLOUD_NOTE
    r = rule_for(path)
    return r.text if r else ""


def can_delete(path: str, manual: bool = False) -> bool:
    """manual: user tự chọn trong Cây thư mục, bỏ qua luật nhưng vẫn chặn hệ thống."""
    if in_cloud(path):
        return False
    if not manual:
        r = rule_for(path)
        if not r or not r.deletable:
            return False
    n = os.path.normcase(os.path.abspath(path))
    sysd = n.startswith(os.path.normcase(system_drive()))
    if any(n == f or n.startswith(f + os.sep) for f in _NO_DELETE) or n.strip(os.sep).count(os.sep) < (2 if sysd or not manual else 1):
        return False
    if manual and any(k == n or k.startswith(n + os.sep) for k in _KEEP):
        return False
    if os.path.ismount(path) or os.path.islink(path) or getattr(os.path, "isjunction", lambda _: False)(path):
        return False
    return os.path.exists(path)


@dataclass
class Suggestion:
    path: str
    size: int
    rule: Rule
    is_file: bool
    deletable: bool
    default: bool = False
    note: str = ""


def suggestions(tree: DiskTree, limit: int = 300) -> List[Suggestion]:
    """Chỗ có luật khớp, lớn trước, bỏ mục con nằm trong mục đã lấy."""
    picked: List[str] = []
    cands = [(s, p, False) for p, s in tree.sizes.items() if p != tree.root] + \
            [(s, p, True) for s, p, _ in tree.big_files]
    out: List[Suggestion] = []
    for size, path, is_file in sorted(cands, reverse=True):
        if any(path.startswith(q + os.sep) for q in picked):
            continue
        r = rule_for(path)
        if not r:
            continue
        picked.append(path)
        pick = r.pick(path) if r.pick else r.default
        note = r.text + ((" · đã có bản mới hơn" if pick else " · bản mới nhất, nên giữ") if r.pick else "")
        out.append(Suggestion(path, size, r, is_file, can_delete(path), pick, note))
        if len(out) >= limit:
            break
    return out


def _rmtree(p: str, stop: Callable[[], bool]):
    with os.scandir(p) as it:
        kids = [e.path for e in it if e.is_dir(follow_symlinks=False) and not e.is_symlink()
                and not (hasattr(e, "is_junction") and e.is_junction())]
    for k in kids:
        if stop():
            return
        shutil.rmtree(k, onerror=on_rmtree_error)
    if not stop():
        shutil.rmtree(p, onerror=on_rmtree_error)


def delete_paths(paths: List[str], progress: Optional[Callable[[int, str], None]] = None,
                 manual: bool = False, stop: Callable[[], bool] = lambda: False) -> Tuple[List[str], List[str]]:
    """Xoá vĩnh viễn. Kiểm tra lại can_delete từng mục. Trả (đã xoá, còn sót)."""
    done, failed = [], []
    for i, p in enumerate(top_level(paths)):
        if stop():
            break
        if progress:
            progress(i, p)
        if not can_delete(p, manual):
            failed.append(p)
            continue
        try:
            if os.path.isdir(p) and not os.path.islink(p):
                _rmtree(p, stop)
            else:
                os.chmod(p, 0o666)
                os.remove(p)
        except OSError:
            pass
        (failed if os.path.exists(p) else done).append(p)
    return done, failed


def _selfcheck_delete():
    import tempfile
    tmp = tempfile.mkdtemp(prefix="kleaner-test-")
    repo, loose = os.path.join(tmp, "repo"), os.path.join(tmp, "loose")
    for d in [".git", "node_modules", "target", "src"]:
        os.makedirs(os.path.join(repo, d))
    os.makedirs(os.path.join(loose, "node_modules"))
    for f, n in [("package.json", 10), ("Cargo.toml", 10), ("node_modules/a.js", 3000), ("target/CACHEDIR.TAG", 10),
                 ("target/big.bin", 5000), ("src/main.rs", 500), ("../loose/node_modules/b.js", 100)]:
        with open(os.path.join(repo, f), "wb") as fh:
            fh.write(b"x" * n)
    nm, tg = os.path.join(repo, "node_modules"), os.path.join(repo, "target")
    assert can_delete(nm) and can_delete(tg)
    assert not can_delete(os.path.join(loose, "node_modules")), "ngoài repo git không được xoá"
    assert not can_delete(os.path.join(repo, "src")) and not can_delete(repo)
    tree = scan_disk(tmp, keep_min=0)
    before, gone = tree.sizes[tmp], tree.sizes[nm] + tree.sizes[tg]
    sugg = {sg.path for sg in suggestions(tree) if sg.deletable}
    assert sugg == {nm, tg}, sugg
    done, failed = delete_paths([nm, tg, os.path.join(tg, "big.bin")])
    assert set(done) == {nm, tg} and not failed and os.path.exists(os.path.join(repo, "src", "main.rs"))
    for p in done:
        forget(tree, p)
    assert tree.sizes[tmp] == before - gone and gone >= 8010 and nm not in tree.sizes
    lnm = os.path.join(loose, "node_modules")
    big = os.path.join(tmp, "big")
    for d in ("a", "b"):
        os.makedirs(os.path.join(big, d))
    assert delete_paths([big], manual=True, stop=lambda: True) == ([], []) and os.path.isdir(big), "huỷ phải dừng"
    assert delete_paths([big], manual=True)[0] == [big] and not os.path.exists(big)
    assert delete_paths([lnm])[0] == [] and delete_paths([lnm], manual=True)[0] == [lnm], "xoá tay phải được"
    shutil.rmtree(tmp)
    print("selfcheck xoá: ok")


if __name__ == "__main__":
    import time
    from .disk_scan import GB
    sys.stdout.reconfigure(encoding="utf-8")
    t = time.time()
    tree = scan_disk(os.path.join(os.path.expanduser("~"), "AppData"))
    assert tree.sizes and tree.scanned > 0
    print(f"AppData {tree.scanned / GB:.1f} GB trong {time.time() - t:.1f}s")
    for sg in suggestions(tree)[:10]:
        print(f"  {sg.size / GB:6.2f} GB  {'x' if sg.deletable else ' '} {sg.path}  -> {sg.rule.text}")
    _selfcheck_delete()
