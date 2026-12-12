"""
Safety Validator for Kleaner (Windows & macOS Cross-Platform)
Đảm bảo an toàn tuyệt đối cho hệ điều hành:
1. Cơ chế Strict Whitelist: Chỉ cho phép quét và xóa trong các thư mục rác / bản cập nhật cũ được phê duyệt trước.
2. Blacklist cứng:
   - Windows: System32, SysWOW64, WinSxS, Boot,Packages, WindowsApps và toàn bộ thư mục dữ liệu cá nhân.
   - macOS: /System, /Library, /Applications, /bin, /sbin, /usr và toàn bộ thư mục dữ liệu cá nhân (Desktop, Documents, Downloads, Pictures, Movies, Music).
3. Tối ưu hóa trước (Pre-normalized): Kiểm tra hàng chục ngàn file trong < 0.1 giây.
"""

import os
import sys
from typing import List

IS_MAC = sys.platform == "darwin"
IS_WIN = sys.platform == "win32"


class SecurityViolationError(Exception):
    """Ngoại lệ khi phát hiện hành vi truy cập hoặc xóa tệp nguy hiểm."""
    pass


RAW_FORBIDDEN_ROOTS: List[str] = []
USERPROFILE = os.path.expanduser("~")

if IS_WIN:
    windir = os.environ.get("WINDIR", r"C:\Windows")
    RAW_FORBIDDEN_ROOTS.extend([
        os.path.abspath(os.path.join(windir, "System32")),
        os.path.abspath(os.path.join(windir, "SysWOW64")),
        os.path.abspath(os.path.join(windir, "WinSxS")),
        os.path.abspath(os.path.join(windir, "Boot")),
        os.path.abspath(os.path.join(windir, "servicing")),
    ])
    local = os.environ.get("LOCALAPPDATA", "")
    if local:
        RAW_FORBIDDEN_ROOTS.extend([
            os.path.abspath(os.path.join(local, "Packages")),
            os.path.abspath(os.path.join(local, "Application Data")),
            os.path.abspath(os.path.join(local, "Microsoft", "WindowsApps")),
        ])
elif IS_MAC:
    RAW_FORBIDDEN_ROOTS.extend([
        "/System",
        "/Library",
        "/Applications",
        "/bin",
        "/sbin",
        "/usr",
        "/private/etc",
        "/private/var/db",
    ])

if USERPROFILE:
    for personal_dir in ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Movies", "OneDrive", "iCloud Drive"]:
        RAW_FORBIDDEN_ROOTS.append(os.path.abspath(os.path.join(USERPROFILE, personal_dir)))

FORBIDDEN_FILENAMES = {
    "pagefile.sys",
    "hiberfil.sys",
    "swapfile.sys",
    "bootmgr",
    "ntldr",
    "ntuser.dat",
    "ntuser.dat.log",
    "usrclass.dat",
    "desktop.ini",
}


def normalize_path(path: str) -> str:
    """Chuẩn hóa đường dẫn."""
    try:
        return os.path.normcase(os.path.abspath(path))
    except Exception:
        return str(path).lower()


NORM_FORBIDDEN_ROOTS: List[str] = [normalize_path(p) for p in RAW_FORBIDDEN_ROOTS]
NORM_ROOT_DIRS = {
    normalize_path(os.environ.get("WINDIR", r"C:\Windows")),
    normalize_path(USERPROFILE) if USERPROFILE else "",
    normalize_path(os.environ.get("ProgramFiles", r"C:\Program Files")),
    normalize_path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")),
    normalize_path("/"),
    normalize_path("/Users"),
    normalize_path("/Applications"),
    normalize_path("/System"),
    normalize_path("/Library"),
    normalize_path(os.path.join(USERPROFILE, "Library")) if USERPROFILE else "",
}


def is_safe_target(path: str, allowed_bases: List[str]) -> bool:
    """
    Kiểm tra tính an toàn của một tệp hoặc thư mục:
    1. Không được là ổ đĩa gốc hoặc thư mục gốc hệ thống / user profile / Applications.
    2. Không nằm trong danh sách FORBIDDEN_ROOTS.
    3. Không trùng với FORBIDDEN_FILENAMES.
    4. BẮT BUỘC phải nằm bên trong (hoặc trùng với) ít nhất một mục Whitelist được chỉ định.
    """
    if not path:
        return False

    norm_target = normalize_path(path)

    # 1. Kiểm tra ổ đĩa / thư mục gốc
    drive, rest = os.path.splitdrive(norm_target)
    if not rest.strip(r"\/") or norm_target in NORM_ROOT_DIRS:
        return False

    # 2. Kiểm tra tên tệp hệ thống
    basename = os.path.basename(norm_target).lower()
    if basename in FORBIDDEN_FILENAMES:
        return False

    # 3. Kiểm tra blacklist hệ thống
    for norm_forbidden in NORM_FORBIDDEN_ROOTS:
        if norm_target == norm_forbidden or norm_target.startswith(norm_forbidden + os.sep):
            return False

    # 4. Kiểm tra whitelist
    for base in allowed_bases:
        norm_base = normalize_path(base)
        if norm_base in NORM_ROOT_DIRS:
            continue
        if norm_target.startswith(norm_base + os.sep) or norm_target == norm_base:
            return True

    return False


def assert_safe_to_delete(path: str, allowed_bases: List[str]) -> None:
    """Ném ngoại lệ SecurityViolationError nếu đường dẫn không an toàn."""
    if not is_safe_target(path, allowed_bases):
        raise SecurityViolationError(f"CẢNH BÁO AN TOÀN: Thao tác bị chặn trên đường dẫn không an toàn: '{path}'")
