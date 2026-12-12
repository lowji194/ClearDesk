import { detailText, text as i18nText, tr } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { EyeSlash, Folder, HardDrive, MagnifyingGlass, Stop, Trash } from "@phosphor-icons/react";
import { api, listen, type CleanupKind, type CleanupRow, type CleanupScope, type CleanupStats } from "./api";
import Button from "./ui/Button";
import Modal from "./ui/Modal";
import { confirmAction } from "./ui/confirm";
import "./shortcut-cleanup.css";

const SIZE = 100;
const texts = {
  shortcut: { label: "Shortcut mồ côi", first: "Vị trí shortcut", second: "Đích bị thiếu",
    scan: "Quét shortcut", remove: "Chuyển vào Thùng rác",
    confirm: (n: number) => tr("Đưa {0} shortcut vào Thùng rác?", n),
    description: "App kiểm tra lại đích của từng shortcut trước khi chuyển vào Thùng rác." },
  empty: { label: "Thư mục trống", first: "Đường dẫn thư mục", second: "Tình trạng",
    scan: "Quét thư mục trống", remove: "Xóa thư mục trống",
    confirm: (n: number) => tr("Xóa {0} thư mục trống?", n),
    description: "Windows chỉ xóa thư mục còn trống. Thư mục hệ thống và thư mục đã thay đổi sẽ được bỏ qua." },
  registry: { label: "Registry ứng dụng", first: "Khóa Registry", second: "Đường dẫn cài đặt bị thiếu",
    scan: "Quét Registry", remove: "Sao lưu và xóa",
    confirm: (n: number) => tr("Sao lưu và xóa {0} mục gỡ ứng dụng?", n),
    description: "App sẽ xuất tệp .reg cho từng khóa đủ điều kiện trước khi xóa. Mục chỉ để đối chiếu được giữ lại." },
} satisfies Record<CleanupKind, object>;

