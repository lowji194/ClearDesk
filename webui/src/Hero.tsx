import { tr } from "./i18n";
import { ArrowsClockwise, Broom, CheckCircle, CircleNotch, Stop } from "@phosphor-icons/react";
import { COLORS, fmt, type Cat, type Summary } from "./api";
import Button from "./ui/Button";
import BigNum from "./ui/BigNum";
import type { Mode } from "./QuickClean";

export default function Hero(p: {
  cats: Cat[];
  sel: Set<string>;
  mode: Mode;
  status: string;
  ratio: number;
  result: Summary | null;
  selSize: number;
  onScan: () => void;
  onStop: () => void;
  onClean: () => void;
}) {
  const found = p.cats.reduce((s, c) => s + c.size, 0);
  const count = p.cats.reduce((s, c) => s + c.count, 0);
  const label = { scan: tr("Đang quét"), clean: tr("Đang dọn"), idle: tr("Đã chọn") }[p.mode];
  const busy = p.mode !== "idle";

  return (
    <section className="card rise rounded-2xl p-5">
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0">
          <BigNum label={label} bytes={p.mode === "scan" ? found : p.selSize} />
          <div className="mt-3 text-sm text-foreground/55 tabular-nums">
            {tr("Tìm thấy")} {fmt(found)} · {count.toLocaleString("en-US")} {tr("mục")}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {busy ? (
            <Button variant="primary" tone="orange" icon={<Stop size={18} weight="fill" />} onClick={p.onStop}>
              {tr("Dừng")}
            </Button>
          ) : (
            <Button variant="primary" tone="indigo" icon={<ArrowsClockwise size={18} weight="bold" />} onClick={p.onScan}>
              {tr("Quét lại")}
            </Button>
          )}
          <Button variant="primary" tone="emerald" icon={<Broom size={18} weight="fill" />} disabled={busy || !p.selSize} onClick={p.onClean}>
            {tr("Dọn dẹp")}
          </Button>
        </div>
      </div>

      <div className="mt-4 flex h-2.5 gap-[3px] overflow-hidden rounded-full bg-ink/[0.05]">
        {p.mode === "clean" ? (
          <div className="rounded-full bg-accent transition-all duration-300" style={{ width: `${p.ratio * 100}%` }} />
        ) : (
          found > 0 &&
          p.cats
            .filter((c) => c.size > 0)
            .map((c) => (
              <div
                key={c.id}
                title={`${c.name}: ${fmt(c.size)}`}
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${(c.size / found) * 100}%`,
                  minWidth: 3,
                  background: COLORS[c.group] ?? "var(--accent)",
                  opacity: p.sel.has(c.id) ? 1 : 0.22,
                }}
              />
            ))
        )}
      </div>

      {(busy || p.result || p.status) && (
      <div className="mt-3 flex h-5 items-center gap-2 text-sm text-foreground/55">
        {busy ? (
          <>
            <CircleNotch size={15} className="shrink-0 animate-spin text-accent" />
            <span className="truncate">{p.status}</span>
          </>
        ) : p.result ? (
          <>
            <CheckCircle size={17} weight="fill" className="shrink-0 text-ok" />
            <span className="truncate text-foreground/80">
              {tr("Đã giải phóng")} {fmt(p.result.freed_bytes)} {tr("· xoá")} {p.result.deleted_files.toLocaleString("en-US")} {tr("mục")}
              {p.result.skipped_files > 0 && tr(" · bỏ qua {0} mục đang dùng", p.result.skipped_files.toLocaleString("en-US"))}
            </span>
          </>
        ) : (
          <span className="truncate">{p.status}</span>
        )}
      </div>
      )}
    </section>
  );
}
