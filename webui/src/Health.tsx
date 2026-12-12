import { detailText, text, tr } from "./i18n";
import { ArrowsClockwise, CircleNotch, HardDrive, Warning } from "@phosphor-icons/react";
import { fmt, num, type Disk, type Health as H } from "./api";
import Button from "./ui/Button";

type Tone = "emerald" | "teal" | "amber" | "orange" | "rose" | "indigo" | "violet" | "slate";

const TONE_BOX: Record<Tone, string> = {
  emerald: "border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  teal: "border-teal-500/25 bg-teal-500/10 text-teal-800 dark:text-teal-300",
  amber: "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300",
  orange: "border-orange-500/30 bg-orange-500/12 text-orange-800 dark:text-orange-300",
  rose: "border-rose-500/30 bg-rose-500/12 text-rose-800 dark:text-rose-300",
  indigo: "border-indigo-500/22 bg-indigo-500/8 text-indigo-800 dark:text-indigo-300",
  violet: "border-violet-500/25 bg-violet-500/10 text-violet-800 dark:text-violet-300",
  slate: "border-slate-400/25 bg-slate-500/8 text-slate-700 dark:text-slate-300",
};

const LEVEL: Record<Disk["level"], { label: string; badge: string; dot: string }> = {
  ok: {
    label: "Tốt",
    badge: "border-emerald-500/30 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  warn: {
    label: "Cảnh báo",
    badge: "border-amber-500/35 bg-amber-500/16 text-amber-900 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  bad: {
    label: "Nên thay ổ",
    badge: "border-rose-500/35 bg-rose-500/16 text-rose-800 dark:text-rose-300",
    dot: "bg-rose-500",
  },
  unknown: {
    label: "Không rõ",
    badge: "border-slate-400/30 bg-slate-500/12 text-slate-700 dark:text-slate-300",
    dot: "bg-slate-400",
  },
};

function healthTone(pct: number): Tone {
  if (pct >= 85) return "emerald";
  if (pct >= 60) return "amber";
  return "rose";
}

function tempTone(temp: number): Tone {
  if (temp < 45) return "teal";
  if (temp < 60) return "amber";
  return "rose";
}

function hoursTone(hours: number): Tone {
  if (hours < 15000) return "indigo";
  if (hours < 30000) return "violet";
  return "amber";
}