export default function CleanupWorkspace({ kind, onBusy }: { kind: CleanupKind; onBusy: (busy: boolean) => void }) {
  const text = texts[kind];
  const [scopes, setScopes] = useState<CleanupScope[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [rows, setRows] = useState<CleanupRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [stats, setStats] = useState<CleanupStats | null>(null);
  const [location, setLocation] = useState("");
  const [activity, setActivity] = useState<"" | "scan" | "stop" | "action">("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [backups, setBackups] = useState<string[]>([]);
  const [ignored, setIgnored] = useState<string[] | null>(null);
  const [filterQuery, setFilterQuery] = useState("");
  const [page, setPage] = useState(0);
  const all = useRef<HTMLInputElement>(null);
  const count = new Intl.NumberFormat("vi-VN");

  useEffect(() => {
    api.cleanup_scopes(kind).then(items => {
      setScopes(items);
      setLocations(kind === "registry" ? items.map(item => item.id) : items.some(item => item.id === "default") ? ["default"] : []);
    }).catch(() => setError(tr("Không đọc được phạm vi quét.")));
    return listen(event => {
      if (event.t === "cleanup" && event.kind === kind) {
        setStats(event);
        setLocation(event.path);
      }
    });
  }, [kind]);

  useEffect(() => {
    if (all.current) all.current.indeterminate = selected.size > 0 && selected.size < rows.length;
  }, [selected, rows]);

  function busy(state: typeof activity) {
    setActivity(state);
    onBusy(!!state);
  }

  async function scan() {
    busy("scan");
    setMessage("");
    setError("");
    setStats(null);
    setBackups([]);
    setLocation("");
    setRows([]);
    setSelected(new Set());
    setPage(0);
    try {
      const result = await api.cleanup_scan(kind, locations);
      setRows(result.rows);
      setStats(result);
      setMessage(result.stopped ? tr("Đã dừng. Bảng giữ các kết quả đã kiểm tra.") : tr("Đã quét xong."));
    } catch { setError(tr("Không hoàn tất được lượt quét. Hãy thử lại.")); }
    finally { setLocation(""); busy(""); }
  }

  async function stop() {
    busy("stop");
    try { await api.cleanup_cancel(); }
    catch { busy("scan"); setError(tr("Không gửi được lệnh dừng.")); }
  }

  async function showIgnored() {
    try { setIgnored(await api.cleanup_ignored(kind)); }
    catch { setError(tr("Không đọc được danh sách bỏ qua.")); }
  }

  async function action(operation: "clean" | "ignore" | "restore", paths: string[]) {
    if (operation === "clean" && !await confirmAction({
      title: text.confirm(paths.length), ok: tr(text.remove), danger: kind !== "shortcut",
      body: <p>{tr(text.description)}</p>,
    })) return;

    busy("action");
    setMessage("");
    setError("");
    try {
      const { done, failed, backups: exported } = await api.cleanup_action(kind, operation, paths);
      if (exported?.length) setBackups(exported);
      const removed = new Set(done);
      setRows(current => current.filter(row => !removed.has(row.path)));
      setSelected(current => new Set([...current].filter(path => !removed.has(path))));
      if (operation === "restore") setIgnored(await api.cleanup_ignored(kind));
      setPage(0);
      setMessage(operation === "ignore" ? tr("Đã bỏ qua {0} mục.", done.length) :
        operation === "restore" ? tr("Mục này sẽ được kiểm tra trong lần quét sau.") :
          kind === "shortcut" ? tr("Đã chuyển {0} shortcut vào Thùng rác.", done.length) : tr("Đã xóa {0} mục.", done.length));
      if (failed.length) setError(tr("Có {0} mục đã thay đổi hoặc Windows không cho phép xử lý.", failed.length));
    } catch { setError(tr("Không thực hiện được thao tác. Hãy quét lại.")); }
    finally { busy(""); }
  }

  const term = filterQuery.trim().toLocaleLowerCase("vi");
  const filteredRows = term
    ? rows.filter(row => row.path.toLocaleLowerCase("vi").includes(term) || row.target.toLocaleLowerCase("vi").includes(term))
    : rows;
  const removable = rows.filter(row => row.removable !== false && selected.has(row.path)).map(row => row.path);
  return (
    <section className="ui-card shortcut-workspace" aria-label={tr(text.label)}>
      <div className="shortcut-layout">
        <fieldset disabled={!!activity} className="shortcut-scopes">
          <legend>{kind === "registry" ? tr("Nhánh kiểm tra") : tr("Vị trí quét")}</legend>
          {scopes.map(({ id, name, detail }) => {
            const Icon = id === "default" ? Folder : HardDrive;
            return <label key={id} className="shortcut-scope" title={tr(detail)}>
              <input type="checkbox" checked={locations.includes(id)} onChange={event =>
                setLocations(current => event.target.checked ? [...current, id] : current.filter(item => item !== id))} />
              <Icon size={17} aria-hidden="true" />
              <span>{detailText(name)}</span>
            </label>;
          })}
        </fieldset>

        <div className="shortcut-results">
          <div className="shortcut-results-heading">
            <h2>{tr("Kết quả quét")}</h2>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
              {!!rows.length && (
                <input
                  type="search"
                  className="ui-input shortcut-filter-input"
                  aria-label={i18nText("Lọc kết quả quét", "Filter scan results")}
                  placeholder={i18nText("Lọc theo đường dẫn…", "Filter by path…")}
                  value={filterQuery}
                  onChange={event => { setFilterQuery(event.target.value); setPage(0); }}
                />
              )}
              <Button variant="secondary" tone="violet" disabled={!!activity} icon={<EyeSlash size={16} />} onClick={showIgnored}>{tr("Danh sách bỏ qua")}</Button>
            </div>
          </div>
          <div className="shortcut-table-wrap" tabIndex={0} aria-label={tr("Bảng {0}", tr(text.label))}>
            <table className="shortcut-table">
              <thead><tr>
                <th scope="col"><input type="checkbox" ref={all} aria-label={tr("Chọn tất cả kết quả")}
                  checked={rows.length > 0 && selected.size === rows.length}
                  disabled={!!activity || !rows.length}
                  onChange={event => setSelected(new Set(event.target.checked ? rows.map(row => row.path) : []))} /></th>
                <th scope="col">{tr(text.first)}</th><th scope="col">{tr(text.second)}</th>
              </tr></thead>
              <tbody>
                {filteredRows.slice(page * SIZE, (page + 1) * SIZE).map(row => <tr key={row.path}>
                  <td><input type="checkbox" aria-label={tr("Chọn {0}", row.path)} disabled={!!activity}
                    checked={selected.has(row.path)} onChange={event => setSelected(current => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(row.path); else next.delete(row.path);
                      return next;
                    })} /></td>
                  <td title={row.path}>{row.path}</td><td title={tr(row.target)}>{tr(row.target)}
                    {row.removable === false && <span className="cleanup-review" title={tr("Chỉ để đối chiếu")}>{tr("Chỉ đối chiếu")}</span>}</td>
                </tr>)}
                {!filteredRows.length && <tr><td colSpan={3} className="shortcut-empty">
                  {activity === "scan" || activity === "stop" ? tr("Đang kiểm tra…") :
                    rows.length ? i18nText("Không có kết quả khớp bộ lọc.", "No results match the filter.") :
                      stats ? tr("Không có kết quả trong phạm vi đã kiểm tra.") :
                        tr("Chọn phạm vi rồi bắt đầu quét.")}
                </td></tr>}
              </tbody>
            </table>
          </div>
          {filteredRows.length > SIZE && <div className="shortcut-pagination">
            <Button variant="secondary" tone="indigo" disabled={!page || !!activity} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</Button>
            <span>{page + 1} / {Math.ceil(filteredRows.length / SIZE)}</span>
            <Button variant="secondary" tone="indigo" disabled={(page + 1) * SIZE >= filteredRows.length || !!activity} onClick={() => setPage(page + 1)}>Trang sau</Button>
          </div>}
        </div>
      </div>
      <div className="shortcut-actions">
        {activity === "scan" || activity === "stop" ?
          <Button variant="primary" tone="orange" disabled={activity === "stop"} icon={<Stop size={16} />} onClick={stop}>
            {activity === "stop" ? tr("Đang dừng…") : tr("Dừng quét")}
          </Button> :
          <Button variant="primary" tone="blue" disabled={!locations.length || !!activity} icon={<MagnifyingGlass size={16} />} onClick={scan}>{tr(text.scan)}</Button>}
        <span className="shortcut-selection ui-muted">{count.format(rows.length)} {tr("kết quả · Đã chọn")} {count.format(selected.size)}</span>
        <Button variant="secondary" tone="amber" disabled={!selected.size || !!activity}
          onClick={() => action("ignore", [...selected])}>{tr("Bỏ qua mục đã chọn")}</Button>
        <Button variant="danger" tone="rose" disabled={!removable.length || !!activity} icon={<Trash size={16} />}
          onClick={() => action("clean", removable)}>{tr(text.remove)}</Button>
      </div>
      <div className="shortcut-status" role="status">
        <span>{activity === "scan" ? tr("Đang quét…") : message}</span>
        {stats && <span>{kind === "shortcut" && tr("{0} thư mục · ", count.format(stats.folders))}{count.format(stats.checked)} {kind === "shortcut" ? "shortcut" : kind === "empty" ? tr("thư mục") : tr("khóa")} {tr("đã kiểm tra ·")} {count.format(stats.skipped)} {tr("mục không đọc được")}</span>}
        {location && <span className="shortcut-current" title={location}>{location}</span>}
      </div>
      {!!backups.length && <details className="cleanup-backups">
        <summary>{backups.length} {tr("tệp Registry đã sao lưu")}</summary>
        <ul>{backups.map(path => <li key={path}>{path}</li>)}</ul>
      </details>}
      {error && <p className="shortcut-error" role="alert">{error}</p>}
      {ignored && <Modal wide onClose={() => setIgnored(null)}>
        <h2 className="ui-heading">{tr("Danh sách bỏ qua")}</h2>
        {!ignored.length && <p className="ui-muted">{tr("Danh sách bỏ qua đang trống.")}</p>}
        <ul className="shortcut-ignore-list">
          {ignored.map(path => <li key={path}><span>{path}</span>
            <Button variant="secondary" tone="teal" disabled={!!activity} onClick={() => action("restore", [path])}>{tr("Quét lại mục này lần sau")}</Button>
          </li>)}
        </ul>
      </Modal>}
    </section>
  );
}
