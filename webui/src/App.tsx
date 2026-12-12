import { getLanguage, setLanguage, tr } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive, Broom, ChartPieSlice, CircleNotch, HardDrives, House,
  Moon, Power, SquaresFour, Sun, TreeStructure, Wrench, type Icon,
} from "@phosphor-icons/react";
import { api, type Health as HealthData } from "./api";
import QuickClean from "./QuickClean";
import Disk from "./Disk";
import Apps from "./Apps";
import Health from "./Health";
import Donate from "./Donate";
import LicenseModal from "./LicenseModal";
import Maintenance from "./Maintenance";
import Startup from "./Startup";
import Backup from "./Backup";
import Dashboard from "./Dashboard";
import { useBusy } from "./busy";
import { ConfirmHost } from "./ui/confirm";
import "./bento-theme.css";
import "./shell.css";

export type Page = "home" | "quick" | "deep" | "tree" | "apps" | "cleanup" | "startup" | "backup" | "health";
const GROUPS: { name: string; links: [Page, string, Icon][] }[] = [
  { name: "Tổng quan", links: [["home", "Tổng quan", House]] },
  { name: "Dọn dẹp & ổ đĩa", links: [
    ["quick", "Dọn nhanh", Broom], ["deep", "Dọn chuyên sâu", ChartPieSlice],
    ["tree", "Cây thư mục", TreeStructure], ["cleanup", "Dọn dẹp Windows", Wrench],
    ["health", "Tình trạng ổ đĩa", HardDrives],
  ] },
  { name: "Ứng dụng & sao lưu", links: [
    ["apps", "Ứng dụng đã cài", SquaresFour], ["startup", "Ứng dụng khởi động", Power],
    ["backup", "Sao lưu AI", Archive],
  ] },
];

