import { useEffect, useRef, useState } from "react";
import {
  Archive, CalendarBlank, CaretDown, Check, CheckCircle, Clock, CircleNotch,
  FloppyDisk, FolderOpen, Info, Play, ShieldCheck, Trash, Warning, XCircle,
} from "@phosphor-icons/react";
import { api, fmt, listen, type BackupFrequency, type BackupKind, type BackupLogLevel, type BackupProfile, type BackupReport, type BackupStage, type BackupStats } from "./api";
import { markBusy } from "./busy";
import { text, tr } from "./i18n";
import Button from "./ui/Button";
import Select from "./ui/Select";
import "./backup.css";

const numbers = (length: number, start = 0, padded = false) =>
  Array.from({ length }, (_, index) => {
    const value = padded ? String(index + start).padStart(2, "0") : String(index + start);
    return { value, label: value };
  });
const hours = numbers(24, 0, true);
const minutes = numbers(60, 0, true);
const monthDays = numbers(28, 1);

const STEPS: { id: string; labelVi: string; labelEn: string; stages: BackupStage[] }[] = [
  { id: "prepare", labelVi: "Chuẩn bị", labelEn: "Prepare", stages: ["prepare"] },
  { id: "collect", labelVi: "Thu thập", labelEn: "Collect", stages: ["collect", "manifest"] },
  { id: "archive", labelVi: "Nén ZIP", labelEn: "Archive", stages: ["archive"] },
  { id: "verify", labelVi: "Kiểm chứng", labelEn: "Verify", stages: ["verify"] },
  { id: "publish", labelVi: "Hoàn tất", labelEn: "Save", stages: ["publish", "retention", "done"] },
];

type LogEntry = {
  id: number;
  time: string;
  stage: BackupStage;
  message: string;
  detail: string;
  level: BackupLogLevel;
};

type LiveProgress = {
  stage: BackupStage;
  ratio: number;
  message: string;
  detail: string;
  level: BackupLogLevel;
  stats: BackupStats;
};

function stepIndex(stage: BackupStage): number {
  const idx = STEPS.findIndex((s) => s.stages.includes(stage));
  return idx >= 0 ? idx : 0;
}

