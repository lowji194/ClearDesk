"""Verified, local Windows backups for the two supported AI applications."""

import ast
import csv
from datetime import datetime, timedelta, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
from contextlib import closing
import sqlite3
import stat
import tempfile
import time
import zipfile

VN = timezone(timedelta(hours=7))
DEFAULTS = {"codex": ("Codex", r"E:\Onedrive\Codex"),
            "agy": ("Antigravity", r"E:\DriveSync\AGY")}
EXCLUDED = re.compile(
    r"(^|[._-])(auth|cookies?|credential[s]?|secrets?|cache|crashes|daemon|presence|tasks|steps|chunks|"
    r"logs?|tmp|temp|lock|pid|backup[s]?|bak|sessions?|history|sqlite|state)([._-]|$)", re.I)
EXCLUDED_DIRS = {
    "node_modules", ".git", ".venv", "venv", "__pycache__", ".pytest_cache",
    ".mypy_cache", ".next", ".nuxt", ".marketplace-plugin-source-staging",
    ".cache", "cache", "tmp", ".tmp", "dist", "build", "coverage", ".turbo",
    "browser_sandbox", "code cache", "gpucache", "dawngraphitecache",
    "dawnwebgpucache", "service worker", "session storage", "indexeddb",
    "local storage", "cachestorage", "blob_storage", "shared dictionary",
}
AGY_JUNK_DIRS = {"cache", "crashes", "daemon", "presence"}
AGY_BRAIN_JUNK_DIRS = AGY_JUNK_DIRS | {"tasks", "steps", "chunks", "logs", "chrome-qa-profile"}
AGY_JUNK_EXTS = {".lock", ".log", ".tmp", ".pid", ".bak"}


def win_path(path):
    """Add Windows extended-length prefix to bypass 260-char MAX_PATH."""
    if os.name != "nt":
        return path
    s = os.path.abspath(os.fspath(path))
    if s.startswith("\\\\?\\"):
        return Path(s)
    if s.startswith("\\\\"):
        return Path("\\\\?\\UNC\\" + s[2:])
    return Path("\\\\?\\" + s)
SAFE_TEXT = {
    ".md", ".mdx", ".mdc", ".txt", ".toml", ".json", ".jsonc", ".yaml", ".yml",
    ".py", ".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".tsx", ".jsx",
    ".swift", ".vue", ".php", ".sql", ".go", ".mod", ".sum", ".ps1", ".sh",
    ".cmd", ".bat", ".csv", ".pbtxt", ".xml", ".svg", ".html", ".css", ".scss",
    ".ini", ".cfg", ".conf", ".webmanifest", ".service", ".ass", ".srt", ".vtt",
    ".map", ".gitignore", ".gitattributes", ".example", ".marker", ".pl",
    ".hashes", ".license",
}
SAFE_NAMES = {"known_hosts", "LICENSE", "NOTICE", "VERSION", "README", "CHANGELOG", "Makefile", "Dockerfile"}
SAFE_ASSETS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".otf"}
SENSITIVE = re.compile(
    r'''(?ix)(?:api[_-]?key|token|pass(?:word|phrase|wd)|secret|cookie|authorization|private[_-]?key)'''
)
SIGNATURE = re.compile(
    r'''(?ix)-----BEGIN\s+[^\r\n]*PRIVATE\s+KEY-----|\bBearer\s+[A-Za-z0-9._~-]{8,}|'''
    r'''\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{12,}|AIza[A-Za-z0-9_-]{30,}|'''
    r'''ya29\.[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)|'''
    r'''[a-z][a-z0-9+.-]*://[^\s/"']+:[^\s/"']+@'''
)
REFERENCE = re.compile(r"^(?:\$\{[A-Za-z_][A-Za-z0-9_]*\}|\$[A-Za-z_][A-Za-z0-9_]*|%[A-Za-z_][A-Za-z0-9_]*%)$")
ENV_GROUPS = {"env", "environment", "environmentvariables", "headers", "httpheaders",
              "auth", "authentication", "credentials", "secrets"}
