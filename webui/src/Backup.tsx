import { useEffect, useState } from "react";
import { Archive, CalendarBlank, Clock, Play, FloppyDisk, FolderOpen, ShieldCheck } from "@phosphor-icons/react";
import { api, fmt, type BackupFrequency, type BackupKind, type BackupProfile, type BackupReport } from "./api";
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

export default function Backup() {
  const [kind, setKind] = useState<BackupKind>("codex");
  const [profile, setProfile] = useState<BackupProfile | null>(null);
  const [report, setReport] = useState<BackupReport>();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    let current = true;
    api.backup_profile(kind).then(value => {
      if (current) { setProfile(value); setReport(value.last ?? undefined); }
    }).catch(() => { if (current) { setError(true); setMessage("Không đọc được cấu hình sao lưu."); } });
    return () => { current = false; };
  }, [kind]);

  function change(next: BackupKind) {
    if (kind === next) return;
    setProfile(null);
    setReport(undefined);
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
    try {
      if (action === "choose") {
        const destination = await api.backup_choose();
        if (destination) update({ destination });
      } else if (action === "save") {
        const result = await api.backup_save(kind, profile.destination, profile.time, profile.enabled,
          profile.frequency, profile.weekday, profile.monthday, profile.keep);
        if (!result.profile) throw new Error(result.error);
        setProfile(result.profile);
        setMessage(result.profile.enabled ? "Đã lưu lịch sao lưu." : "Đã lưu cấu hình và tắt lịch.");
      } else {
        const result = await api.backup_run(kind, profile.destination, profile.keep);
        setReport(result);
        if (result.error) throw new Error(result.error);
      }
    } catch (cause) {
      setMessage(cause instanceof Error && cause.message ? cause.message : "Không thực hiện được thao tác.");
      setError(true);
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
          {busy === "run" ? text("Đang sao lưu và kiểm chứng…", "Backing up and verifying…") :
            busy ? tr("Đang xử lý…") : tr(message)}
        </p>
        <Button variant="primary" tone="indigo" disabled={!profile || !!busy} icon={<FloppyDisk size={16} />} onClick={() => act("save")}>
          {text("Lưu cấu hình", "Save Settings")}
        </Button>
        <Button variant="primary" tone="pink" disabled={!profile || !!busy} icon={<Play size={16} />} onClick={() => act("run")}>
          {text("Sao lưu ngay", "Back Up Now")}
        </Button>
      </div>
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
      {report?.error && !error && <p role="alert" className="ui-card backup-error">{tr(report.error)}</p>}
    </div>
  );
}
