import { useSyncExternalStore } from "react";

const on = new Set<string>();
const subs = new Set<() => void>();
let snap = "";

export function markBusy(key: string, v: boolean) {
  if (v) on.add(key);
  else on.delete(key);
  snap = [...on].join(",");
  subs.forEach((f) => f());
}

export const useBusy = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => snap,
  );