ASSIGNMENT = re.compile(r'''(?im)^[ \t]*["']?([\w.-]+)["']?\s*(?:=|:)\s*(.*)$''')
CODE_SUFFIXES = {".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".mts", ".cts"}


def normalize(key):
    return re.sub(r"[^a-z0-9]", "", key.lower())


def scrub(text, suffix):
    if suffix == ".json":
        def visit(value):
            if isinstance(value, list):
                return [visit(item) for item in value]
            if not isinstance(value, dict):
                return value
            clean = {}
            for key, item in value.items():
                if normalize(key) in ENV_GROUPS:
                    continue
                if SENSITIVE.search(key):
                    if isinstance(item, str) and REFERENCE.fullmatch(item):
                        clean[key] = item
                    elif key.lower().endswith(("_env_var", "_env_key")) and isinstance(item, str) and re.fullmatch(r"[A-Z_][A-Z0-9_]*", item):
                        clean[key] = item
                    continue
                clean[key] = visit(item)
            return clean

        data = json.loads(text)
        filtered = visit(data)
        if filtered != data:
            text = json.dumps(filtered, ensure_ascii=False, indent=2) + "\n"
    elif suffix == ".toml":
        import tomllib
        tomllib.loads(text)
        lines = []
        environment = False
        for line in text.splitlines(keepends=True):
            section = re.match(r"^\s*\[+([^]]+)", line)
            if section:
                environment = any(normalize(part) in ENV_GROUPS for part in section[1].split("."))
            match = ASSIGNMENT.match(line)
            if environment:
                continue
            if match and (SENSITIVE.search(match[1]) or normalize(match[1]) in ENV_GROUPS):
                value = match[2].strip().strip("\"'")
                if not REFERENCE.fullmatch(value) and not (
                    match[1].lower().endswith(("_env_var", "_env_key")) and re.fullmatch(r"[A-Z_][A-Z0-9_]*", value)
                ):
                    continue
            lines.append(line)
        text = "".join(lines)
        remaining = tomllib.loads(text)
        pending = [remaining]
        while pending:
            node = pending.pop()
            if isinstance(node, list):
                pending.extend(node)
            elif isinstance(node, dict):
                for key, value in node.items():
                    if normalize(key) in ENV_GROUPS:
                        raise ValueError("nested environment or credential group")
                    if SENSITIVE.search(key) and not (
                        isinstance(value, str) and (REFERENCE.fullmatch(value) or (
                            key.lower().endswith(("_env_var", "_env_key"))
                            and re.fullmatch(r"[A-Z_][A-Z0-9_]*", value)
                        ))
                    ):
                        raise ValueError("nested credential-like value")
                    pending.append(value)
    elif suffix == ".py":
        tree = ast.parse(text)
        for node in ast.walk(tree):
            if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
                for target in node.targets:
                    if isinstance(target, ast.Name) and SENSITIVE.search(target.id) and not REFERENCE.fullmatch(node.value.value):
                        raise ValueError("potential literal credential in Python")
            if isinstance(node, ast.Dict):
                for key, value in zip(node.keys, node.values):
                    if isinstance(key, ast.Constant) and isinstance(key.value, str) and SENSITIVE.search(key.value):
                        if isinstance(value, ast.Constant) and isinstance(value.value, str) and not REFERENCE.fullmatch(value.value):
                            raise ValueError("potential literal credential in Python")
    else:
        for match in ASSIGNMENT.finditer(text):
            key, value = match.groups()
            value = value.strip()
            if key.lower().endswith(("_env_var", "_env_key")) and re.fullmatch(r"""["']?[A-Z_][A-Z0-9_]*["']?[,;]?""", value):
                continue
            if key.lower() in {"tokens", "secrets"} and value in {"{", "["}:
                continue
            if key == "max_output_tokens" and (value.rstrip(",").isdigit() or (
                    suffix in CODE_SUFFIXES and value == "maxOutputTokens,")):
                continue
            if suffix in CODE_SUFFIXES:
                if key in {"tokens", "input_tokens"} and re.match(r"^(?:\{|\d|[\w.]+(?:[ (,?]|$))", value):
                    continue
                if key in {"token", "msg.token"} and value.rstrip(",;") in {"TOKEN", "pipeToken"}:
                    continue
                if re.fullmatch(r"(?:array\(string2\(\)\)|array\(SafeUrlSchema\)|string2\(\)|number2\(\)|boolean2\(\)|SafeUrlSchema|ProgressTokenSchema(?:\$1)?)(?:\.(?:optional\(\)|int\(\)|catch\(void 0\)))*,?", value):
                    continue
                if (key.lower() == "progresstoken" and value == "messageId") or (
                        key == "ProgressTokenSchema" and value == "() => ProgressTokenSchema,"):
                    continue
                if key == "env.SITES_GIT_AUTHORIZATION" and re.fullmatch(
                        r"`Authorization: Bearer \$\{\w+\.\w+\}`;", value):
                    continue
                if key == "issued_token_type" and re.fullmatch(r'''literal\(["']urn:ietf:params:oauth:token-type:[\w-]+["']\),?''', value):
                    continue
                if key == "password" and value == "true,":
                    continue
                if key == "document.cookie" and re.fullmatch(r"`\$\{[A-Z_]+\}=\$\{\w+\};[^\r\n]*`;?", value):
                    continue
            if suffix in {".yaml", ".yml"} and key == "id-token" and value in {"read", "write", "none"}:
                continue
            if key.endswith("_API_KEY") and value in {"sk-ant-...", "sk-...", ""}:
                continue
            if SENSITIVE.search(key) and not REFERENCE.fullmatch(value.strip("\"' ")):
                raise ValueError("potential secret in unstructured content")
    if any(not re.fullmatch(r"https?://<username>:<password>@", match[0], re.I)
           for match in SIGNATURE.finditer(text)):
        raise ValueError("potential embedded secret")
    return text


def plain(path):
    info = win_path(path).lstat()
    return not path.is_symlink() and not (
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def safe_tree(path):
    try:
        return all(plain(item) for item in (path, *path.parents))
    except OSError:
        return False


def files(root, *, automation_configs=False, kind="codex", relative=""):
    if not safe_tree(root):
        return
    wroot = win_path(root)
    if wroot.is_file():
        yield root
        return
    if automation_configs:
        for config in sorted(wroot.glob("*/automation.toml")):
            if safe_tree(config) and config.is_file():
                yield root / config.parent.name / config.name
        return
    agy_junk_dirs = AGY_BRAIN_JUNK_DIRS if relative in ("antigravity/brain", "antigravity/conversations") else AGY_JUNK_DIRS
    for parent, dirs, names in os.walk(wroot, onerror=lambda error: (_ for _ in ()).throw(error)):
        folder = Path(parent)
        dirs[:] = [
            name for name in dirs
            if name.lower() not in EXCLUDED_DIRS
            and not name.lower().startswith(".marketplace-plugin-source")
            and (name.lower() not in agy_junk_dirs if kind == "agy" else not EXCLUDED.search(name))
            and safe_tree(folder / name)
        ]
        for name in names:
            path = folder / name
            lower = name.lower()
            if lower in {".ds_store", "thumbs.db", "desktop.ini", ".env", "id_rsa", "id_ed25519", "id_ecdsa", "id_dsa"}:
                continue
            if lower.startswith(".env.") and not lower.endswith((".example", ".sample", ".template")):
                continue
            if kind == "agy":
                if path.suffix.lower() in AGY_JUNK_EXTS:
                    continue
                if relative == "antigravity/conversations" and lower.endswith((".db-shm", ".db-wal")):
                    continue
            elif EXCLUDED.search(name):
                continue
            if safe_tree(path) and path.is_file():
                raw = os.fspath(path)
                if os.name == "nt" and raw.startswith("\\\\?\\") and not raw.startswith("\\\\?\\UNC\\"):
                    yield Path(raw[4:])
                else:
                    yield path


def digest(path):
    with win_path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def stamp():
    return datetime.now(VN).strftime("%Y-%m-%d_%H-%M-%S")


def source_plan(kind, home, local):
    def entries(root, base, requirements, options):
        return [(root / item, base + "/" + item, True) for item in requirements] + [
            (root / item, base + "/" + item, False) for item in options]

    if kind == "codex":
        desktop = home / ".codex"
        cli = home / ".codex-9router"
        plan = entries(desktop, "codex-desktop", ["config.toml", "AGENTS.md", "skills"], [
            "version.json", "hooks.json", "agents", "plugins", "packages", "memories",
            "memories_v2", "pets", "automations", ".codex-global-state.json",
            "mcp.json", ".mcp.json", "marketplaces", "rules", "agent-model-overrides"])
        plan += entries(home / ".agents", "agent-skills", [], ["skills", "agents", "plugins"])
        plan += entries(local / "SSHManagerMCP", "ssh-manager", [], ["profiles.json", "known_hosts"])
        cache = desktop / "plugins" / "cache"
        ssh_package = False
        # The cache contains the installed plugin distributions. Only collect
        # version roots with a plugin manifest, never the cache as a whole.
        for package in sorted(cache.glob("*/*/*")) if safe_tree(cache) else ():
            if safe_tree(package / ".codex-plugin" / "plugin.json"):
                target = "codex-desktop/plugins/cache/" + package.relative_to(cache).as_posix()
                plan.append((package, target, True))
                ssh_package |= package.parent.name == "ssh-manager"
        if not ssh_package and not safe_tree(home / ".agents/plugins/ssh-manager/.codex-plugin/plugin.json"):
            plan.append((cache / "personal/ssh-manager", "ssh-manager/required-plugin-package", True))
        plan += entries(cli, "codex-cli-9router",
                        ["codex9.py", "config.toml", "assessment.json", "catalogs", "resolved-agents"],
                        ["AGENTS.md", "model-catalog.json"])
        for prefix in ("launch", "normal", "strict"):
            found = sorted(cli.glob(prefix + "*.config.toml")) if safe_tree(cli) else []
            plan.extend((path, "codex-cli-9router/" + path.name, False) for path in found)
            if not found:
                plan.append((cli / (prefix + "*.config.toml"), "codex-cli-9router/" + prefix + "*.config.toml", False))
        return plan

    gemini = home / ".gemini"
    return [
        (gemini / "GEMINI.md", "GEMINI.md", False),
        (gemini / "agents", "agents", False),
    ] + [
        (gemini / "config" / item, item, False)
        for item in ("skills", "rules", "sidecars", "plugins")
    ] + entries(
        gemini / "config", "config",
        ["config.json"],
        ["mcp_config.json", "import_manifest.json", "projects"],
    ) + entries(
        gemini / "antigravity", "antigravity",
        ["brain", "antigravity_state.pbtxt"],
        [
            "conversation_summaries.db", "conversations", "agyhub_summaries_proto.pb",
            "annotations", "mcp", "plugin_data", "plugin_bin", "plugin_cli_shims",
        ],
    )


def snapshot_database(source, target, *, inspect_contents=True, vacuum=True):
    deadline = time.monotonic() + 60

    def progress(_status, _remaining, _total):
        if time.monotonic() > deadline:
            raise ValueError("database snapshot timed out")

    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=3)) as origin:
        with closing(sqlite3.connect(target)) as snapshot:
            origin.backup(snapshot, pages=64, progress=progress, sleep=0.1)
            snapshot.execute("PRAGMA journal_mode=DELETE")
            if vacuum:
                snapshot.execute("VACUUM")
            if snapshot.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise ValueError("inconsistent SQLite snapshot")
            if not inspect_contents:
                return
            tables = snapshot.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            for (table,) in tables:
                escaped = table.replace('"', '""')
                cursor = snapshot.execute(f'SELECT * FROM "{escaped}"')
                if any(SENSITIVE.search(column[0]) for column in cursor.description):
                    raise ValueError("credential-like SQLite column")
                for row in cursor:
                    if any(isinstance(value, bytes) and value or isinstance(value, str) and (
                        SIGNATURE.search(value) or any(SENSITIVE.search(m[1]) for m in ASSIGNMENT.finditer(value))
                        or re.search(r'"(?:api[_-]?key|token|password|secret|authorization|cookie)"\s*:', value, re.I)
                    ) for value in row):
                        raise ValueError("opaque SQLite data or potential secret")


