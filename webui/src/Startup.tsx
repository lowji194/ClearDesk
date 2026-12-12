import { tr } from "./i18n";
import { useEffect, useState } from "react";
import { AppWindow, ArrowsClockwise, Power, Trash } from "@phosphor-icons/react";
import { api, type StartupItem } from "./api";
import Button from "./ui/Button";
import { confirmAction } from "./ui/confirm";

export default function Startup() {
  const [items, setItems] = useState<StartupItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const load = async () => {
    const info = await api.fast_info();
    if (!info.win) throw new Error(tr("Công cụ này dành cho Windows."));
    setItems(await api.startup_list());
  };

  async function refresh() {
    setBusy(true);
    setError(false);
    setMessage("");
    try { await load(); }
    catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : tr("Không tải được danh sách khởi động."));
    } finally { setBusy(false); }
  }

  useEffect(() => { refresh(); }, []);

  async function change(item: StartupItem, action: "enable" | "disable" | "delete") {
    if (action === "delete") {
      const ok = await confirmAction({
        title: tr("Xóa mục khởi động {0}?", item.name), ok: tr("Xóa mục khởi động"), danger: true,
        body: <p>{tr("Ứng dụng vẫn được cài trên máy. Chỉ mục tự chạy khi đăng nhập sẽ bị xóa.")}</p>,
      });
      if (!ok) return;
    }
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      const result = await api.startup_change(item.id, action);
      if (!result.ok) throw new Error(result.error);
      await load();
      setMessage(action === "delete" ? tr("Đã xóa mục khởi động.") :
        action === "enable" ? tr("Đã bật khởi động cùng Windows.") : tr("Đã tắt khởi động cùng Windows."));
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : tr("Không đổi được mục khởi động."));
    } finally { setBusy(false); }
  }

  const term = query.trim().toLocaleLowerCase("vi");
  const visible = items?.filter(item => item.name.toLocaleLowerCase("vi").includes(term));
  return (
    <section className="app-page space-y-4">
      <header className="ui-card">
        <h1 className="ui-heading">{tr("Ứng dụng khởi động")}</h1>
        <div className="ui-toolbar">
          <input type="search" aria-label={tr("Tìm ứng dụng khởi động")} placeholder={tr("Tìm ứng dụng")}
            className="ui-input" value={query} onChange={event => setQuery(event.target.value)} />
          <Button variant="primary" tone="cyan" icon={<ArrowsClockwise size={18} />} disabled={busy} onClick={refresh}>{tr("Làm mới")}</Button>
        </div>
        <p role="status" className={error ? "text-[var(--bad)]" : "ui-muted"}>
          {busy ? tr("Đang đọc mục khởi động…") : tr(message) || (visible ? tr("{0} mục", visible.length) : "")}
        </p>
      </header>
      {!!visible?.length && <ul className="ui-card startup-list">
        {visible.map(item => (
          <li key={item.id}>
            <div className="startup-icon">
              {item.icon ? <img src={item.icon} width="28" height="28" alt="" /> : <AppWindow size={22} aria-hidden="true" />}
            </div>
            <div className="startup-name">
              <div className="font-semibold">{item.name}</div>
              <div className="ui-muted text-xs break-all" title={item.command}>{item.command}</div>
              <div className="ui-muted text-xs">{item.scope === "user" ? tr("Người dùng hiện tại") : tr("Mọi người dùng")}</div>
            </div>
            <span className="ui-badge" data-tone={item.enabled === null ? "unknown" : item.enabled ? "success" : "neutral"}>
              {item.enabled === null ? tr("Chưa rõ") : item.enabled ? tr("Đang bật") : tr("Đang tắt")}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" tone={item.enabled ? "amber" : "emerald"} icon={<Power size={17} />} disabled={busy || !item.canToggle}
                onClick={() => change(item, item.enabled ? "disable" : "enable")}>{item.enabled ? tr("Tắt") : tr("Bật")}</Button>
              <Button variant="secondary" tone="rose" icon={<Trash size={17} />} disabled={busy || !item.canDelete}
                onClick={() => change(item, "delete")}>{tr("Xóa")}</Button>
            </div>
          </li>
        ))}
      </ul>}
    </section>
  );
}
