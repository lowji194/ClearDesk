import { detailText, tr } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { markBusy } from "./busy";
import { ArrowsClockwise, Broom, CircleNotch, MagnifyingGlass, Stop, Trash, TreeStructure } from "@phosphor-icons/react";
import { api, fmt, listen, topLevel, type Dir, type Drive, type Group, type Row, type ScanDone, type Sel } from "./api";
import { confirmAction } from "./ui/confirm";
import Button from "./ui/Button";
import Checkbox from "./ui/Checkbox";
import Select from "./ui/Select";
import { DeepView, TreeView } from "./DiskRows";

type Mode = "deep" | "tree";
const under = (p: string, d: string) => p === d || p.startsWith(d + "\\") || p.startsWith(d + "/");

export default function Disk({ mode, driveRequest }: { mode: Mode; driveRequest?: { root: string } }) {
  const appliedDrive = useRef<typeof driveRequest>(undefined);
  const [drives, setDrives] = useState<Drive[]>([]);
  const [root, setRoot] = useState("");
  const [os, setOs] = useState({ win: false, admin: false });
  const [fast, setFast] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"" | "scan" | "delete">("");
  const [status, setStatus] = useState("");
  const [info, setInfo] = useState<ScanDone | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [dir, setDir] = useState<Dir | null>(null);
  const [big, setBig] = useState<Row[]>([]);
  const [manual, setManual] = useState(false);
  const [view, setView] = useState<"dir" | "big">("dir");
  const [sel, setSel] = useState<Record<Mode, Sel>>({ deep: {}, tree: {} });

  useEffect(() => {
    api.drives().then((d) => {
      setDrives(d);
      setRoot((d.find((x) => x.sys) ?? d[0])?.root ?? "");
    });
    api.fast_info().then((o) => {
      setOs(o);
      setFast(o.admin);
    });
    return listen((e) => e.t === "disk" && setStatus(e.text));
  }, []);

  useEffect(() => {
    if (!driveRequest || appliedDrive.current === driveRequest || busy || !drives.length) return;
    appliedDrive.current = driveRequest;
    if (driveRequest.root === root || !drives.some(drive => drive.root === driveRequest.root)) return;
    setRoot(driveRequest.root);
    setInfo(null);
    setStatus("");
    setView("dir");
    setManual(false);
  }, [driveRequest, drives, busy, root]);

  const reload = async (path: string) => {
    const [g, d, b] = await Promise.allSettled([api.disk_sugg(), api.disk_dir(path), api.disk_big()]);
    setGroups(g.status === "fulfilled" ? g.value : []);
    setDir(d.status === "fulfilled" ? d.value : null);
    setBig(b.status === "fulfilled" ? b.value : []);
    return [g, d, b].some(result => result.status === "rejected");
  };

  const scan = async () => {
    if (busy) return api.disk_cancel();
    setBusy("scan");
    const m = mode;
    markBusy(m, true);
    setInfo(null);
    setStatus(tr("Đang quét..."));
    try {
      const r = await api.disk_scan(root, fast && os.win);
      if (!r) return setStatus(tr("Đã dừng."));
      setSel({ deep: r.sel, tree: {} });
      const partial = await reload(r.root);
      setInfo(r);
      setStatus(partial ? tr("Một phần kết quả chưa tải được. Hãy phân tích lại.") :
        tr("{0} trong {1}s · đọc được {2} / đã dùng {3}", r.stopped ? tr("Đã dừng") : "Xong", Math.round(r.secs), fmt(r.scanned), fmt(r.used)));
    } catch {
      setStatus(tr("Không phân tích được ổ này. Hãy thử lại hoặc tắt chế độ tăng tốc."));
    } finally {
      setBusy("");
      markBusy(m, false);
    }
  };

  const toggleFast = async (v: boolean) => {
    if (!v || os.admin) return setFast(v);
    setAsking(true);
    setStatus(tr("Đang chờ cấp quyền admin..."));
    const ok = await api.elevate();
    setAsking(false);
    setOs((o) => ({ ...o, admin: ok }));
    setFast(ok);
    setStatus(ok ? tr("Đã bật tăng tốc.") : tr("Chưa được cấp quyền admin, vẫn quét cách thường."));
  };

  const cur = sel[mode];
  const eff = topLevel(Object.keys(cur));
  const effSize = eff.reduce((s, p) => s + cur[p], 0);
  const put = (rows: Row[], on: boolean) =>
    setSel((s) => {
      const n = { ...s[mode] };
      for (const r of rows) if (on) n[r.path] = r.size;
      else delete n[r.path];
      return { ...s, [mode]: n };
    });

  const del = async () => {
    const ok = await confirmAction({
      title: tr("Xoá vĩnh viễn {0}?", fmt(effSize)),
      danger: true,
      ok: tr("Xoá vĩnh viễn"),
      require: "ok",
      body: (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-foreground/60">{eff.length} {tr("mục, không vào Thùng rác, không khôi phục được.")}</p>
          <ul className="flex flex-col gap-1.5">
            {eff.slice(0, 8).map((p) => (
              <li key={p} className="flex gap-3">
                <span className="flex-1 truncate text-foreground/80" title={p}>
                  {p}
                </span>
                <span className="tabular-nums text-foreground/60">{fmt(cur[p])}</span>
              </li>
            ))}
          </ul>
          {eff.length > 8 && <p className="text-foreground/45">{tr("và")} {eff.length - 8} {tr("mục khác")}</p>}
        </div>
      ),
    });
    if (!ok) return;
    setBusy("delete");
    const m = mode;
    markBusy(m, true);
    try {
      const { done, failed, stopped } = await api.disk_delete(eff, mode === "tree");
      const freed = done.reduce((s, p) => s + (cur[p] ?? 0), 0);
      const gone = (p: string) => failed.includes(p) || done.some((d) => under(p, d));
      const keep = (m: Sel) => Object.fromEntries(Object.entries(m).filter(([p]) => !gone(p)));
      setSel((s) => ({ deep: keep(s.deep), tree: keep(s.tree) }));
      setStatus(
        (stopped ? tr("Đã dừng. ") : "") +
          tr("Đã xoá {0} mục, giải phóng {1}.", done.length, fmt(freed)) +
          (failed.length && !stopped ? tr(" Còn sót {0} mục đang mở hoặc bị khoá.", failed.length) : ""),
      );
      await reload(dir?.path ?? info!.root);
      api.drives().then(setDrives);
    } catch {
      setStatus(tr("Không hoàn tất được thao tác xóa. Hãy phân tích lại trước khi thử lại."));
    } finally {
      setBusy("");
      markBusy(m, false);
    }
  };

  const drive = drives.find((d) => d.root === root);
  const can = groups.reduce((s, g) => s + g.can, 0);
  const deep = mode === "deep";
  const scanControls = (
    <div className="disk-controls">
      <Select
        className="disk-drive-select"
        value={root}
        onChange={(value) => { setRoot(value); setInfo(null); setStatus(""); setView("dir"); setManual(false); }}
        disabled={!!busy}
        options={drives.map((d) => ({ value: d.root, label: d.root, meta: tr("trống {0}", fmt(d.free)) }))}
      />
      <Button
        variant="primary"
        tone={busy ? "orange" : deep ? "violet" : "cyan"}
        disabled={!root}
        icon={busy ? <Stop size={16} weight="fill" /> : info ? <ArrowsClockwise size={16} /> :
          deep ? <Broom size={16} /> : <MagnifyingGlass size={16} />}
        onClick={scan}
      >
        {busy ? tr("Dừng") : deep ? (info ? tr("Quét rác lại") : tr("Quét tìm tệp rác")) :
          (info ? tr("Cập nhật cây thư mục") : tr("Phân tích dung lượng"))}
      </Button>
    </div>
  );
  const scanStatus = (status || os.win) && (
    <div className="disk-status">
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {(busy || asking) && <CircleNotch size={15} className="shrink-0 animate-spin text-accent" />}
        <span role="status">{detailText(status)}</span>
      </span>
      {os.win && <Checkbox checked={fast} onChange={toggleFast} disabled={!!busy || asking}>
        <span className="text-sm text-foreground/75">{tr("Quét nhanh (quyền quản trị)")}</span>
      </Checkbox>}
    </div>
  );

  return (
    <div className="app-page disk-page">
      {deep ? (
        <section className="ui-card disk-clean-panel" aria-labelledby="deep-title">
          <div className="disk-panel-top">
            <div>
              <h1 id="deep-title" className="ui-heading">{tr("Dọn chuyên sâu")}</h1>
              <p className="ui-muted">{tr("Tìm tệp và thư mục có thể dọn. Xem từng nhóm trước khi chọn xóa.")}</p>
            </div>
            {scanControls}
          </div>
          {info && <div className="disk-clean-metrics">
            <div><span>{tr("Gợi ý có thể dọn")}</span><strong>{fmt(can)}</strong></div>
            <div><span>{tr("Đã chọn để xóa")}</span><strong>{fmt(effSize)}</strong></div>
            <div><span>{tr("Nhóm kết quả")}</span><strong>{groups.length}</strong></div>
          </div>}
          {scanStatus}
        </section>
      ) : (
        <section className="ui-card disk-tree-panel" aria-labelledby="tree-title">
          <header className="disk-panel-top">
            <span className="tool-icon"><TreeStructure size={20} aria-hidden="true" /></span>
            <div className="flex-1">
              <h1 id="tree-title" className="ui-heading">{tr("Cây thư mục")}</h1>
              <p className="ui-muted">{tr("Duyệt thư mục con và tệp lớn để biết ổ đĩa đang dùng dung lượng vào đâu.")}</p>
            </div>
          </header>
          <div className="disk-tree-toolbar">
            {scanControls}
            {drive && <span className="ui-muted tabular-nums">{tr("Còn trống")} {fmt(drive.free)} / {fmt(drive.total)}</span>}
          </div>
          {scanStatus}
          {info && <div className="disk-tree-options">
            <span>{tr("Đã đọc")} <strong>{fmt(info.scanned)}</strong></span>
            <Checkbox checked={manual} disabled={!!busy} onChange={(value) => {
              setManual(value);
              if (!value) setSel(current => ({ ...current, tree: {} }));
            }}>{tr("Cho phép chọn để xóa thủ công")}</Checkbox>
          </div>}
        </section>
      )}

      {info &&
        (mode === "deep" ? (
          <DeepView groups={groups} sel={cur} put={put} />
        ) : (
          <TreeView
            manual={manual}
            view={view}
            setView={setView}
            dir={dir}
            big={big}
            sel={cur}
            put={put}
            onDir={(p) => api.disk_dir(p).then(setDir).catch(() => setStatus(tr("Không mở được thư mục này.")))}
          />
        ))}

      {info && (deep || manual) && (
        <div className="sticky bottom-5 z-10">
          <div className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-bar/85 px-5 py-3 shadow-[var(--shadow-float)] backdrop-blur-xl">
            <span className="flex-1 text-sm text-foreground/70">
              {eff.length ? (
                <>
                  {tr("Đã chọn")} {eff.length} {tr("mục ·")} <b className="text-foreground">{fmt(effSize)}</b>
                </>
              ) : (
                tr("Tích vào mục muốn xoá")
              )}
            </span>
            <Button variant="secondary" tone="slate" disabled={!eff.length} onClick={() => setSel((s) => ({ ...s, [mode]: {} }))}>
              {tr("Bỏ chọn")}
            </Button>
            {busy === "delete" ? (
              <Button variant="primary" tone="orange" icon={<Stop size={18} weight="fill" />} onClick={() => api.disk_cancel()}>
                {tr("Dừng")}
              </Button>
            ) : (
              <Button
                variant="danger"
                tone="rose"
                disabled={!eff.length || !!busy}
                icon={<Trash size={18} weight="fill" />}
                onClick={del}
              >
                {tr("Xoá")} {eff.length ? fmt(effSize) : ""}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