def check_office_template(template, *, embedded=False):
    if "[Content_Types].xml" not in template.namelist() or sum(
        member.file_size for member in template.infolist()
    ) > 64 * 1024 * 1024:
        raise ValueError("invalid or oversized Office template")
    for member in template.infolist():
        name = member.filename.lower()
        if "vbaproject" in name or "/activex/" in name:
            raise ValueError("active Office content")
        if "/embeddings/" in name:
            if embedded or not name.endswith(".xlsx") or member.file_size > 1024 * 1024:
                raise ValueError("unsupported embedded Office content")
            with zipfile.ZipFile(io.BytesIO(template.read(member))) as workbook:
                check_office_template(workbook, embedded=True)
        if name.endswith((".xml", ".rels")) and SIGNATURE.search(
            template.read(member).decode("utf-8-sig")
        ):
            raise ValueError("potential secret in Office template")


def stage_file(source, target, relative, *, kind="codex"):
    wsource = win_path(source)
    wtarget = win_path(target)
    wtarget.parent.mkdir(parents=True, exist_ok=True)
    try:
        suffix = source.suffix.lower()
        if relative == "antigravity/conversation_summaries.db" or (
            kind == "agy" and relative.startswith("antigravity/conversations/") and suffix == ".db"
        ):
            snapshot_database(
                source,
                target,
                inspect_contents=False,
                vacuum=(relative == "antigravity/conversation_summaries.db"),
            )
            return "snapshot-sqlite"
        if (
            (relative.startswith("codex-desktop/plugins/cache/openai-curated-remote/openai-templates/")
             or (kind == "agy" and relative.startswith("skills/artifact-template-")))
            and "/assets/reference." in relative
            and suffix in {".docx", ".xlsx", ".pptx"}
        ):
            with zipfile.ZipFile(wsource) as template:
                check_office_template(template)
            shutil.copyfile(wsource, wtarget)
            return "included"
        if kind == "agy":
            if suffix == ".json":
                if wsource.stat().st_size > 64 * 1024 * 1024:
                    raise ValueError("text exceeds inspection limit")
                raw = wsource.read_bytes()
                try:
                    original = raw.decode("utf-8-sig")
                    cleaned = scrub(original, ".json")
                except (UnicodeDecodeError, ValueError):
                    if relative.startswith(("skills/", "plugins/", "antigravity/brain/")):
                        wtarget.write_bytes(raw)
                        return "included"
                    raise
                if cleaned == original:
                    wtarget.write_bytes(raw)
                    return "included"
                wtarget.write_text(cleaned, encoding="utf-8")
                return "sanitized"
            if wsource.stat().st_size > 256 * 1024 * 1024:
                raise ValueError("file exceeds size limit")
            shutil.copyfile(wsource, wtarget)
            return "included"
        if (relative.startswith("codex-desktop/plugins/cache/openai-bundled/browser/")
                and relative.endswith("/scripts/browser-accessibility.wasm.br")
                and digest(wsource) == "7c259605202ba9a460d76823044039c863c70ae4d6241fa79f5c7f3d01a38027"):
            # shortcut: pinned browser asset; review new bytes when the bundled browser updates.
            shutil.copyfile(wsource, wtarget)
            return "included"
        runtime = relative.startswith(("codex-desktop/packages/", "codex-desktop/plugins/.plugin-appserver/"))
        bundled = relative.startswith("codex-desktop/plugins/cache/openai-bundled/")
        if (runtime or bundled) and suffix in {".exe", ".wasm"}:
            magic = b"MZ" if suffix == ".exe" else b"\x00asm"
            with wsource.open("rb") as stream:
                if stream.read(len(magic)) != magic:
                    raise ValueError("invalid binary signature")
            shutil.copyfile(wsource, wtarget)
            return "included"
        if relative == "codex-desktop/.codex-global-state.json":
            original = json.loads(wsource.read_text(encoding="utf-8-sig"))
            preferences = {"electron-saved-window-bounds", "electron-main-window-bounds",
                           "theme", "locale", "fontSize", "sidebarPreferences"}
            cleaned = {key: value for key, value in original.items() if key in preferences}
            if not cleaned:
                raise ValueError("no recognized safe UI preferences")
            wtarget.write_text(scrub(json.dumps(cleaned, ensure_ascii=False), ".json"), encoding="utf-8")
            return "sanitized"
        if suffix in SAFE_ASSETS:
            if wsource.stat().st_size > 32 * 1024 * 1024:
                raise ValueError("asset exceeds size limit")
            shutil.copyfile(wsource, wtarget)
            return "included"
        if suffix not in SAFE_TEXT and source.name not in SAFE_NAMES and suffix:
            raise ValueError("unsupported or opaque format")
        if wsource.stat().st_size > 64 * 1024 * 1024:
            raise ValueError("text exceeds inspection limit")
        raw = wsource.read_bytes()
        original = raw.decode("utf-8-sig")
        cleaned = scrub(original, source.suffix.lower())
        if source.name == "codex9.py":
            compile(cleaned, str(source), "exec")
        if cleaned == original:
            wtarget.write_bytes(raw)
            return "included"
        wtarget.write_text(cleaned, encoding="utf-8")
        return "sanitized"
    except Exception:
        try:
            wtarget.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def write_csv(path, headers, rows):
    with win_path(path).open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(headers)
        writer.writerows(rows)


