import { text, tr } from "./i18n";
import { useEffect, useState, type CSSProperties } from "react";
import { Archive, ArrowRight, Broom, ChartPieSlice, HardDrive, HardDrives, Power, SquaresFour, TreeStructure, Wrench } from "@phosphor-icons/react";
import { api, fmt, type Drive } from "./api";
import type { Page } from "./App";
import Button from "./ui/Button";

const tools = [
  ["quick", "Dọn nhanh", "Tệp tạm, cache và rác hệ thống.", Broom],
  ["deep", "Dọn chuyên sâu", "Tìm tệp có thể dọn theo nhóm.", ChartPieSlice],
  ["tree", "Cây thư mục", "Duyệt thư mục và tệp lớn.", TreeStructure],
  ["cleanup", "Dọn dẹp Windows", "Shortcut mồ côi, thư mục trống và Registry.", Wrench],
  ["startup", "Ứng dụng khởi động", "Bật, tắt hoặc xóa mục tự chạy khi đăng nhập.", Power],
  ["apps", "Ứng dụng đã cài", "Xem ứng dụng ít dùng và mở trình gỡ cài đặt.", SquaresFour],
  ["health", "Tình trạng ổ đĩa", "Kiểm tra dung lượng và tình trạng ổ đĩa.", HardDrives],
  ["backup", "Sao lưu AI", "Cấu hình và lên lịch sao lưu Codex, Antigravity.", Archive],
] as const;

export default function Dashboard({ open, openDrive }: {
  open: (page: Page) => void; openDrive: (root: string) => void;
}) {
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { api.drives().then(setDrives).catch(() => setError(true)); }, []);
  const [selectedRoot, setSelectedRoot] = useState("");
  const drive = drives?.find(item => item.root === selectedRoot) ?? drives?.find(item => item.sys) ?? drives?.[0];
  const total = Math.max(0, drive?.total ?? 0);
  const free = Math.max(0, Math.min(total, drive?.free ?? 0));
  const used = total - free;
  const percent = total > 0 ? 100 * used / total : 0;
  const freePercent = total > 0 ? 100 - percent : 100;
  const roundedPercent = total > 0 ? `${Math.round(percent)}%` : "—";

  return (
    <div className="app-page">
      <header className="ui-card dashboard-heading">
        <div>
          <h1 className="ui-heading">{tr("Tổng quan máy tính")}</h1>
          <p className="ui-muted">{tr("Dung lượng ổ đĩa và các công cụ trên máy.")}</p>
        </div>
        <div className="dashboard-quick-actions">
          <Button variant="primary" icon={<Broom size={16} weight="fill" />} onClick={() => open("quick")}>
            {text("Quét dọn nhanh", "Quick Clean")}
          </Button>
          <Button variant="secondary" icon={<HardDrives size={16} />} onClick={() => open("health")}>
            {tr("Tình trạng ổ đĩa")}
          </Button>
        </div>
      </header>
      <div className="dashboard-grid">
        <section className="ui-card drive-feature" aria-labelledby="storage-title">
          <div className="drive-heading">
            <div className="drive-heading-left">
              <div className="tool-icon"><HardDrive size={21} aria-hidden="true" /></div>
              <h2 id="storage-title">{tr("Dung lượng ổ đĩa")}</h2>
            </div>
            {drive && total > 0 && freePercent < 15 && (
              <span className="ui-badge" data-tone="warning">
                {text("Sắp đầy", "Low space")}
              </span>
            )}
          </div>
          {drive ? <>
            <div className="drive-picker" role="group" aria-label={text("Chọn ổ đĩa", "Select drive")}>
              {drives?.map(item => <button type="button" key={item.root} aria-pressed={drive.root === item.root}
                title={item.sys ? tr("Ổ hệ thống") : item.root}
                aria-label={item.sys ? `${tr("Ổ hệ thống")} ${item.root}` : item.root}
                onClick={() => setSelectedRoot(item.root)}>
                {item.root}
              </button>)}
            </div>
            <div className="drive-chart-row">
              <div className="drive-donut" style={{ "--drive-used": `${percent}%` } as CSSProperties}
                data-available={total > 0} aria-hidden="true">
                <div className="drive-donut-center">
                  <strong>{roundedPercent}</strong>
                  <span>{tr("Đã dùng")}</span>
                </div>
              </div>
              <dl className="drive-breakdown">
                <div><dt><i className="drive-dot is-used" />{tr("Đã dùng")}</dt><dd>{total > 0 ? fmt(used) : "—"}</dd></div>
                <div><dt><i className="drive-dot is-free" />{tr("Còn trống")}</dt><dd>{total > 0 ? fmt(free) : "—"}</dd></div>
                <div className="drive-total"><dt>{tr("Tổng")}</dt><dd>{total > 0 ? fmt(total) : "—"}</dd></div>
              </dl>
            </div>
          </> : <p role="status">{error ? tr("Không đọc được dung lượng ổ.") : drives ? tr("Không tìm thấy ổ đĩa.") : tr("Đang đọc dung lượng…")}</p>}
          <button type="button" className="desk-button" data-variant="secondary"
            onClick={() => drive ? openDrive(drive.root) : open("tree")}>
            {tr("Mở cây thư mục")} <ArrowRight size={15} aria-hidden="true" />
          </button>
        </section>
        <div className="dashboard-tools">
        {tools.map(([page, name, description, ToolIcon]) => <button
          type="button" className={`ui-card tool-card tool-${page}`} key={page} onClick={() => open(page)}>
          <span className="tool-icon"><ToolIcon size={20} weight="duotone" aria-hidden="true" /></span>
          <strong>{tr(name)}</strong>
          <span className="ui-muted">{tr(description)}</span>
          <ArrowRight className="tool-arrow" size={16} aria-hidden="true" />
        </button>)}
        </div>
      </div>
    </div>
  );
}