export default function App() {
  const [language, setUiLanguage] = useState(getLanguage);
  const languageWrite = useRef<Promise<void> | null>(null);
  const [driveRequest, setDriveRequest] = useState<{ root: string }>();
  const [page, setPage] = useState<Page>("home");
  const [seen, setSeen] = useState<Set<Page>>(new Set(["home"]));
  const [theme, setTheme] = useState("");
  const [healthData, setHealthData] = useState<HealthData | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const busy = useBusy().split(",");
  const pick = (value: string) => {
    document.documentElement.dataset.theme = value;
    setTheme(value);
  };

  const refreshHealth = useCallback(() => {
    setHealthLoading(true);
    api.health()
      .then((data) => setHealthData(data))
      .catch(() => {})
      .finally(() => setHealthLoading(false));
  }, []);

  useEffect(() => {
    api.theme().then(pick).catch(() => {});
    api.language().then(value => {
      if (languageWrite.current) return;
      setLanguage(value);
      setUiLanguage(value);
    }).catch(() => {});
    refreshHealth();
  }, [refreshHealth]);

  const go = (next: Page) => {
    setPage(next);
    setSeen(current => new Set(current).add(next));
  };
  const pane = (name: Page, element: React.ReactNode, show = page === name) =>
    <div className="workspace-pane" hidden={!show}>{element}</div>;
  const disk = page === "deep" || page === "tree";
  const activeItem = GROUPS.flatMap(group => group.links).find(([key]) => key === page);
  const title = activeItem?.[1];
  const ActiveIcon = activeItem?.[2];

  return (
    <div data-ui-style="macos-pastel-glass" className="desktop-app" data-page={page}>
      <div className="ui-shell desktop-shell">
        <aside className="ui-nav desktop-nav">
          <div className="window-bar">
            <div className="traffic-lights" role="group" aria-label={tr("Điều khiển cửa sổ")}>
              <button
                type="button"
                className="traffic-btn is-close"
                aria-label={tr("Đóng cửa sổ")}
                title={tr("Đóng cửa sổ")}
                onClick={() => api.window_action("close").catch(() => {})}
              >
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3.5 3.5l5 5M8.5 3.5l-5 5" />
                </svg>
              </button>
              <button
                type="button"
                className="traffic-btn is-min"
                aria-label={tr("Thu nhỏ cửa sổ")}
                title={tr("Thu nhỏ cửa sổ")}
                onClick={() => api.window_action("minimize").catch(() => {})}
              >
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2.75 6h6.5" />
                </svg>
              </button>
              <button
                type="button"
                className="traffic-btn is-max"
                aria-label={tr("Phóng to cửa sổ")}
                title={tr("Phóng to cửa sổ")}
                onClick={() => api.window_action("maximize").catch(() => {})}
              >
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3.3 8.7L8.7 3.3M5.4 3.3H8.7V6.6M6.6 8.7H3.3V5.4" />
                </svg>
              </button>
            </div>
            <div
              className="window-drag pywebview-drag-region"
              onDoubleClick={() => api.window_action("maximize").catch(() => {})}
            />
          </div>
          <button type="button" className="desktop-brand" onClick={() => go("home")}>
            <img className="brand-icon" src="./app-brand.png" width="32" height="32" alt="" />
            <span>ClearDesk</span>
          </button>
          <nav className="desktop-links" aria-label={tr("Công cụ")}>
            {GROUPS.map(group => <div className="nav-group" key={group.name}>
              {group.links.length > 1 && <div className="nav-group-name">{tr(group.name)}</div>}
              {group.links.map(([key, name, IconComponent]) =>
                <button type="button" key={key} className="nav-item" aria-current={page === key ? "page" : undefined}
                  onClick={() => go(key)}>
                  <IconComponent size={18} aria-hidden="true" weight={page === key ? "fill" : "regular"} />
                  <span>{tr(name)}</span>
                  {busy.includes(key) && page !== key && <CircleNotch className="ml-auto animate-spin" size={15} aria-label={tr("Đang xử lý")} />}
                </button>)}
            </div>)}
          </nav>
          <div className="desktop-footer">
            <Donate />
            <LicenseModal />
          </div>
        </aside>
        <main className="desktop-main">
          <header className="desktop-topbar">
            <div className="topbar-title-group">
              {ActiveIcon && <ActiveIcon size={18} weight="duotone" className="text-[var(--tool-color,var(--ui-primary))]" aria-hidden="true" />}
              <span>{tr(title ?? "")}</span>
            </div>
            <div
              className="topbar-drag pywebview-drag-region"
              onDoubleClick={() => api.window_action("maximize").catch(() => {})}
            />
            <div className="topbar-controls">
              <button className="language-picker" type="button" role="switch"
                aria-label="English / Tiếng Việt" aria-checked={language === "en"}
                onClick={() => {
                  const next = language === "en" ? "vi" : "en";
                  setLanguage(next);
                  setUiLanguage(next);
                  languageWrite.current = (languageWrite.current ?? Promise.resolve())
                    .then(() => api.language(next)).then(() => {}, () => {});
                }}>
                <span aria-hidden="true">VI</span><span aria-hidden="true">EN</span>
              </button>
              <div className="theme-picker" aria-label={tr("Giao diện")}>
                {([["light", tr("Sáng"), Sun], ["dark", tr("Tối"), Moon]] as const).map(([value, label, ThemeIcon]) =>
                  <button type="button" key={value} aria-label={label} aria-pressed={theme === value}
                    onClick={() => api.theme(value).then(pick)}><ThemeIcon size={17} aria-hidden="true" /></button>)}
              </div>
            </div>
          </header>
          <div className="desktop-content">
            {pane("home", <Dashboard open={go} openDrive={root => { setDriveRequest({ root }); go("tree"); }} />)}
            {seen.has("quick") && pane("quick", <QuickClean />)}
            {(seen.has("deep") || seen.has("tree")) && pane("deep", <Disk mode={page === "tree" ? "tree" : "deep"} driveRequest={driveRequest} />, disk)}
            {seen.has("apps") && pane("apps", <Apps />)}
            {seen.has("cleanup") && pane("cleanup", <Maintenance />)}
            {seen.has("startup") && pane("startup", <Startup />)}
            {seen.has("backup") && pane("backup", <Backup />)}
            {pane("health", <Health data={healthData} loading={healthLoading} onRefresh={refreshHealth} />)}
          </div>
        </main>
      </div>
      <ConfirmHost />
    </div>
  );
}
