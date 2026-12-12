import { detailText, tr } from "./i18n";
import { ArrowUp, CaretRight, FolderOpen } from "@phosphor-icons/react";
import { api, fmt, type Dir, type Group, type Row, type Sel } from "./api";
import Checkbox from "./ui/Checkbox";
import GroupCard from "./ui/GroupCard";

type Put = (rows: Row[], on: boolean) => void;

function buildCrumbs(fullPath: string): { label: string; path: string }[] {
  const norm = fullPath.replace(/\/+$/, "");
  if (/^[A-Za-z]:\\?$/.test(norm)) {
    const drive = norm.slice(0, 2) + "\\";
    return [{ label: drive, path: drive }];
  }
  const winDrive = /^([A-Za-z]:)(?:\\(.*))?$/.exec(norm);
  if (winDrive) {
    const root = winDrive[1] + "\\";
    const parts = (winDrive[2] ?? "").split("\\").filter(Boolean);
    const out = [{ label: root, path: root }];
    let acc = winDrive[1];
    for (const part of parts) {
      acc += "\\" + part;
      out.push({ label: part, path: acc });
    }
    return out;
  }
  const parts = fullPath.split("/").filter(Boolean);
  const out = [{ label: "/", path: "/" }];
  let acc = "";
  for (const part of parts) {
    acc += "/" + part;
    out.push({ label: part, path: acc });
  }
  return out;
}

function DiskRow({ r, max, sel, put, onDir }: { r: Row; max: number; sel: Sel; put?: Put; onDir?: (p: string) => void }) {
  const go = r.kids && onDir ? () => onDir(r.path) : undefined;
  const note = r.note && (r.deletable || !r.path ? detailText(r.note) : tr("Chỉ gợi ý: {0}", detailText(r.note)));
  return (
    <div className="disk-result-row">
      {put && (r.deletable ? (
        <Checkbox checked={r.path in sel} onChange={(value) => put([r], value)} />
      ) : <span className="w-5 shrink-0" />)}
      <div className="min-w-0 flex-1">
        {go ? <button type="button" onClick={go} className="disk-folder-link" title={r.path}>
          <span className="truncate">{r.name}</span><CaretRight size={13} className="shrink-0" aria-hidden="true" />
        </button> : <div className="truncate" title={r.path}>{tr(r.name)}</div>}
        {note && <div className="truncate text-xs text-foreground/65" title={note}>{note}</div>}
      </div>
      <span className="disk-result-meter" aria-hidden="true">
        <span style={{ width: `${max ? Math.min(100, r.size / max * 100) : 0}%` }} />
      </span>
      <span className="disk-result-size">{fmt(r.size)}</span>
      {r.path && <button type="button" aria-label={tr("Mở trong Explorer: {0}", r.name)}
        title={tr("Mở trong Explorer")} onClick={() => api.open_path(r.path, !r.kids)}
        className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 transition-colors hover:bg-amber-500/28 dark:text-amber-300">
        <FolderOpen size={17} aria-hidden="true" />
      </button>}
    </div>
  );
}

export function DeepView({ groups, sel, put }: { groups: Group[]; sel: Sel; put: Put }) {
  if (!groups.length) return <div className="card rounded-2xl px-5 py-4 text-foreground/55">{tr("Không còn gì để gợi ý.")}</div>;
  return (
    <div className="flex flex-col gap-3">
      {groups.map((g, i) => {
        const del = g.rows.filter((r) => r.deletable);
        const on = del.filter((r) => r.path in sel);
        const onSize = on.reduce((s, r) => s + r.size, 0);
        return (
          <GroupCard
            key={g.group}
            group={g.group}
            index={i}
            check={
              del.length
                ? { checked: on.length === del.length, mixed: on.length > 0 && on.length < del.length, onChange: (v) => put(del, v) }
                : undefined
            }
            right={
              onSize > 0 ? (
                <>
                  <span className="text-xs text-foreground/45">/ {fmt(g.total)}</span>
                  <span className="font-semibold text-foreground">{fmt(onSize)}</span>
                </>
              ) : (
                <span className="text-foreground/65">{fmt(g.total)}</span>
              )
            }
          >
            {g.rows.map((r) => (
              <DiskRow key={r.path} r={r} max={g.rows[0].size} sel={sel} put={put} />
            ))}
          </GroupCard>
        );
      })}
    </div>
  );
}

export function TreeView({
  manual,
  view,
  setView,
  dir,
  big,
  sel,
  put,
  onDir,
}: {
  manual: boolean;
  view: "dir" | "big";
  setView: (v: "dir" | "big") => void;
  dir: Dir | null;
  big: Row[];
  sel: Sel;
  put: Put;
  onDir: (p: string) => void;
}) {
  const rows = view === "dir" ? (dir?.rows ?? []) : big;
  const max = view === "dir" ? (dir?.total ?? 0) : (big[0]?.size ?? 0);
  const crumbs = dir ? buildCrumbs(dir.path) : [];
  const tab = (v: "dir" | "big", text: string) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => setView(v)}
    >
      {text}
    </button>
  );
  return (
    <section className="ui-card disk-browser" aria-label={tr("Duyệt kết quả theo thư mục")}>
      <div className="disk-browser-top">
        <div className="filter-pills" data-tone="teal">
          {tab("dir", tr("Thư mục"))}
          {tab("big", tr("File lớn nhất"))}
        </div>
        {view === "dir" && dir && (
          <>
            <button
              type="button"
              title={tr("Thư mục cha")} aria-label={tr("Thư mục cha")}
              disabled={!dir.parent}
              onClick={() => onDir(dir.parent)}
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-700 transition-colors enabled:hover:bg-indigo-500/28 disabled:cursor-default disabled:opacity-25 dark:text-indigo-300"
            >
              <ArrowUp size={17} weight="bold" />
            </button>
            <nav className="disk-breadcrumbs" aria-label={tr("Đường dẫn thư mục")}>
              {crumbs.map((c, idx) => (
                <span key={c.path} className="inline-flex items-center gap-0.5">
                  {idx > 0 && <CaretRight size={11} className="opacity-45" aria-hidden="true" />}
                  <button
                    type="button"
                    className="disk-crumb-btn"
                    aria-current={idx === crumbs.length - 1 ? "location" : undefined}
                    onClick={() => onDir(c.path)}
                    title={c.path}
                  >
                    {c.label}
                  </button>
                </span>
              ))}
            </nav>
            <span className="text-sm font-semibold tabular-nums">{fmt(dir.total)}</span>
          </>
        )}
      </div>
      <div className="disk-result-list" key={view + (dir?.path ?? "")}>
        {rows.map((r, i) => (
          <DiskRow key={r.path || i} r={r} max={max} sel={sel} put={manual ? put : undefined} onDir={onDir} />
        ))}
        {!rows.length && <div className="px-4 py-3 text-foreground/50">{view === "dir" ? tr("Không có thư mục con trong kết quả quét.") : tr("Không có tệp lớn trong kết quả quét.")}</div>}
      </div>
    </section>
  );
}
