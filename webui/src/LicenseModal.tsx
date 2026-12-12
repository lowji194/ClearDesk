import { useEffect, useState } from "react";
import { Check, CircleNotch, Copy, FileText, X } from "@phosphor-icons/react";
import { api, type LicenseInfo } from "./api";
import { text, tr } from "./i18n";
import Modal from "./ui/Modal";
import Button from "./ui/Button";

const STACK_SUMMARY = [
  "Python 3 & pywebview (BSD-3-Clause)",
  "React & React DOM (MIT)",
  "Tailwind CSS & Vite (MIT)",
  "Phosphor Icons (MIT)",
  "Google Sans Flex (SIL Open Font License 1.1)",
  "psutil, send2trash & Windows API wrappers",
];

export default function LicenseModal() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"license" | "notices">("license");
  const [info, setInfo] = useState<LicenseInfo | null>(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || info) return;
    setError(false);
    api
      .license_info()
      .then(setInfo)
      .catch(() => setError(true));
  }, [open, info]);

  const activeText =
    tab === "license"
      ? info?.license || ""
      : info?.notices || STACK_SUMMARY.join("\n");

  const copyText = () => {
    if (!activeText) return;
    navigator.clipboard
      .writeText(activeText)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  return (
    <>
      <button
        type="button"
        className="nav-item license-link"
        onClick={() => {
          setCopied(false);
          setOpen(true);
        }}
      >
        <FileText size={16} aria-hidden="true" />
        <span>{tr("Giấy phép & Bản quyền")}</span>
      </button>

      {open && (
        <Modal wide onClose={() => setOpen(false)}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {text("ClearDesk · Giấy phép & Bản quyền", "ClearDesk · License & Attribution")}
                </h2>
                {info?.version && (
                  <span className="ui-badge" data-tone="info">
                    v{info.version}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-foreground/65">
                {text(
                  "ClearDesk được phát triển và tùy biến giao diện/chức năng dựa trên nền tảng Kleaner.",
                  "ClearDesk is built and customized with its own interface and tools based on Kleaner.",
                )}
              </p>
            </div>
            <button
              type="button"
              aria-label={tr("Đóng")}
              onClick={() => setOpen(false)}
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground/60 transition-colors hover:bg-ink/8 hover:text-foreground"
            >
              <X size={18} weight="bold" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="filter-pills" data-tone="teal" role="tablist" aria-label={text("Mục giấy phép", "License tabs")}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "license"}
                aria-pressed={tab === "license"}
                onClick={() => setTab("license")}
              >
                {text("Giấy phép nền tảng (LICENSE)", "Base License (LICENSE)")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "notices"}
                aria-pressed={tab === "notices"}
                onClick={() => setTab("notices")}
              >
                {text("Thành phần nguồn mở", "Open-Source Notices")}
              </button>
            </div>

            <Button variant="primary" tone={copied ? "emerald" : "violet"} disabled={!activeText} onClick={copyText}>
              {copied ? (
                <>
                  <Check size={15} weight="bold" className="text-ok" aria-hidden="true" />
                  {text("Đã sao chép", "Copied")}
                </>
              ) : (
                <>
                  <Copy size={15} aria-hidden="true" />
                  {text("Sao chép", "Copy")}
                </>
              )}
            </Button>
          </div>

          <div className="mt-3 min-h-[260px] flex-1 overflow-y-auto rounded-xl border border-line bg-field p-4">
            {!info && !error ? (
              <div className="flex h-48 items-center justify-center">
                <CircleNotch size={22} className="animate-spin text-accent" />
              </div>
            ) : error ? (
              <p className="text-sm text-bad">
                {text(
                  "Không đọc được nội dung giấy phép.",
                  "Unable to load license information.",
                )}
              </p>
            ) : (
              <pre className="m-0 select-text whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed text-foreground/85">
                {activeText ||
                  text(
                    "Không tìm thấy tệp giấy phép đính kèm.",
                    "No license text found.",
                  )}
              </pre>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