def index(root):
    wroot = win_path(root)
    return {path.relative_to(wroot).as_posix(): (path.stat().st_size, digest(path))
            for path in wroot.rglob("*") if path.is_file()}


def _list_matching_processes(kind):
    """Return list of (pid, exe_name) matching the target app on Windows."""
    if os.name != "nt":
        return []
    import ctypes
    from ctypes import wintypes

    TH32CS_SNAPPROCESS = 0x00000002
    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    MAX_LEN = 32768

    class PROCESSENTRY32W(ctypes.Structure):
        _fields_ = [
            ("dwSize", wintypes.DWORD),
            ("cntUsage", wintypes.DWORD),
            ("th32ProcessID", wintypes.DWORD),
            ("th32DefaultHeapID", ctypes.POINTER(ctypes.c_ulong)),
            ("th32ModuleID", wintypes.DWORD),
            ("cntThreads", wintypes.DWORD),
            ("th32ParentProcessID", wintypes.DWORD),
            ("pcPriClassBase", ctypes.c_long),
            ("dwFlags", wintypes.DWORD),
            ("szExeFile", wintypes.WCHAR * 260),
        ]

    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    snap = k32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snap == wintypes.HANDLE(-1).value:
        return []
    self_pids = {0, 4, os.getpid()}
    codex_names = {
        "codex.exe",
        "codex-code-mode-host.exe",
        "codex-computer-use-swift.exe",
        "codex-windows-sandbox-service.exe",
    }
    matches = []
    try:
        entry = PROCESSENTRY32W()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        ok = k32.Process32FirstW(snap, ctypes.byref(entry))
        while ok:
            pid = int(entry.th32ProcessID)
            exe_name = entry.szExeFile
            name_low = exe_name.lower()
            if pid not in self_pids and name_low != "cleardesk.exe":
                path_low = ""
                hproc = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
                if hproc:
                    try:
                        buf = ctypes.create_unicode_buffer(MAX_LEN)
                        size = wintypes.DWORD(MAX_LEN)
                        if k32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(size)):
                            path_low = buf.value.lower()
                    finally:
                        k32.CloseHandle(hproc)
                hit = False
                if kind == "codex":
                    hit = (name_low in codex_names) or ("\\openai.codex" in path_low)
                elif kind == "agy":
                    hit = (name_low == "antigravity.exe") or ("\\programs\\antigravity\\" in path_low)
                if hit:
                    matches.append((pid, exe_name))
            ok = k32.Process32NextW(snap, ctypes.byref(entry))
    finally:
        k32.CloseHandle(snap)
    return matches


