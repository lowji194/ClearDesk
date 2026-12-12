export type Cat = {
  id: string;
  name: string;
  group: string;
  def: boolean;
  size: number;
  count: number;
  items: number;
  done: boolean;
  error: string;
};
export type Item = { path: string; name: string; size: number };
export type Summary = { freed_bytes: number; deleted_files: number; skipped_files: number };

export type Drive = { root: string; free: number; total: number; sys: boolean };
export type ScanDone = { root: string; scanned: number; used: number; secs: number; stopped: boolean; sel: Sel };
export type Sel = Record<string, number>;
export type Row = { path: string; name: string; size: number; note?: string; deletable?: boolean; kids?: boolean; file?: boolean };
export type Group = { group: string; total: number; can: number; rows: Row[] };
export type Dir = { path: string; name: string; total: number; parent: string; rows: Row[] };

export type App = { i: number; name: string; size: number; last: number | null };
export type Disk = {
  name: string;
  media: string;
  bus: string;
  size: number;
  temp: number | null;
  temp_max: number | null;
  wear: number | null;
  hours: number | null;
  read_err: number | null;
  write_err: number | null;
  pct: number | null;
  smart: boolean;
  level: "ok" | "warn" | "bad" | "unknown";
  issues: string[];
};
export type Health = { disks: Disk[]; vols: { root: string; total: number; free: number }[]; os: string; admin: boolean };

export type CleanupKind = "shortcut" | "empty" | "registry";
export type CleanupStats = { folders: number; checked: number; skipped: number; found: number };
export type CleanupRow = { path: string; target: string; removable: boolean };
export type CleanupScope = { id: string; name: string; detail: string };

export type BackupStage = "prepare" | "collect" | "manifest" | "archive" | "verify" | "publish" | "retention" | "done" | "error";
export type BackupLogLevel = "info" | "ok" | "warn" | "error";
export type BackupStats = { files: number; bytes: number; sanitized: number; skipped: number; totalFiles?: number };

export type Evt =
  | { t: "cat"; cat: Cat }
  | { t: "status"; text: string }
  | { t: "progress"; ratio: number; text: string }
  | { t: "disk"; text: string }
  | ({ t: "cleanup"; kind: CleanupKind; path: string } & CleanupStats)
  | {
      t: "backup";
      kind: BackupKind;
      stage: BackupStage;
      ratio: number;
      message: string;
      detail?: string;
      level?: BackupLogLevel;
      log?: boolean;
      time?: string;
      stats?: BackupStats;
    }
  | { t: "update"; ratio: number };


export type StartupItem = { id: number; name: string; command: string; scope: "user" | "all";
  enabled: boolean | null; icon: string; canToggle: boolean; canDelete: boolean };
export type BackupKind = "codex" | "agy";
export type BackupReport = { path?: string | null; error?: string; at?: string;
  verified?: boolean; complete?: boolean; files?: number; bytes?: number; compressed?: number;
  sha256?: string; missing?: string[]; skipped?: number; sanitized?: number; removed?: number; retentionSkipped?: number };
export type BackupFrequency = "daily" | "weekly" | "monthly";
export type BackupProfile = { destination: string; time: string; enabled: boolean;
  frequency: BackupFrequency; weekday: number; monthday: number; keep: number; closeApps?: boolean; last?: BackupReport | null };

export type LicenseInfo = { version: string; license: string; notices: string };

