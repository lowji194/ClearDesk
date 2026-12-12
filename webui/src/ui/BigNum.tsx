import { useEffect, useRef, useState } from "react";
import { fmt } from "../api";

function useTween(v: number) {
  const [x, setX] = useState(v);
  const cur = useRef(v);
  useEffect(() => {
    const a = cur.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.max(0, Math.min(1, (t - t0) / 500)); // khung đầu có thể sớm hơn t0 → âm
      cur.current = a + (v - a) * (1 - (1 - k) ** 3);
      setX(cur.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return x;
}

export default function BigNum({ label, bytes }: { label: string; bytes: number }) {
  const [n, unit] = fmt(Math.round(useTween(bytes))).split(" ");
  return (
    <div className="min-w-0">
      <div className="text-sm font-medium text-foreground/55">{label}</div>
      <div className="mt-1 flex items-baseline gap-2 leading-none font-semibold tracking-tight tabular-nums">
        <span className="text-[26px]">{n}</span>
        <span className="text-sm text-foreground/65">{unit}</span>
      </div>
    </div>
  );
}