def stop_app_processes(kind):
    """Gracefully close then force-terminate running target processes on Windows."""
    if os.name != "nt":
        return 0, 0, []
    import ctypes
    import subprocess

    targets = _list_matching_processes(kind)
    if not targets:
        return 0, 0, []
    seen_names = sorted({name for _, name in targets})
    gui_names = {"chatgpt.exe", "codex.exe", "antigravity.exe"}
    gui_pids = [pid for pid, name in targets if name.lower() in gui_names]
    if gui_pids:
        args = ["taskkill"]
        for pid in gui_pids[:24]:
            args.extend(["/PID", str(pid)])
        try:
            subprocess.run(args, capture_output=True, timeout=5, creationflags=subprocess.CREATE_NO_WINDOW)
        except (OSError, subprocess.SubprocessError):
            pass
        time.sleep(0.9)
    remaining = _list_matching_processes(kind)
    if remaining:
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        PROCESS_TERMINATE = 0x0001
        SYNCHRONIZE = 0x00100000
        for pid, _ in remaining:
            hproc = k32.OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, False, pid)
            if hproc:
                try:
                    k32.TerminateProcess(hproc, 0)
                    k32.WaitForSingleObject(hproc, 600)
                finally:
                    k32.CloseHandle(hproc)
        time.sleep(0.3)
    still_alive = _list_matching_processes(kind)
    closed = max(0, len(targets) - len(still_alive))
    return closed, len(still_alive), seen_names