function DiskCard({ d, h }: { d: Disk; h: H }) {
  const lvl = LEVEL[d.level];
  const kind = [d.media && d.media !== "Unspecified" ? d.media : tr("Không rõ loại"), d.bus, fmt(d.size)]
    .filter(Boolean)
    .join(" · ");
  const stats: { label: string; value: string; tone: Tone }[] = [];
  if (d.pct !== null) {
    stats.push({ label: tr("Sức khoẻ"), value: `${d.pct}%`, tone: healthTone(d.pct) });
  }
  if (d.temp !== null) {
    stats.push({
      label: tr("Nhiệt độ") + (d.temp_max ? tr(" · cao nhất {0}°C", d.temp_max) : ""),
      value: `${d.temp}°C`,
      tone: tempTone(d.temp),
    });
  }
  if (d.hours !== null) {
    stats.push({ label: tr("Giờ chạy"), value: num(d.hours), tone: hoursTone(d.hours) });
  }
  if (d.smart) {
    const errs = (d.read_err ?? 0) + (d.write_err ?? 0);
    stats.push({ label: tr("Lỗi đọc/ghi"), value: String(errs), tone: errs > 0 ? "rose" : "emerald" });
  }
  const note =
    h.os === "darwin"
      ? tr("macOS chỉ cho biết ổ còn tốt hay đang hỏng.")
      : tr("Ổ này không cung cấp % sức khoẻ, nhiệt độ.");

  return (
    <section className="card rise rounded-2xl px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <HardDrive size={18} weight="duotone" className="shrink-0 text-[var(--tool-color)]" aria-hidden="true" />
          <span className="truncate text-[15px] font-semibold tracking-tight">{d.name}</span>
          <span className="text-xs text-foreground/60">{kind}</span>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${lvl.badge}`}>
          <span className={`size-1.5 rounded-full ${lvl.dot}`} aria-hidden="true" />
          {tr(lvl.label)}
          {d.pct !== null && ` ${d.pct}%`}
        </span>
      </div>
      {d.smart ? (
        <div className="mt-2.5 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, stats.length)}, minmax(0, 1fr))` }}>
          {stats.map((s) => (
            <div key={s.label} className={`rounded-xl border px-3 py-2 ${TONE_BOX[s.tone]}`}>
              <div className="text-[17px] leading-tight font-bold tracking-tight tabular-nums">{s.value}</div>
              <div className="mt-0.5 truncate text-[11px] opacity-80">{s.label}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2 text-xs text-foreground/60">{note}</div>
      )}
      {d.issues.length > 0 && (
        <div className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${d.level === "bad" ? "text-bad" : "text-warn"}`}>
          <Warning size={15} weight="fill" className="shrink-0" />
          {d.issues.map(detailText).join(" · ")}
        </div>
      )}
    </section>
  );
}

export default function Health({
  data,
  loading,
  onRefresh,
}: {
  data: H | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="app-page flex flex-col gap-2.5">
      <div className="ui-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-[15px] font-bold">{tr("Ổ cứng")}</h2>
          {data && (
            <span className="ui-badge" data-tone="info">
              {data.disks.length} {text("ổ đĩa", "drives")} · {data.vols.length} {text("phân vùng", "volumes")}
            </span>
          )}
        </div>
        <Button variant="primary" tone="teal" loading={loading} icon={<ArrowsClockwise size={16} weight="bold" />} onClick={onRefresh}>
          {tr("Làm mới")}
        </Button>
      </div>
      {!data ? (
        <div className="card flex items-center justify-center gap-2 rounded-2xl py-8 text-sm text-foreground/65">
          <CircleNotch size={20} className="animate-spin text-accent" />
          <span>{text("Đang đọc tình trạng ổ đĩa…", "Reading drive health…")}</span>
        </div>
      ) : (
        <>
          {data.disks.map((d) => (
            <DiskCard key={d.name} d={d} h={data} />
          ))}
          {!data.disks.length && (
            <div className="card rounded-2xl px-4 py-3 text-sm text-foreground/60">{tr("Không đọc được thông tin ổ cứng.")}</div>
          )}
          <div className="card rise rounded-2xl px-4 py-3">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[14px] font-bold">{tr("Dung lượng")}</h2>
              <span className="text-xs text-foreground/55">{text("Màu sắc theo mức đã dùng", "Color-coded by usage")}</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {data.vols.map((v) => {
                const usedPct = v.total > 0 ? Math.round(((v.total - v.free) / v.total) * 100) : 0;
                const freePct = 100 - usedPct;
                const danger = usedPct >= 85 || freePct < 10;
                const warn = !danger && usedPct >= 70;
                const barClass = danger
                  ? "bg-gradient-to-r from-rose-500 to-red-500"
                  : warn
                    ? "bg-gradient-to-r from-amber-400 to-orange-500"
                    : "bg-gradient-to-r from-emerald-500 to-cyan-500";
                const pctBadge = danger ? TONE_BOX.rose : warn ? TONE_BOX.amber : TONE_BOX.emerald;
                return (
                  <div key={v.root} className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-ink/[0.03]">
                    <span className="w-10 text-sm font-bold">{v.root}</span>
                    <span className={`w-12 rounded-full border px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums ${pctBadge}`}>
                      {usedPct}%
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink/[0.08]">
                      <div className={`h-full rounded-full transition-all duration-300 ${barClass}`} style={{ width: `${usedPct}%` }} />
                    </div>
                    <span
                      className={`w-52 text-right text-xs tabular-nums ${
                        danger ? "font-semibold text-bad" : warn ? "font-semibold text-warn" : "text-foreground/65"
                      }`}
                    >
                      {tr("trống")} {fmt(v.free)} / {fmt(v.total)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
