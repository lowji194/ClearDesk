import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { CaretDown, Check, MagnifyingGlass } from "@phosphor-icons/react";
import { tr } from "../i18n";

export type Option = { value: string; label: string; meta?: string };

const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/gi, "d").replace(/\s+/g, "").toLowerCase();

export default function Select({ value, onChange, options, disabled = false, className = "", label, searchable }: {
  value: string; onChange: (value: string) => void; options: Option[]; disabled?: boolean;
  className?: string; label?: string; searchable?: boolean;
}) {
  const id = useId();
  const search = searchable ?? options.length > 6;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<{ left: number; width: number; maxHeight: number; top?: number; bottom?: number }>();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const current = options.find(option => option.value === value);
  const list = options.filter(option => !query || normalize(option.label).includes(normalize(query)));

  const place = useCallback(() => {
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    const below = innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const upward = below < 240 && above > below;
    const width = Math.min(innerWidth - 16, Math.max(rect.width, search ? 180 : 84));
    setPos({ left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)), width,
      maxHeight: Math.max(80, Math.min(295, upward ? above : below)),
      ...(upward ? { bottom: innerHeight - rect.top + 5 } : { top: rect.bottom + 5 }) });
  }, [search]);

  function close(focus = false) {
    setOpen(false);
    setQuery("");
    if (focus) button.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    place();
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  useLayoutEffect(() => {
    if (open && menu.current) {
      if (search) input.current?.focus();
      else (menu.current.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
        menu.current.querySelector<HTMLButtonElement>('[role="option"]'))?.focus();
    }
  }, [open, !!pos, search]);

  function choose(value: string) {
    onChange(value);
    close(true);
  }

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      event.stopPropagation(); event.preventDefault(); close(true);
      return;
    }
    if (event.key === "Tab" && open) { close(); return; }
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    if (event.target === input.current && (event.key === "Home" || event.key === "End")) return;
    event.preventDefault();
    if (!open) { setOpen(true); return; }
    const choices = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])];
    const focused = choices.findIndex(option => option === document.activeElement);
    const active = focused < 0 && event.target !== input.current ? list.findIndex(option => option.value === value) : focused;
    const next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 :
      event.key === "ArrowDown" ? Math.min(choices.length - 1, active + 1) : Math.max(0, active < 0 ? choices.length - 1 : active - 1);
    choices[next]?.focus();
  }

  return (
    <div className={`select-root ${className}`} ref={root} onKeyDown={keys}>
      <button ref={button} type="button" disabled={disabled} aria-label={label}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => open ? close() : setOpen(true)} className="select-trigger">
        <span className="truncate">{current?.label ?? tr("Chọn")}</span>
        <CaretDown size={14} aria-hidden="true" />
      </button>
      {open && pos && <div className="select-menu" style={pos} ref={menu}>
        {search && <label className="select-search"><MagnifyingGlass size={15} aria-hidden="true" />
          <input ref={input} value={query} onChange={event => setQuery(event.target.value)} aria-label={tr("Tìm")}
            placeholder={tr("Tìm")} onKeyDown={event => { if (event.key === "Enter" && list[0]) choose(list[0].value); }} />
        </label>}
        <div role="listbox" id={id} aria-label={label}>
          {list.map(option => <button key={option.value} type="button" role="option" tabIndex={-1}
            aria-selected={option.value === value} onClick={() => choose(option.value)} className="select-option">
            <span className="truncate">{option.label}</span>
            {option.meta && <small>{option.meta}</small>}
            {option.value === value && <Check size={15} aria-hidden="true" />}
          </button>)}
        </div>
        {!list.length && <p className="select-empty">{tr("Không có kết quả")}</p>}
      </div>}
    </div>
  );
}
