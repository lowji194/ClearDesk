import { tr } from "../i18n";
import { useState, type ReactNode } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { COLORS } from "../api";
import { groupIcon } from "./icons";
import Checkbox from "./Checkbox";

export default function GroupCard({
  group,
  right,
  check,
  children,
  index = 0,
}: {
  group: string;
  right: ReactNode;
  check?: { checked: boolean; mixed: boolean; onChange: (v: boolean) => void };
  children: ReactNode;
  index?: number;
}) {
  const [open, setOpen] = useState(false);
  const I = groupIcon(group);
  return (
    <section className="card rise overflow-hidden rounded-2xl" style={{ animationDelay: `${index * 40}ms` }}>
      <div className="flex items-center gap-2 px-3 transition-colors hover:bg-ink/[0.03]">
        {check && <Checkbox {...check} />}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md px-1 py-2.5 text-left">
          <I size={18} weight="fill" className="shrink-0" aria-hidden="true"
            style={{ color: COLORS[group] ?? "var(--accent)" }} />
          <span className="flex-1 truncate text-sm font-semibold">{tr(group)}</span>
          <span className="flex items-baseline gap-2 tabular-nums">{right}</span>
          <CaretDown size={14} weight="bold" aria-hidden="true"
            className={`shrink-0 text-foreground/60 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && <div className="rise border-t border-ink/6 p-1.5">{children}</div>}
    </section>
  );
}