function fmtElapsed(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function Backup() {
  const [kind, setKind] = useState<BackupKind>("codex");
  const [profile, setProfile] = useState<BackupProfile | null>(null);
  const [report, setReport] = useState<BackupReport>();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [live, setLive] = useState<LiveProgress | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logOpen, setLogOpen] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const lastStepRef = useRef(0);
  const logSeq = useRef(0);
  const logListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    api.backup_profile(kind).then(value => {
      if (current) { setProfile(value); setReport(value.last ?? undefined); }
    }).catch(() => { if (current) { setError(true); setMessage("Không đọc được cấu hình sao lưu."); } });
    return () => { current = false; };
  }, [kind]);

  useEffect(() => markBusy("backup", busy === "run"), [busy]);

  useEffect(() => {
    return listen((event) => {
      if (event.t !== "backup" || event.kind !== kind) return;
      const level = event.level ?? "info";
      if (event.stage !== "error" && event.stage !== "done") {
        lastStepRef.current = stepIndex(event.stage);
      }
      setLive({
        stage: event.stage,
        ratio: event.ratio,
        message: event.message,
        detail: event.detail ?? "",
        level,
        stats: event.stats ?? { files: 0, bytes: 0, sanitized: 0, skipped: 0 },
      });
      if (event.log !== false) {
        logSeq.current += 1;
        setLogs((prev) => [
          ...prev.slice(-199),
          {
            id: logSeq.current,
            time: event.time ?? "",
            stage: event.stage,
            message: event.message,
            detail: event.detail ?? "",
            level,
          },
        ]);
      }
    });
  }, [kind]);

  useEffect(() => {
    if (busy !== "run") return;
    setElapsed(0);
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  useEffect(() => {
    const el = logListRef.current;
    if (el && logOpen && busy === "run") {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs.length, logOpen, busy]);

  function change(next: BackupKind) {
    if (kind === next) return;
    setProfile(null);
    setReport(undefined);
    setLive(null);
    setLogs([]);
    setMessage("");
    setError(false);
    setKind(next);
  }

  function update(changes: Partial<BackupProfile>) {
    setProfile(current => current ? { ...current, ...changes } : current);
  }

  async function act(action: "choose" | "save" | "run") {
    if (!profile) return;
    setBusy(action);
    setMessage("");
    setError(false);
    if (action === "run") {
      lastStepRef.current = 0;
      setLogs([]);
      setLogOpen(true);
      setLive({
        stage: "prepare",
        ratio: 0.02,
        message: text("Đang khởi tạo lượt sao lưu…", "Initializing backup…"),
        detail: profile.destination,
        level: "info",
        stats: { files: 0, bytes: 0, sanitized: 0, skipped: 0 },
      });
    }
    try {
      if (action === "choose") {
        const destination = await api.backup_choose();
        if (destination) update({ destination });
      } else if (action === "save") {
        const result = await api.backup_save(kind, profile.destination, profile.time, profile.enabled,
          profile.frequency, profile.weekday, profile.monthday, profile.keep, !!profile.closeApps);
        if (!result.profile) throw new Error(result.error);
        setProfile(result.profile);
        setMessage(result.profile.enabled ? "Đã lưu lịch sao lưu." : "Đã lưu cấu hình và tắt lịch.");
      } else {
        const result = await api.backup_run(kind, profile.destination, profile.keep, !!profile.closeApps);
        setReport(result);
        if (result.error) throw new Error(result.error);
        setLive((cur) => cur ? {
          ...cur,
          stage: "done",
          ratio: 1,
          level: result.complete ? "ok" : "warn",
          message: result.complete
            ? text("Sao lưu hoàn tất và đã kiểm chứng.", "Backup complete and verified.")
            : text("Sao lưu chưa đầy đủ.", "Incomplete backup."),
          stats: {
            files: result.files ?? cur.stats.files,
            bytes: result.bytes ?? cur.stats.bytes,
            sanitized: result.sanitized ?? cur.stats.sanitized,
            skipped: result.skipped ?? cur.stats.skipped,
            totalFiles: result.files ?? cur.stats.totalFiles,
          },
        } : null);
      }
    } catch (cause) {
      const msg = cause instanceof Error && cause.message ? cause.message : "Không thực hiện được thao tác.";
      setMessage(msg);
      setError(true);
      if (action === "run") {
        setLive((cur) => cur ? { ...cur, stage: "error", ratio: 1, level: "error", message: tr(msg) } : null);
      }
    } finally { setBusy(""); }
  }

  const [hour, minute] = (profile?.time ?? "02:00").split(":");
  const frequencyOptions: { value: BackupFrequency; label: string }[] = [
    { value: "daily", label: text("Hằng ngày", "Daily") },
    { value: "weekly", label: text("Hằng tuần", "Weekly") },
    { value: "monthly", label: text("Hằng tháng", "Monthly") },
  ];
  const weekDays = text("Thứ Hai,Thứ Ba,Thứ Tư,Thứ Năm,Thứ Sáu,Thứ Bảy,Chủ nhật",
    "Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday").split(",")
    .map((label, index) => ({ value: String(index), label }));

  const activeStep = live ? (live.stage === "error" ? -1 : live.stage === "done" ? STEPS.length : stepIndex(live.stage)) : 0;
  const pct = live ? Math.round(live.ratio * 100) : 0;

  return (
    <div className="app-page backup-page">
      <header className="ui-card backup-header">
        <div className="backup-heading"><span className="tool-icon"><Archive size={20} aria-hidden="true" /></span>
          <h1 className="ui-heading">{tr("Sao lưu AI")}</h1>
        </div>
        <div className="backup-profile-switch" aria-label={text("Hồ sơ sao lưu", "Backup profile")}>
          {(["codex", "agy"] as const).map(id => <button key={id} type="button" aria-pressed={kind === id}
            disabled={!!busy} onClick={() => change(id)}>
            {id === "codex" ? "Codex · 9Router" : "Antigravity"}
          </button>)}
        </div>
      </header>
      {profile && <fieldset disabled={!!busy} className="backup-grid">
        <section className="ui-card backup-destination">
          <h2><FolderOpen size={17} aria-hidden="true" />{text("Vị trí và lưu giữ", "Destination & retention")}</h2>
          <label htmlFor="backup-destination">{text("Thư mục lưu ZIP", "ZIP destination")}</label>
          <div className="backup-path">
            <input id="backup-destination" value={profile.destination} onChange={event =>
              update({ destination: event.target.value })} />
            <Button variant="secondary" tone="cyan" icon={<FolderOpen size={16} />} onClick={() => act("choose")}>
              {text("Chọn thư mục", "Browse")}
            </Button>
          </div>
          <div className="backup-rule">
            <label className="backup-toggle">
              <input type="checkbox" checked={profile.keep > 0} onChange={event => update({ keep: event.target.checked ? 5 : 0 })} />
              {text("Giới hạn số bản lưu", "Limit retained backups")}
            </label>
            {profile.keep > 0 && <label className="backup-inline">
              {text("Số bản giữ lại", "Keep")}
              <input type="number" min="1" max="999" value={profile.keep} onChange={event =>
                update({ keep: Math.max(1, Math.min(999, Number(event.target.value))) })} />
              <span>{text("bản", "copies")}</span>
            </label>}
          </div>
          {profile.keep > 0 && <p className="ui-muted">{text(
            "Chỉ xóa ZIP cũ cùng loại sau khi bản mới đầy đủ và đã kiểm chứng.",
            "Older ZIP files of this type are removed only after a complete backup passes verification.")}</p>}
          <div className="backup-rule">
            <label className="backup-toggle">
              <input type="checkbox" checked={!!profile.closeApps} onChange={event => update({ closeApps: event.target.checked })} />
              {kind === "codex"
                ? text("Đóng Codex trước khi sao lưu", "Close Codex before backup")
                : text("Đóng Antigravity trước khi sao lưu", "Close Antigravity before backup")}
            </label>
          </div>
          {profile.closeApps && <p className="ui-muted">{kind === "codex"
            ? text("Tự động đóng các tiến trình Codex Desktop trước khi quét để tránh khóa tệp.", "Automatically closes Codex Desktop processes before scanning to avoid file locks.")
            : text("Lưu ý: sẽ đóng toàn bộ cửa sổ Antigravity và language server trước khi quét để tránh khóa DB.", "Note: closes all open Antigravity windows and language servers before scanning to avoid DB locks.")}</p>}
        </section>
        <section className="ui-card backup-schedule">
          <h2><CalendarBlank size={17} aria-hidden="true" />{text("Lịch chạy", "Schedule")}</h2>
          <label className="backup-toggle">
            <input type="checkbox" checked={profile.enabled} onChange={event => update({ enabled: event.target.checked })} />
            {text("Bật sao lưu định kỳ", "Enable scheduled backups")}
          </label>
          {profile.enabled && <>
            <div className="backup-timing">
              <div><span>{text("Tần suất", "Frequency")}</span>
                <Select label={text("Tần suất", "Frequency")} value={profile.frequency} options={frequencyOptions}
                  disabled={!!busy} onChange={value => update({ frequency: value as BackupFrequency })} />
              </div>
              <div><span>{text("Giờ Việt Nam", "Vietnam time")} <small>UTC+7</small></span>
                <div className="backup-clock">
                  <Clock size={16} aria-hidden="true" />
                  <Select label={text("Giờ", "Hour")} value={hour} options={hours} searchable={false}
                    disabled={!!busy} onChange={value => update({ time: `${value}:${minute}` })} />
                  <span aria-hidden="true">:</span>
                  <Select label={text("Phút", "Minute")} value={minute} options={minutes} searchable={false}
                    disabled={!!busy} onChange={value => update({ time: `${hour}:${value}` })} />
                </div>
              </div>
            </div>
            {profile.frequency !== "daily" && <div className="backup-day">
              <span>{profile.frequency === "weekly" ? text("Ngày trong tuần", "Day of week") : text("Ngày trong tháng", "Day of month")}</span>
              <Select disabled={!!busy} searchable={false}
                label={profile.frequency === "weekly" ? text("Ngày trong tuần", "Day of week") : text("Ngày trong tháng", "Day of month")}
                value={String(profile.frequency === "weekly" ? profile.weekday : profile.monthday)}
                options={profile.frequency === "weekly" ? weekDays : monthDays}
                onChange={value => update(profile.frequency === "weekly" ? { weekday: Number(value) } : { monthday: Number(value) })} />
            </div>}
            <p className="ui-muted">{text("Lịch chạy khi tài khoản Windows này đang đăng nhập.", "Scheduled backups run while this Windows account is signed in.")}</p>
          </>}
        </section>
      </fieldset>}
      <div className="ui-card backup-actions">
        <p role="status" className={error ? "backup-error" : "ui-muted"}>
          {busy === "run" ? text("Đang sao lưu và kiểm chứng ở khung bên dưới…", "Backing up and verifying below…") :
            busy ? tr("Đang xử lý…") : tr(message)}
        </p>
        <Button variant="primary" tone="indigo" disabled={!profile || !!busy} icon={<FloppyDisk size={16} />} onClick={() => act("save")}>
          {text("Lưu cấu hình", "Save Settings")}
        </Button>
        <Button variant="primary" tone="pink" loading={busy === "run"} disabled={!profile || !!busy} icon={<Play size={16} />} onClick={() => act("run")}>
          {busy === "run" ? text("Đang sao lưu…", "Backing up…") : text("Sao lưu ngay", "Back Up Now")}
        </Button>
      </div>

      {live && (
        <section className="ui-card backup-progress-card rise" aria-label={text("Tiến trình sao lưu", "Backup Progress")}>
          <div className="backup-progress-head">
            <div className="backup-progress-title">
              {busy === "run" ? (
                <CircleNotch size={18} className="animate-spin text-pink-500" aria-hidden="true" />
              ) : live.level === "error" ? (
                <XCircle size={18} weight="fill" className="text-bad" aria-hidden="true" />
              ) : live.level === "warn" ? (
                <Warning size={18} weight="fill" className="text-warn" aria-hidden="true" />
              ) : (
                <CheckCircle size={18} weight="fill" className="text-ok" aria-hidden="true" />
              )}
              <strong title={live.message}>{live.message}</strong>
            </div>
            <div className="backup-progress-meta">
              <span className="ui-badge" data-tone={busy === "run" ? "info" : live.level === "error" ? "error" : live.level === "warn" ? "warning" : "success"}>
                {pct}%
              </span>
              <span className="backup-elapsed tabular-nums">{fmtElapsed(elapsed)}</span>
              {busy !== "run" && (
                <button
                  type="button"
                  className="backup-icon-btn"
                  title={text("Ẩn nhật ký", "Clear log")}
                  aria-label={text("Ẩn nhật ký", "Clear log")}
                  onClick={() => { setLive(null); setLogs([]); }}
                >
                  <Trash size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="backup-stepper" aria-label={text("Các bước sao lưu", "Backup steps")}>
            {STEPS.map((step, idx) => {
              const isDone = live.stage === "done" || (activeStep > idx && live.stage !== "error") || (live.stage === "error" && idx < lastStepRef.current);
              const isActive = busy === "run" && activeStep === idx;
              const isErr = live.stage === "error" && idx === lastStepRef.current;
              return (
                <div key={step.id} className="backup-step" data-state={isDone ? "done" : isActive ? "active" : isErr ? "error" : "pending"}>
                  <span className="backup-step-dot" aria-hidden="true">
                    {isDone ? <Check size={11} weight="bold" /> : isActive ? <CircleNotch size={11} className="animate-spin" /> : idx + 1}
                  </span>
                  <span className="backup-step-label">{text(step.labelVi, step.labelEn)}</span>
                </div>
              );
            })}
          </div>

          <div className="backup-bar-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="backup-bar-fill" data-tone={live.level} style={{ width: `${pct}%` }} />
          </div>

          {live.detail && (
            <div className="backup-current-file" title={live.detail}>
              <span>{text("Đang xử lý:", "Current:")}</span>
              <code>{live.detail}</code>
            </div>
          )}

          <div className="backup-live-stats">
            <div><span>{text("Tệp đã đọc", "Files")}</span><strong>{live.stats.files}</strong></div>
            <div><span>{text("Dung lượng", "Read size")}</span><strong>{fmt(live.stats.bytes)}</strong></div>
            <div><span>{text("Làm sạch", "Sanitized")}</span><strong>{live.stats.sanitized}</strong></div>
            <div><span>{text("Bỏ qua", "Skipped")}</span><strong>{live.stats.skipped}</strong></div>
          </div>

          <div className="backup-log-shell">
            <button type="button" className="backup-log-toggle" aria-expanded={logOpen} onClick={() => setLogOpen((o) => !o)}>
              <span>{text("Nhật ký chi tiết", "Detailed log")} ({logs.length})</span>
              <CaretDown size={14} className={`transition-transform ${logOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {logOpen && (
              <div ref={logListRef} className="backup-log-list" role="log" aria-live="polite">
                {logs.map((entry) => {
                  const IconCmp = entry.level === "ok" ? CheckCircle : entry.level === "warn" ? Warning : entry.level === "error" ? XCircle : Info;
                  return (
                    <div key={entry.id} className="backup-log-row" data-level={entry.level}>
                      <span className="backup-log-time tabular-nums">{entry.time}</span>
                      <IconCmp size={14} weight="fill" className="backup-log-icon" aria-hidden="true" />
                      <div className="backup-log-body">
                        <span className="backup-log-msg">{entry.message}</span>
                        {entry.detail && <span className="backup-log-detail" title={entry.detail}>{entry.detail}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {report && !report.error && <section className="ui-card backup-report" aria-label={text("Kết quả sao lưu", "Backup Results")}>
        <h2><ShieldCheck size={17} aria-hidden="true" />
          <span className="ui-badge" data-tone={report.complete ? "success" : "warning"}>
            {report.complete ? text("Sao lưu hoàn tất", "Backup complete") : text("Sao lưu chưa đầy đủ", "Incomplete backup")}
          </span>
        </h2>
        <p>{report.verified ? text("Đã giải nén thử và đối chiếu SHA-256.", "Test extraction and SHA-256 checks passed.") :
          text("Chưa kiểm chứng ZIP.", "ZIP has not been verified.")}</p>
        <p className="break-all">{report.path || text("Chưa đưa ZIP vào thư mục đích.", "ZIP was not published to the destination.")}</p>
        <div className="backup-report-metrics">
          <div><span>{text("Số tệp", "Files")}</span><strong>{report.files ?? 0}</strong></div>
          <div><span>{text("Trước nén", "Uncompressed")}</span><strong>{fmt(report.bytes ?? 0)}</strong></div>
          <div><span>{text("Sau nén", "Compressed")}</span><strong>{fmt(report.compressed ?? 0)}</strong></div>
          <div><span>{text("Đã làm sạch / bỏ qua", "Sanitized / skipped")}</span><strong>{report.sanitized ?? 0} / {report.skipped ?? 0}</strong></div>
        </div>
        {report.removed !== undefined && <p>{text("Đã xóa / giữ lại do lỗi", "Removed / skipped")}: {report.removed} / {report.retentionSkipped ?? 0}</p>}
        {report.sha256 && <p className="break-all text-xs">SHA-256 {report.sha256}</p>}
        {!!report.missing?.length && <details>
          <summary>{text("Mục chưa sao lưu", "Missing items")} ({report.missing.length})</summary>
          <ul className="list-disc break-all pl-5">{report.missing.map(item => <li key={item}>{tr(item)}</li>)}</ul>
        </details>}
      </section>}
      {report?.error && !error && (
        <p role="alert" className="ui-card backup-error">
          {report.at ? `${text("Lỗi lượt trước", "Previous error")} (${new Date(report.at).toLocaleString()}): ` : ""}
          {tr(report.error)}
        </p>
      )}
    </div>
  );
}
