import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CaretDown, Check, MagnifyingGlass } from "@phosphor-icons/react";
import { tr } from "../i18n";

export type Option = { value: string; label: string; meta?: string };
type MenuPos = { left: number; width: number; maxHeight: number; top?: number; bottom?: number };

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
  const [pos, setPos] = useState<MenuPos>();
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
    const next: MenuPos = {
      left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)),
      width,
      maxHeight: Math.max(80, Math.min(295, upward ? above : below)),
      ...(upward ? { bottom: innerHeight - rect.top + 5 } : { top: rect.bottom + 5 }),
    };
    setPos(prev =>
      prev &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.maxHeight === next.maxHeight &&
      prev.top === next.top &&
      prev.bottom === next.bottom
        ? prev
        : next
    );
  }, [search]);

  function close(focus = false) {
    setOpen(false);
    setPos(undefined);
    setQuery("");
    if (focus) button.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!open) {
      setPos(undefined);
      return;
    }
    place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!root.current?.contains(target) && !menu.current?.contains(target)) close();
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menu.current?.contains(target)) return;
      place();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  useLayoutEffect(() => {
    if (!open || !menu.current) return;
    if (search) {
      input.current?.focus({ preventScroll: true });
      return;
    }
    const m = menu.current;
    const target =
      m.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
      m.querySelector<HTMLButtonElement>('[role="option"]');
    if (!target) return;
    const top = target.offsetTop;
    const bottom = top + target.offsetHeight;
    if (top < m.scrollTop) m.scrollTop = Math.max(0, top - 4);
    else if (bottom > m.scrollTop + m.clientHeight) m.scrollTop = bottom - m.clientHeight + 4;
    target.focus({ preventScroll: true });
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

  const portalHost = open ? (root.current?.closest(".desktop-app") ?? document.querySelector(".desktop-app") ?? document.body) : null;

  return (
    <div className={`select-root ${className}`} ref={root} onKeyDown={keys}>
      <button ref={button} type="button" disabled={disabled} aria-label={label}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => open ? close() : setOpen(true)} className="select-trigger">
        <span className="truncate">{current?.label ?? tr("Chọn")}</span>
        <CaretDown size={14} aria-hidden="true" />
      </button>
      {open && pos && portalHost && createPortal(
        <div className="select-menu" style={pos} ref={menu}>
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
        </div>,
        portalHost
      )}
    </div>
  );
}
