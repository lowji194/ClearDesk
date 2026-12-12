import { detailText, tr } from "./i18n";
import { useEffect, useState } from "react";
import { ArrowsClockwise, CircleNotch, ShieldCheck, Warning } from "@phosphor-icons/react";
import { api, fmt, num, type Disk, type Health as H } from "./api";
import Button from "./ui/Button";

const LEVEL = {
  ok: ["Tốt", "#34d399"],
  warn: ["Cảnh báo", "#fbbf24"],
  bad: ["Nên thay ổ", "#ef4444"],
  unknown: ["Không rõ", "#6e6e6e"],
} as const;

function DiskCard({ d, h, asking, onElevate }: { d: Disk; h: H; asking: boolean; onElevate: () => void }) {
  const [text, color] = LEVEL[d.level];
  const kind = [d.media && d.media !== "Unspecified" ? d.media : tr("Không rõ loại"), d.bus, fmt(d.size)].filter(Boolean).join(" · ");
  const stats: [string, string][] = [];
  if (d.pct !== null) stats.push([tr("Sức khoẻ"), `${d.pct}%`]);
  if (d.temp !== null) stats.push([tr("Nhiệt độ") + (d.temp_max ? tr(" · cao nhất {0}°C", d.temp_max) : ""), `${d.temp}°C`]);
  if (d.hours !== null) stats.push([tr("Giờ chạy"), num(d.hours)]);
  if (d.smart) stats.push([tr("Lỗi đọc/ghi"), String((d.read_err ?? 0) + (d.write_err ?? 0))]);
  const note =
    h.os === "darwin"
      ? tr("macOS chỉ cho biết ổ còn tốt hay đang hỏng.")
      : h.admin
        ? tr("Ổ này không cung cấp % sức khoẻ, nhiệt độ.")
        : tr("% sức khoẻ, nhiệt độ, lỗi đọc/ghi cần quyền admin.");

  return (
    <section className="card rise rounded-2xl p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="truncate text-[17px] font-semibold tracking-tight">{d.name}</div>
          <div className="mt-1 text-sm text-foreground/50">{kind}</div>
        </div>
        <span className="shrink-0 rounded-full px-3 py-1 text-sm font-semibold text-black" style={{ background: color }}>
          {tr(text)}
          {d.pct !== null && ` ${d.pct}%`}
        </span>
      </div>
      {d.smart ? (
        <div className="mt-5 grid gap-3" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-ink/[0.04] px-4 py-3.5">
              <div className="text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
              <div className="mt-1 truncate text-xs text-foreground/50">{label}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-between gap-4 text-sm text-foreground/50">
          <span>{note}</span>
          {h.os === "win32" && !h.admin && (
            <Button variant="primary" tone="amber" loading={asking} icon={<ShieldCheck size={18} weight="fill" />} onClick={onElevate}>
              {tr("Cấp quyền admin")}
            </Button>
          )}
        </div>
      )}
      {d.issues.length > 0 && (
        <div className="mt-4 flex items-start gap-2 text-sm font-medium" style={{ color }}>
          <Warning size={18} weight="fill" className="mt-px shrink-0" />
          {d.issues.map(detailText).join(" · ")}
        </div>
      )}
    </section>
  );
}

export default function Health() {
  const [h, setH] = useState<H | null>(null);
  const [asking, setAsking] = useState(false);
  const elevate = async () => {
    setAsking(true);
    const ok = await api.elevate();
    setAsking(false);
    if (ok) load();
  };
  const load = () => {
    setH(null);
    api.health().then(setH);
  };
  useEffect(load, []);

  return (
    <div className="app-page flex flex-col gap-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[15px] font-semibold">{tr("Ổ cứng")}</h2>
        <Button variant="primary" tone="teal" icon={<ArrowsClockwise size={18} weight="bold" />} disabled={!h} onClick={load}>
          {tr("Làm mới")}
        </Button>
      </div>
      {!h ? (
        <CircleNotch size={22} className="mx-auto my-6 animate-spin text-accent" />
      ) : (
        <>
          {h.disks.map((d) => (
            <DiskCard key={d.name} d={d} h={h} asking={asking} onElevate={elevate} />
          ))}
          {!h.disks.length && <div className="card rounded-2xl px-5 py-4 text-foreground/50">{tr("Không đọc được thông tin ổ cứng.")}</div>}
          <h2 className="mt-3 px-1 text-[15px] font-semibold">{tr("Dung lượng")}</h2>
          <div className="card rise flex flex-col gap-1 rounded-2xl p-2">
            {h.vols.map((v) => {
              const low = v.free < v.total * 0.1;
              return (
                <div key={v.root} className="flex items-center gap-4 rounded-xl px-3 py-3">
                  <span className="w-12 font-semibold">{v.root}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink/[0.06]">
                    <div
                      className={`h-full rounded-full ${low ? "bg-red-500" : "bg-accent"}`}
                      style={{ width: `${((v.total - v.free) / v.total) * 100}%` }}
                    />
                  </div>
                  <span className={`w-64 text-right text-sm tabular-nums ${low ? "font-medium text-bad" : "text-foreground/55"}`}>
                    {tr("trống")} {fmt(v.free)} / {fmt(v.total)}
                    {low && tr(" · còn {0}%", Math.floor((v.free * 100) / v.total))}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
