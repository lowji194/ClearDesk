import { detailText, text, tr } from "./i18n";
import { useEffect, useMemo, useState } from "react";
import { markBusy } from "./busy";
import { api, COLORS, fmt, listen, type Cat, type Summary } from "./api";
import { confirmAction } from "./ui/confirm";
import Button from "./ui/Button";
import Checkbox from "./ui/Checkbox";
import Hero from "./Hero";
import CatList from "./CatList";
import Details from "./Details";

export type Mode = "idle" | "scan" | "clean";
type Filter = "all" | "nonempty" | "selected";

export default function QuickClean() {
  const [cats, setCats] = useState<Cat[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<Mode>("idle");
  const [filter, setFilter] = useState<Filter>("all");
  const [status, setStatus] = useState("");
  const [ratio, setRatio] = useState(0);
  const [result, setResult] = useState<Summary | null>(null);
  const [details, setDetails] = useState<Cat | null>(null);
  const [docker, setDocker] = useState(false);

  const defaults = (cs: Cat[]) => new Set(cs.filter((c) => c.def).map((c) => c.id));

  const scan = async (keepResult = false) => {
    if (!keepResult) setResult(null);
    setMode("scan");
    setStatus(tr("Đang quét..."));
    setCats((cs) => cs.map((c) => ({ ...c, done: false })));
    const stopped = await api.scan();
    setMode("idle");
    setStatus(stopped ? tr("Đã dừng quét.") : "");
  };

  useEffect(() => {
    const off = listen((e) => {
      if (e.t === "cat") setCats((cs) => cs.map((c) => (c.id === e.cat.id ? e.cat : c)));
      else if (e.t === "status") setStatus(e.text);
      else if (e.t === "progress") {
        setRatio(e.ratio);
        setStatus(e.text);
      }
    });
    api.docker().then(setDocker);
    api.rules().then((cs) => {
      setCats(cs);
      setSel(defaults(cs));
      scan();
    });
    return off;
  }, []);

  useEffect(() => markBusy("quick", mode !== "idle"), [mode]);

  const chosen = useMemo(() => cats.filter((c) => sel.has(c.id) && (c.size > 0 || c.count > 0)), [cats, sel]);
  const selSize = chosen.reduce((s, c) => s + c.size, 0);
  const allOn = cats.length > 0 && cats.every((c) => sel.has(c.id));

  const visibleCats = useMemo(() => {
    if (filter === "nonempty") return cats.filter((c) => !c.done || c.size > 0 || c.count > 0);
    if (filter === "selected") return cats.filter((c) => sel.has(c.id));
    return cats;
  }, [cats, sel, filter]);

  const toggle = (ids: string[], on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      for (const id of ids)
        if (on) n.add(id);
        else n.delete(id);
      return n;
    });

  const clean = async () => {
    const ok = await confirmAction({
      title: tr("Xoá vĩnh viễn {0}?", fmt(selSize)),
      danger: true,
      ok: tr("Xoá"),
      body: (
        <ul className="flex flex-col gap-2 text-sm">
          {chosen.map((c) => (
            <li key={c.id} className="flex items-center gap-2.5">
              <span className="size-2 shrink-0 rounded-full" style={{ background: COLORS[c.group] }} />
              <span className="flex-1 truncate text-foreground/75">{tr(c.name)}</span>
              <span className="tabular-nums text-foreground/90">{fmt(c.size)}</span>
            </li>
          ))}
        </ul>
      ),
    });
    if (!ok) return;
    setMode("clean");
    setRatio(0);
    setStatus(tr("Đang dọn..."));
    setResult(await api.clean(chosen.map((c) => c.id)));
    scan(true);
  };

  const compactDocker = async () => {
    const ok = await confirmAction({
      title: tr("Thu nhỏ ổ ảo Docker?"),
      body: tr("Docker Desktop và WSL sẽ bị tắt trong lúc thu nhỏ."),
      ok: tr("Thu nhỏ"),
    });
    if (ok) api.docker_compact();
  };

  return (
    <div className="app-page flex flex-col gap-3">
      <Hero
        cats={cats}
        sel={sel}
        mode={mode}
        status={detailText(status)}
        ratio={ratio}
        result={result}
        selSize={selSize}
        onScan={() => scan()}
        onStop={() => api.cancel()}
        onClean={clean}
      />
      <div className="ui-card flex flex-wrap items-center justify-between gap-2.5">
        <Checkbox checked={allOn} onChange={(v) => setSel(v ? new Set(cats.map((c) => c.id)) : new Set())}>
          <span className="font-medium">{tr("Chọn tất cả")}</span>
        </Checkbox>
        <div className="flex flex-wrap items-center gap-2">
          <div className="filter-pills" data-tone="teal" role="group" aria-label={text("Lọc danh mục", "Filter categories")}>
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              {text("Tất cả", "All")}
            </button>
            <button type="button" aria-pressed={filter === "nonempty"} onClick={() => setFilter("nonempty")}>
              {text("Có dữ liệu", "With data")}
            </button>
            <button type="button" aria-pressed={filter === "selected"} onClick={() => setFilter("selected")}>
              {text("Đã chọn", "Selected")}
            </button>
          </div>
          {docker && (
            <Button variant="secondary" tone="cyan" onClick={compactDocker}>
              {tr("Thu nhỏ Docker")}
            </Button>
          )}
          <Button variant="secondary" tone="violet" onClick={() => setSel(defaults(cats))}>
            {tr("Mặc định")}
          </Button>
        </div>
      </div>
      <CatList cats={visibleCats} sel={sel} scanning={mode === "scan"} onToggle={toggle} onDetails={setDetails} />
      {details && <Details cat={details} onClose={() => setDetails(null)} />}
    </div>
  );
}
