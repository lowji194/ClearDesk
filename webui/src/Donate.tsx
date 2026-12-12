import { text, tr } from "./i18n";
import { useState } from "react";
import { ArrowSquareOut, Check, Copy, HandHeart, QrCode, X } from "@phosphor-icons/react";
import Modal from "./ui/Modal";
import Button from "./ui/Button";
import { api } from "./api";

const BANK_ID = "ICB";
const BANK_ACC = "0963159294";
const BANK_OWNER = "NGUYỄN THẾ LỢI";
const TRANSFER_NOTE = "Ung ho ClearDesk";

const methods = [
  { label: "VietinBank · Nguyễn Thế Lợi", value: BANK_ACC },
  { label: "PayPal", value: "theloi194@gmail.com" },
  { label: "USDT · BNB Smart Chain (BEP20)", value: "0x51b43240b2f863a4c3697c710819814c8b39b158" },
];

const AMOUNTS = [
  { value: 0, labelVi: "Tuỳ ý", labelEn: "Custom" },
  { value: 20000, labelVi: "20k", labelEn: "20k" },
  { value: 50000, labelVi: "50k", labelEn: "50k" },
  { value: 100000, labelVi: "100k", labelEn: "100k" },
  { value: 500000, labelVi: "500k", labelEn: "500k" },
] as const;

export default function Donate() {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<number>(0);
  const [copiedValue, setCopiedValue] = useState("");
  const [message, setMessage] = useState("");
  const [qrFailed, setQrFailed] = useState(false);

  const qrUrl = `https://img.vietqr.io/image/${BANK_ID}-${BANK_ACC}-qr_only.png?${
    amount > 0 ? `amount=${amount}&` : ""
  }addInfo=${encodeURIComponent(TRANSFER_NOTE)}`;

  const copy = (value: string) => {
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopiedValue(value);
        setMessage(tr("Đã sao chép."));
        setTimeout(() => setCopiedValue((cur) => (cur === value ? "" : cur)), 1500);
      })
      .catch(() => setMessage(tr("Không sao chép được. Hãy chọn và sao chép nội dung trực tiếp.")));
  };

  return (
    <>
      <button
        type="button"
        className="nav-item donate-nav-btn"
        onClick={() => {
          setMessage("");
          setQrFailed(false);
          setOpen(true);
        }}
      >
        <HandHeart size={18} weight="fill" className="donate-nav-icon" aria-hidden="true" />
        <span>{tr("Ủng hộ TheLoi")}</span>
      </button>
      {open && (
        <Modal wide onClose={() => setOpen(false)}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">{tr("Ủng hộ TheLoi")}</h2>
              <p className="mt-0.5 text-xs text-foreground/60">
                {text(
                  "Cảm ơn bạn đã sử dụng ClearDesk. Quét mã QR bên phải hoặc sao chép thông tin bên dưới.",
                  "Thank you for using ClearDesk. Scan the QR code on the right or copy an account below.",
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

          <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1.2fr)_230px]">
            <div className="flex min-w-0 flex-col justify-between gap-4">
              <ul className="divide-y divide-line rounded-xl border border-line bg-field/60 px-3.5">
                {methods.map((method) => {
                  const isCopied = copiedValue === method.value;
                  return (
                    <li key={method.label} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold">{method.label}</div>
                        <div className="mt-0.5 select-all break-all text-xs text-foreground/70">{method.value}</div>
                      </div>
                      <button
                        type="button"
                        className="desk-button shrink-0"
                        data-variant="secondary"
                        data-tone={isCopied ? "emerald" : "teal"}
                        aria-label={tr("Sao chép {0}", method.label)}
                        onClick={() => copy(method.value)}
                      >
                        {isCopied ? (
                          <Check size={16} weight="bold" className="text-ok" aria-hidden="true" />
                        ) : (
                          <Copy size={16} aria-hidden="true" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-foreground/70">
                  {text("Chọn nhanh mức ủng hộ VietQR", "Quick VietQR amount")}
                </div>
                <div className="filter-pills" data-tone="rose" role="group" aria-label={text("Mức ủng hộ", "Donation amount")}>
                  {AMOUNTS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={amount === item.value}
                      onClick={() => {
                        setQrFailed(false);
                        setAmount(item.value);
                      }}
                    >
                      {text(item.labelVi, item.labelEn)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  tone="pink"
                  onClick={() =>
                    api.open_support().catch(() => setMessage(tr("Không mở được trang ủng hộ.")))
                  }
                >
                  {tr("Trang ủng hộ và mã QR")}
                  <ArrowSquareOut size={16} aria-hidden="true" />
                </Button>
                <span role="status" className="text-xs text-foreground/70">
                  {message}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-white p-3.5 text-slate-800 shadow-sm">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <QrCode size={15} weight="bold" className="text-[#0b63ce]" aria-hidden="true" />
                <span>VietQR · VietinBank</span>
              </div>
              {qrFailed ? (
                <div className="flex size-[186px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-center text-xs text-slate-500">
                  <p>
                    {text(
                      "Không tải được mã QR. Vui lòng kiểm tra mạng hoặc sao chép STK bên trái.",
                      "Unable to load QR code. Check connection or copy account number.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="mt-2 cursor-pointer font-semibold text-[#0b63ce] hover:underline"
                    onClick={() => setQrFailed(false)}
                  >
                    {text("Thử lại", "Retry")}
                  </button>
                </div>
              ) : (
                <img
                  key={qrUrl}
                  src={qrUrl}
                  alt={`VietQR VietinBank ${BANK_ACC}`}
                  width={186}
                  height={186}
                  className="pop size-[186px] rounded-xl bg-white object-contain"
                  onError={() => setQrFailed(true)}
                />
              )}
              <div className="mt-2.5 text-center leading-tight">
                <div className="text-xs font-bold tracking-wide text-slate-900">{BANK_OWNER}</div>
                <div className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-500">
                  {BANK_ACC}
                  {amount > 0 ? ` · ${amount.toLocaleString("vi-VN")}đ` : ""}
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