def backup(kind, destination, *, home=None, local=None, scratch=None, progress=None, close_apps=False):
    home = home or Path.home()
    local = local or Path(os.environ["LOCALAPPDATA"])
    label, _ = DEFAULTS[kind]
    last_tick = [0.0]
    counts = {"files": 0, "bytes": 0, "sanitized": 0, "skipped": 0, "totalFiles": 0}

    def emit(stage, ratio, message, *, detail="", level="info", log=True, force=False):
        if not progress:
            return
        now = time.monotonic()
        if not log and not force and now - last_tick[0] < 0.12:
            return
        last_tick[0] = now
        progress({
            "stage": stage,
            "ratio": max(0.0, min(1.0, float(ratio))),
            "message": message,
            "detail": detail,
            "level": level,
            "log": log,
            "time": datetime.now(VN).strftime("%H:%M:%S"),
            "stats": dict(counts),
        })

    emit("prepare", 0.03, f"Khởi tạo lượt sao lưu {label}", detail=str(destination))
    if close_apps:
        closed, failed, names = stop_app_processes(kind)
        if closed:
            emit("prepare", 0.05, f"Đã đóng {closed} tiến trình {label} trước khi sao lưu", detail=", ".join(names), level="ok", log=True)
        if failed:
            emit("prepare", 0.05, f"Còn {failed} tiến trình {label} chưa thể đóng", detail=", ".join(names), level="warn", log=True)
        if not closed and not failed:
            emit("prepare", 0.05, f"Không có tiến trình {label} nào đang mở", level="info", log=True)
    destination = Path(os.path.abspath(destination)) if Path(destination).is_absolute() else Path(destination)
    if not destination.is_absolute() or not safe_tree(destination) or not destination.is_dir():
        raise ValueError("Chọn thư mục đích có sẵn và không chuyển hướng.")
    for protected in (home / ".codex", home / ".agents", home / ".codex-9router", home / ".gemini", local / "SSHManagerMCP"):
        if destination.is_relative_to(protected):
            raise ValueError("Chọn thư mục đích nằm ngoài nguồn sao lưu.")
    tmp = tempfile.mkdtemp(prefix="AI-Backup-", dir=scratch)
    try:
        work = Path(tmp)
        if work.is_relative_to(destination):
            raise ValueError("Thư mục tạm phải nằm ngoài đích lưu.")
        payload = work / "payload"
        payload.mkdir()
        mapping, issues = [], []
        missing = []
        plan = source_plan(kind, home, local)
        emit("collect", 0.08, f"Bắt đầu quét {len(plan)} nhóm nguồn dữ liệu")
        for idx, (root, relative, required) in enumerate(plan):
            base_ratio = 0.08 + 0.40 * (idx / max(1, len(plan)))
            count = 0
            group_bytes = 0
            group_skipped = 0
            for path in files(root, automation_configs=(relative == "codex-desktop/automations"), kind=kind, relative=relative):
                name = relative if path == root else relative + "/" + path.relative_to(root).as_posix()
                try:
                    status = stage_file(path, payload / name, name, kind=kind)
                except (OSError, ValueError, SyntaxError, sqlite3.Error, zipfile.BadZipFile) as error:
                    is_unsupported = isinstance(error, ValueError) and str(error) == "unsupported or opaque format"
                    issues.append((str(path), name, "excluded:" + ("unsupported-format" if is_unsupported else type(error).__name__)))
                    counts["skipped"] += 1
                    group_skipped += 1
                    if is_unsupported:
                        emit("collect", base_ratio, f"Đang thu thập dữ liệu: {relative}", detail=name, log=False)
                    else:
                        emit("collect", base_ratio, f"Bỏ qua {Path(name).name}", detail=f"{name} ({type(error).__name__})", level="warn", log=True)
                    continue
                mapping.append((str(path), name, status))
                fsize = win_path(payload / name).stat().st_size
                counts["files"] += 1
                counts["bytes"] += fsize
                group_bytes += fsize
                if status == "sanitized":
                    counts["sanitized"] += 1
                    emit("collect", base_ratio, f"Đã làm sạch: {Path(name).name}", detail=name, level="ok", log=True)
                elif status == "snapshot-sqlite":
                    emit("collect", base_ratio, f"Đã tạo snapshot SQLite an toàn: {Path(name).name}", detail=name, level="ok", log=True)
                else:
                    emit("collect", base_ratio, f"Đang thu thập dữ liệu: {relative}", detail=name, log=False)
                count += 1
            if group_skipped:
                missing.extend(row[1] for row in issues[-group_skipped:])
            if not count:
                issues.append((str(root), relative, "missing-or-excluded"))
                counts["skipped"] += 1
                if required or (
                    root.exists()
                    and root.name != ".codex-global-state.json"
                    and (not root.is_dir() or any(root.iterdir()))
                ):
                    missing.append(relative)
                emit("collect", base_ratio, f"Không có tệp hợp lệ ở mục {relative}", detail=relative, level="warn", log=True)
            else:
                skip_note = f", bỏ qua {group_skipped}" if group_skipped else ""
                emit("collect", base_ratio, f"Xong nhóm {relative} ({count} tệp{skip_note})", detail=f"{group_bytes:,} byte", level="ok", log=True)

        if not mapping:
            raise ValueError("Không tìm thấy dữ liệu đủ điều kiện để sao lưu.")
        emit("manifest", 0.50, f"Đang tạo bảng kê và băm SHA-256 ({counts['files']} tệp)…")
        data = index(payload)
        groups = {}
        for name, (size, _) in data.items():
            group = name.split("/")[0]
            count, total = groups.get(group, (0, 0))
            groups[group] = (count + 1, total + size)
        write_csv(payload / "SOURCE-MAP.csv", ["source", "archive_path", "status"], mapping + issues)
        (payload / "README-KHOI-PHUC.txt").write_text(
            "Giải nén vào thư mục riêng, kiểm tra SOURCE-MAP.csv và đối chiếu SHA-256.\n"
            "Đóng ứng dụng trước khi khôi phục. Sao lưu cấu hình hiện tại trước khi chép đè.\n"
            "Codex Desktop: codex-desktop → ~/.codex, agent-skills → ~/.agents.\n"
            "SSH Manager: ssh-manager → %LOCALAPPDATA%/SSHManagerMCP. Cài plugin riêng nếu thiếu.\n"
            "Codex CLI: codex-cli-9router → ~/.codex-9router. Tự cấu hình NINEROUTER_API_KEY.\n"
            "Antigravity: GEMINI.md, agents và antigravity → ~/.gemini; skills, rules, sidecars, plugins và tệp config → ~/.gemini/config.\n"
            "Với DB snapshot, bảo toàn bản cũ và xóa/di chuyển WAL, SHM cũ trước khi thay DB khi ứng dụng đã đóng.\n"
            "Xem hướng dẫn khôi phục chi tiết trong PROMPT-CAI-DAT-ANTIGRAVITY.txt hoặc PROMPT-CAI-DAT-CODEX.txt.\n",
            encoding="utf-8")
        total = sum(size for size, _ in data.values())
        complete = not missing
        prompt_name = "PROMPT-CAI-DAT-CODEX.txt" if kind == "codex" else "PROMPT-CAI-DAT-ANTIGRAVITY.txt"
        shutil.copyfile(Path(__file__).with_name(prompt_name), payload / prompt_name)
        (payload / "MANIFEST-SUMMARY.txt").write_text(
            ("ĐẦY ĐỦ" if complete else "CHƯA ĐẦY ĐỦ") + f"\n{len(data)} tệp, {total} byte\n"
            + "\n".join(f"{group}: {count} tệp, {size} byte" for group, (count, size) in sorted(groups.items()))
            + "\n\nMục thiếu hoặc bị loại:\n" + "\n".join(row[1] + " — " + row[2] for row in issues)
            + "\n\nThiếu bắt buộc:\n" + "\n".join(sorted(set(missing))), encoding="utf-8")
        manifest = dict(data)
        prompt_path = payload / prompt_name
        manifest[prompt_name] = (prompt_path.stat().st_size, digest(prompt_path))
        for meta_name in ("SOURCE-MAP.csv", "README-KHOI-PHUC.txt", "MANIFEST-SUMMARY.txt"):
            meta_path = win_path(payload / meta_name)
            manifest[meta_name] = (meta_path.stat().st_size, digest(meta_path))
        write_csv(payload / "VERIFY-SHA256.csv", ["archive_path", "bytes", "sha256"],
                  [(name, size, sha) for name, (size, sha) in sorted(manifest.items())])
        expected = dict(manifest)
        verify_path = win_path(payload / "VERIFY-SHA256.csv")
        expected["VERIFY-SHA256.csv"] = (verify_path.stat().st_size, digest(verify_path))
        counts["totalFiles"] = len(expected)
        emit("manifest", 0.58, f"Hoàn tất bảng kê SHA-256 ({len(expected)} tệp trong gói)", level="ok")
        archive = work / "backup.zip"
        emit("archive", 0.60, f"Đang nén {len(expected)} tệp vào ZIP…")
        sorted_expected = sorted(expected)
        with zipfile.ZipFile(win_path(archive), "w", zipfile.ZIP_DEFLATED, compresslevel=5) as zipped:
            for idx, name in enumerate(sorted_expected, 1):
                zipped.write(win_path(payload / name), name)
                ratio = 0.60 + 0.18 * (idx / max(1, len(sorted_expected)))
                emit("archive", ratio, f"Đang nén ZIP ({idx}/{len(sorted_expected)})…", detail=name, log=False)
        archive_bytes = win_path(archive).stat().st_size
        emit("archive", 0.78, f"Đã nén xong ZIP ({archive_bytes:,} byte)", level="ok")
        emit("verify", 0.80, "Đang giải nén thử và đối chiếu SHA-256 trong ZIP…")
        verified_map = {}
        with zipfile.ZipFile(win_path(archive)) as zipped:
            if sorted(zipped.namelist()) != sorted_expected:
                raise ValueError("Danh sách trong ZIP không khớp.")
            members = zipped.infolist()
            for idx, info in enumerate(members, 1):
                with zipped.open(info) as member:
                    sha = hashlib.file_digest(member, "sha256").hexdigest()
                verified_map[info.filename] = (info.file_size, sha)
                emit("verify", 0.80 + 0.11 * (idx / max(1, len(members))), f"Đang kiểm chứng SHA-256 ({idx}/{len(members)})…", detail=info.filename, log=False)
        if verified_map != expected:
            raise ValueError("SHA-256 sau giải nén không khớp.")
        archive_hash = digest(archive)
        emit("verify", 0.92, "Kiểm chứng toàn vẹn SHA-256 thành công", detail=archive_hash[:16] + "…", level="ok")
        result = dict(complete=complete, verified=True, files=len(data), bytes=total,
                      compressed=archive_bytes, sha256=archive_hash, missing=sorted(set(missing)),
                      sanitized=sum(row[2] == "sanitized" for row in mapping), skipped=len(issues))
        name = f"{label}-Backup-{stamp()}" + ("" if complete else "-Incomplete") + ".zip"
        final = destination / name
        if not safe_tree(destination):
            raise ValueError("Đích lưu đã thay đổi.")
        emit("publish", 0.94, f"Đang ghi tệp {name} sang thư mục đích…", detail=str(final))
        handle, pending = tempfile.mkstemp(prefix=".ai-backup-", suffix=".partial", dir=destination)
        os.close(handle)
        try:
            shutil.copyfile(win_path(archive), win_path(pending))
            if digest(Path(pending)) != archive_hash:
                raise ValueError("SHA-256 tại đích không khớp.")
            os.rename(pending, final)
        finally:
            Path(pending).unlink(missing_ok=True)
        emit("publish", 0.97, f"Đã lưu và kiểm chứng tệp đích: {name}", detail=str(final), level="ok")
        return dict(result, path=str(final))
    finally:
        shutil.rmtree(win_path(tmp), ignore_errors=True)


def prune_verified(kind, newest, keep):
    """Keep the newly verified backup and the newest managed profiles up to keep."""
    folder = newest.parent
    if not safe_tree(newest) or not safe_tree(folder):
        return 0, 1
    label = DEFAULTS[kind][0]
    pattern = re.compile(rf"{label}-Backup-\d{{4}}-\d{{2}}-\d{{2}}_\d{{2}}-\d{{2}}-\d{{2}}(?:-Incomplete)?\.zip")
    try:
        old = sorted((path for path in folder.iterdir() if path != newest and pattern.fullmatch(path.name)
                      and safe_tree(path) and path.is_file()), reverse=True)
    except OSError:
        return 0, 1
    removed = skipped = 0
    for path in old[keep - 1:]:
        try:
            if not safe_tree(newest) or not safe_tree(path):
                raise OSError()
            path.unlink()
            removed += 1
        except OSError:
            skipped += 1
    return removed, skipped