type Api = {
  backup_profile(kind: BackupKind): Promise<BackupProfile>;
  backup_choose(): Promise<string | null>;
  backup_save(kind: BackupKind, destination: string, time: string, enabled: boolean, frequency: BackupFrequency, weekday: number, monthday: number, keep: number, closeApps: boolean): Promise<{ profile?: BackupProfile; error?: string }>;
  backup_run(kind: BackupKind, destination: string, keep: number, closeApps?: boolean): Promise<BackupReport>;
  cleanup_scopes(kind: CleanupKind): Promise<CleanupScope[]>;
  cleanup_scan(kind: CleanupKind, ids: string[]): Promise<CleanupStats & { stopped: boolean; rows: CleanupRow[] }>;
  cleanup_cancel(): Promise<void>;
  cleanup_ignored(kind: CleanupKind): Promise<string[]>;
  cleanup_action(kind: CleanupKind, action: "clean" | "ignore" | "restore", paths: string[]): Promise<{ done: string[]; failed: string[]; backups?: string[] }>;
  startup_list(): Promise<StartupItem[]>;
  startup_change(i: number, action: "enable" | "disable" | "delete"): Promise<{ ok: boolean; error?: string }>;
  open_support(): Promise<void>;
  rules(): Promise<Cat[]>;
  scan(): Promise<boolean>;
  clean(ids: string[]): Promise<Summary>;
  cancel(): Promise<void>;
  items(id: string): Promise<Item[]>;
  drives(): Promise<Drive[]>;
  fast_info(): Promise<{ win: boolean; admin: boolean }>;
  elevate(): Promise<boolean>;
  open_path(path: string, select?: boolean): Promise<void>;
  disk_scan(root: string, fast: boolean): Promise<ScanDone | null>;
  disk_cancel(): Promise<void>;
  disk_sugg(): Promise<Group[]>;
  disk_dir(path: string): Promise<Dir>;
  disk_big(): Promise<Row[]>;
  disk_delete(paths: string[], manual: boolean): Promise<{ done: string[]; failed: string[]; stopped: boolean }>;
  apps_list(): Promise<App[]>;
  app_icons(): Promise<string[]>;
  apps_uninstall(i: number): Promise<{ ok: boolean; msg: string; reload?: boolean }>;
  health(): Promise<Health>;
  language(value?: "en" | "vi"): Promise<"en" | "vi">;
  theme(value?: string): Promise<string>;
  window_action(action: "minimize" | "maximize" | "close"): Promise<{ maximized?: boolean }>;
  license_info(): Promise<LicenseInfo>;
  docker(): Promise<boolean>;
  docker_compact(): Promise<void>;
  update_check(): Promise<string | null>;
  update_install(): Promise<string | undefined>;
};

declare global {
  interface Window {
    pywebview?: { api: Api };
    cleardesk?: (e: Evt) => void;
  }
}

const ready = new Promise<Api>((ok) => {
  const go = () => ok(window.pywebview!.api);
  if (window.pywebview?.api) go();
  else window.addEventListener("pywebviewready", go, { once: true });
});

export const api = new Proxy({} as Api, {
  get: (_, k: keyof Api) => (...a: never[]) => ready.then((x) => (x[k] as (...a: never[]) => unknown)(...a)),
});

const listeners = new Set<(e: Evt) => void>();
window.cleardesk = (e) => listeners.forEach((f) => f(e));
export function listen(f: (e: Evt) => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

export function fmt(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

export const num = (n: number) => n.toLocaleString("en-US");

export function topLevel(paths: string[]) {
  const out: string[] = [];
  for (const p of [...new Set(paths)].sort((a, b) => a.length - b.length))
    if (!out.some((q) => p.startsWith(q + "\\") || p.startsWith(q + "/"))) out.push(p);
  return out;
}

export const COLORS: Record<string, string> = {
  "File trùng": "#f59e0b",
  "Bản cập nhật & Bộ cài cũ": "#7c6dff",
  Zalo: "#0068ff",
  "Trình duyệt": "#22d3ee",
  "Hệ thống Windows": "#ec4899",
  "Hệ thống macOS": "#ec4899",
  "Lập trình & AI": "#34d399",
  "Build code": "#f97316",
  "Cache lập trình": "#34d399",
  "AI & model": "#a78bfa",
  "Docker / máy ảo": "#38bdf8",
  "Tải về & bộ cài": "#7c6dff",
  Video: "#f43f5e",
  Game: "#22c55e",
  "Hệ thống": "#ec4899",
};
