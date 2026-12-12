import { tr } from "./i18n";
import { useEffect, useState } from "react";
import { Folder, LinkBreak, ListMagnifyingGlass } from "@phosphor-icons/react";
import { api, type CleanupKind } from "./api";
import CleanupWorkspace from "./CleanupWorkspace";

const categories = [
  ["shortcut", "Shortcut mồ côi", LinkBreak],
  ["empty", "Thư mục trống", Folder],
  ["registry", "Registry ứng dụng", ListMagnifyingGlass],
] as const;

export default function Maintenance() {
  const [win, setWin] = useState<boolean>();
  const [kind, setKind] = useState<CleanupKind>("shortcut");
  const [seen, setSeen] = useState<CleanupKind[]>(["shortcut"]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.fast_info().then(info => setWin(info.win)).catch(() => setWin(false)); }, []);
  return (
    <div className="app-page space-y-4">
      <header className="ui-card space-y-3">
        <h1 className="ui-heading">{tr("Dọn dẹp Windows")}</h1>
        {win === false ? <p>{tr("Tính năng này dành cho Windows.")}</p> : (
          <div className="filter-pills" data-tone="amber" aria-label={tr("Công cụ dọn dẹp")}>
            {categories.map(([id, text, Icon]) => (
              <button key={id} type="button" aria-pressed={kind === id} disabled={busy}
                className="inline-flex items-center gap-2"
                onClick={() => { setKind(id); setSeen(current => current.includes(id) ? current : [...current, id]); }}>
                <Icon size={16} aria-hidden="true" />{tr(text)}
              </button>
            ))}
          </div>
        )}
      </header>
      {win === true && seen.map(id => <div key={id} hidden={kind !== id}>
        <CleanupWorkspace kind={id} onBusy={setBusy} />
      </div>)}
    </div>
  );
}
