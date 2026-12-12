import { tr } from "./i18n";
import { useEffect, useState } from "react";
import { ArrowCircleUp } from "@phosphor-icons/react";
import { api, listen } from "./api";
import Button from "./ui/Button";

export default function Update() {
  const [ver, setVer] = useState<string | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.update_check().then(setVer);
    return listen((e) => e.t === "update" && setRatio(e.ratio));
  }, []);
  if (!ver) return null;

  const go = async () => {
    setErr("");
    setRatio(0);
    const e = await api.update_install();
    if (e) {
      setErr(e);
      setRatio(null);
    }
  };

  return (
    <div className="card rounded-2xl p-3">
      <div className="flex items-center gap-2 px-1 text-sm font-semibold">
        <ArrowCircleUp size={20} weight="fill" className="text-accent" />
        {tr("Bản mới")} {ver}
      </div>
      {ratio === null ? (
        <Button className="mt-3 w-full" onClick={go}>
          {tr("Cập nhật")}
        </Button>
      ) : (
        <div className="mt-3 flex h-10 items-center gap-3 px-1">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/8">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${ratio * 100}%` }} />
          </div>
          <span className="text-xs tabular-nums text-foreground/60">{Math.round(ratio * 100)}%</span>
        </div>
      )}
      {err && <div className="mt-2 px-1 text-xs text-bad">{err}</div>}
    </div>
  );
}
