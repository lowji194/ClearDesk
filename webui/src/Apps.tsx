import { detailText, text, tr } from "./i18n";
import { useEffect, useMemo, useState } from "react";
import { AppWindow, ArrowsClockwise, CircleNotch } from "@phosphor-icons/react";
import { api, fmt, type App } from "./api";
import { confirmAction } from "./ui/confirm";
import BigNum from "./ui/BigNum";
import Button from "./ui/Button";

const ago = (t: number | null) =>
  t
    ? tr("Mở lần cuối {0} ({1} ngày)", new Date(t * 1000).toLocaleDateString(document.documentElement.lang === "en" ? "en-GB" : "vi-VN"), Math.floor((Date.now() / 1000 - t) / 86400))
    : tr("Chưa thấy mở");

export default function Apps() {
  const [list, setList] = useState<App[] | null>(null);
  const [msg, setMsg] = useState("");
  const [icons, setIcons] = useState<string[]>([]);
  const [win, setWin] = useState(true);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"size" | "oldest">("size");

  const load = () => {
    setList(null);
    setIcons([]);
    api.apps_list().then((l) => {
      setList(l);
      api.app_icons().then(setIcons);
    });
  };
  useEffect(() => {
    load();
    api.fast_info().then((o) => setWin(o.win));
  }, []);

  const remove = async (a: App) => {
    const ok = await confirmAction({
      title: tr("Gỡ {0}?", a.name),
      ok: win ? tr("Gỡ cài đặt") : tr("Chuyển vào Thùng rác"),
      body: (
        <p className="text-sm text-foreground/60">
          {win
            ? tr("ClearDesk sẽ mở trình gỡ cài đặt của chính app này. Làm theo hướng dẫn trong đó.")
            : tr("Chuyển app vào Thùng rác. Dữ liệu của app trong ~/Library vẫn giữ.")}
        </p>
      ),
    });
    if (!ok) return;
    const r = await api.apps_uninstall(a.i);
    setMsg(r.msg);
    if (r.reload) load();
  };

  const total = list?.reduce((s, a) => s + a.size, 0) ?? 0;
  const visible = useMemo(() => {
    if (!list) return null;
    const term = query.trim().toLocaleLowerCase("vi");
    const filtered = term ? list.filter((a) => a.name.toLocaleLowerCase("vi").includes(term)) : [...list];
    return filtered.sort((a, b) =>
      sortBy === "size"
        ? b.size - a.size
        : (a.last ?? Number.MAX_SAFE_INTEGER) - (b.last ?? Number.MAX_SAFE_INTEGER),
    );
  }, [list, query, sortBy]);

  return (
    <div className="app-page flex flex-col gap-3">
      <section className="card rounded-2xl p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <BigNum label={tr("App lâu không dùng")} bytes={total} />
            <div className="mt-2.5 text-sm text-foreground/60 tabular-nums">
              {list ? tr("{0} app trên 60 ngày chưa mở", list.length) : tr("Đang đọc danh sách app...")}
            </div>
          </div>
          <Button variant="primary" tone="cyan" icon={<ArrowsClockwise size={17} weight="bold" />} disabled={!list} onClick={load}>
            {tr("Làm mới")}
          </Button>
        </div>
        <div className="ui-toolbar mb-0">
          <input
            type="search"
            className="ui-input min-w-[200px] flex-1"
            aria-label={tr("Tìm ứng dụng")}
            placeholder={tr("Tìm ứng dụng")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="filter-pills" role="group" aria-label={text("Sắp xếp", "Sort")}>
            <button type="button" aria-pressed={sortBy === "size"} onClick={() => setSortBy("size")}>
              {text("Dung lượng lớn", "Largest first")}
            </button>
            <button type="button" aria-pressed={sortBy === "oldest"} onClick={() => setSortBy("oldest")}>
              {text("Lâu chưa mở", "Least recently used")}
            </button>
          </div>
        </div>
        {msg && <div className="mt-3 text-sm text-foreground/75">{detailText(msg)}</div>}
      </section>

      {!visible ? (
        <CircleNotch size={22} className="mx-auto my-6 animate-spin text-accent" />
      ) : !visible.length ? (
        <div className="card rounded-2xl px-5 py-4 text-foreground/55">{tr("Không thấy app nào lâu không dùng.")}</div>
      ) : (
        <div className="card rise flex flex-col rounded-2xl p-1.5">
          {visible.map((a) => (
            <div key={a.i} className="flex items-center gap-4 rounded-xl px-4 py-2.5 transition-colors hover:bg-ink/[0.04]">
              {icons[a.i] ? (
                <img src={icons[a.i]} alt="" className="pop size-8 shrink-0" />
              ) : (
                <AppWindow size={32} weight="fill" className="shrink-0 text-foreground/20" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{a.name}</div>
                <div className="truncate text-xs text-foreground/50">{ago(a.last)}</div>
              </div>
              <span className="w-24 text-right font-medium tabular-nums">{a.size ? fmt(a.size) : "—"}</span>
              <Button variant="secondary" tone="rose" onClick={() => remove(a)}>
                {tr("Gỡ")}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
