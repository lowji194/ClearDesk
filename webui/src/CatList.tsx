import { tr } from "./i18n";
import { CaretRight, CircleNotch, Warning } from "@phosphor-icons/react";
import { fmt, num, type Cat } from "./api";
import Checkbox from "./ui/Checkbox";
import GroupCard from "./ui/GroupCard";

export default function CatList(p: {
  cats: Cat[];
  sel: Set<string>;
  scanning: boolean;
  onToggle: (ids: string[], on: boolean) => void;
  onDetails: (c: Cat) => void;
}) {
  const groups = new Map<string, Cat[]>();
  for (const c of p.cats) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);

  return (
    <div className="flex flex-col gap-3 pb-6">
      {[...groups].map(([g, items], gi) => {
        const on = items.filter((c) => p.sel.has(c.id));
        const onSize = on.reduce((s, c) => s + c.size, 0);
        const total = items.reduce((s, c) => s + c.size, 0);
        const busy = p.scanning && items.some((c) => !c.done);
        return (
          <GroupCard
            key={g}
            group={g}
            index={gi}
            check={{
              checked: on.length === items.length,
              mixed: on.length > 0 && on.length < items.length,
              onChange: (v) => p.onToggle(items.map((c) => c.id), v),
            }}
            right={
              busy ? (
                <CircleNotch size={16} className="animate-spin text-foreground/35" />
              ) : onSize > 0 ? (
                <>
                  {onSize < total && <span className="text-xs text-foreground/35">/ {fmt(total)}</span>}
                  <span className="font-semibold text-foreground">{fmt(onSize)}</span>
                </>
              ) : (
                <span className={total ? "text-foreground/60" : "text-foreground/30"}>{fmt(total)}</span>
              )
            }
          >
            {items.map((c) => (
              <Row key={c.id} c={c} on={p.sel.has(c.id)} scanning={p.scanning} onToggle={p.onToggle} onDetails={p.onDetails} />
            ))}
          </GroupCard>
        );
      })}
    </div>
  );
}

function Row({
  c,
  on,
  scanning,
  onToggle,
  onDetails,
}: {
  c: Cat;
  on: boolean;
  scanning: boolean;
  onToggle: (ids: string[], on: boolean) => void;
  onDetails: (c: Cat) => void;
}) {
  const empty = c.done && c.size === 0 && c.count === 0;
  return (
    <div className="flex items-center gap-3 rounded-xl py-2 pr-2 pl-[52px] transition-colors hover:bg-ink/[0.04]">
      <Checkbox checked={on} onChange={(v) => onToggle([c.id], v)} className="flex-1">
        <span className={`truncate ${empty ? "text-foreground/40" : "text-foreground/85"}`}>{tr(c.name)}</span>
      </Checkbox>
      {c.error && (
        <span title={tr(c.error)}>
          <Warning size={18} weight="fill" className="text-warn" />
        </span>
      )}
      <div className="flex w-36 items-baseline justify-end gap-2 tabular-nums">
        {!c.done && scanning ? (
          <CircleNotch size={16} className="animate-spin text-foreground/35" />
        ) : (
          <>
            {c.count > 0 && <span className="text-xs text-foreground/35">{num(c.count)}</span>}
            <span className={c.size > 0 ? "font-medium text-foreground/85" : "text-foreground/30"}>{fmt(c.size)}</span>
          </>
        )}
      </div>
      <button
        type="button"
        disabled={!c.items}
        onClick={() => onDetails(c)}
        title={tr("Chi tiết")}
        className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-foreground/50 transition-colors enabled:hover:bg-ink/8 enabled:hover:text-foreground disabled:cursor-default disabled:opacity-20"
      >
        <CaretRight size={16} weight="bold" />
      </button>
    </div>
  );
}
