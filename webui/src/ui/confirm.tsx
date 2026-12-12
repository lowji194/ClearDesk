import { tr } from "../i18n";
import { useState, type ReactNode } from "react";
import { Warning } from "@phosphor-icons/react";
import Button from "./Button";
import Modal from "./Modal";

type Opts = { title: string; body?: ReactNode; ok?: string; danger?: boolean; require?: string };
type Open = Opts & { done: (v: boolean) => void };

let show: (o: Open | null) => void = () => {};

export function confirmAction(o: Opts) {
  return new Promise<boolean>((done) => show({ ...o, done }));
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

export function ConfirmHost() {
  const [o, setO] = useState<Open | null>(null);
  const [typed, setTyped] = useState("");
  show = (x) => {
    setTyped("");
    setO(x);
  };
  if (!o) return null;
  const close = (v: boolean) => {
    setO(null);
    o.done(v);
  };
  const ready = !o.require || plain(typed) === plain(o.require);
  return (
    <Modal onClose={() => close(false)}>
      <div className="flex items-start gap-3">
        {o.danger && <Warning size={26} weight="fill" className="mt-0.5 shrink-0 text-bad" />}
        <h2 className="text-lg font-semibold tracking-tight">{o.title}</h2>
      </div>
      {o.body && <div className="mt-4 min-h-0 overflow-y-auto">{o.body}</div>}
      {o.require && (
        <label className="mt-5 block text-sm text-foreground/60">
          {tr("Gõ \"")}{o.require}{tr("\" để xác nhận")}
          <input
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ready && close(true)}
            className="mt-2 h-10 w-full rounded-xl border border-line bg-field px-3.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
        </label>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" tone="slate" onClick={() => close(false)}>
          {tr("Huỷ")}
        </Button>
        <Button
          variant={o.danger ? "danger" : "primary"}
          tone={o.danger ? "rose" : "emerald"}
          disabled={!ready}
          onClick={() => close(true)}
          autoFocus={!o.require}
        >
          {o.ok ?? tr("Đồng ý")}
        </Button>
      </div>
    </Modal>
  );
}
