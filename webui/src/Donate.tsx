import { text, tr } from "./i18n";
import { useState } from "react";
import {
  ArrowSquareOut,
  BowlFood,
  Check,
  Coffee,
  Cookie,
  Copy,
  ForkKnife,
  HandHeart,
  QrCode,
  Sparkle,
  X,
  type Icon,
} from "@phosphor-icons/react";
import Modal from "./ui/Modal";
import Button from "./ui/Button";
import { api } from "./api";

const BANK_BIN = "970415";
const BANK_ACC = "0963159294";
const BANK_OWNER = "NGUYỄN THẾ LỢI";

const methods = [
  { label: "VietinBank · Nguyễn Thế Lợi", value: BANK_ACC },
  { label: "PayPal", value: "theloi194@gmail.com" },
  { label: "USDT · BNB Smart Chain (BEP20)", value: "0x51b43240b2f863a4c3697c710819814c8b39b158" },
];

type GiftPreset = {
  id: string;
  amount: number;
  titleVi: string;
  titleEn: string;
  memo: string;
  Icon: Icon;
};

const PRESETS: GiftPreset[] = [
  {
    id: "banhmi",
    amount: 10000,
    titleVi: "Mời cái bánh mì",
    titleEn: "Buy a banh mi",
    memo: "Moi cai banh mi ClearDesk",
    Icon: Cookie,
  },
  {
    id: "cafe",
    amount: 25000,
    titleVi: "Mời cốc cà phê",
    titleEn: "Buy a coffee",
    memo: "Moi coc ca phe ClearDesk",
    Icon: Coffee,
  },
  {
    id: "pho",
    amount: 50000,
    titleVi: "Mời bát phở",
    titleEn: "Buy a bowl of pho",
    memo: "Moi bat pho ClearDesk",
    Icon: BowlFood,
  },
  {
    id: "meal",
    amount: 100000,
    titleVi: "Mời bữa ăn ngon",
    titleEn: "Buy a nice meal",
    memo: "Moi bua an ngon ClearDesk",
    Icon: ForkKnife,
  },
  {
    id: "custom",
    amount: 0,
    titleVi: "Ủng hộ tuỳ tâm",
    titleEn: "Custom amount",
    memo: "Ung ho ClearDesk",
    Icon: Sparkle,
  },
];

const QR_STYLES = [
  { id: "theloi", label: "TheLoi Studio", colors: ["#0b2559", "#0ea5e9"] },
  { id: "minimal", label: "Minimal Light", colors: ["#0f172a", "#3b82f6"] },
  { id: "emerald", label: "Emerald Mint", colors: ["#064e3b", "#10b981"] },
  { id: "sunset", label: "Sunset Coral", colors: ["#881337", "#ea580c"] },
  { id: "royal", label: "Royal Violet", colors: ["#4c1d95", "#db2777"] },
] as const;

type QrStyleId = (typeof QR_STYLES)[number]["id"];

export default function Donate() {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>("cafe");
  const [qrStyle, setQrStyle] = useState<QrStyleId>("theloi");
  const [copiedValue, setCopiedValue] = useState("");
  const [message, setMessage] = useState("");
  const [qrFailed, setQrFailed] = useState(false);

  const preset = PRESETS.find((p) => p.id === selectedId) ?? PRESETS[1];
  const qrUrl = `https://theloi.io.vn/api/tools/vietqr?bank=${BANK_BIN}&account=${BANK_ACC}${
    preset.amount > 0 ? `&amount=${preset.amount}` : ""
  }&memo=${encodeURIComponent(preset.memo)}&format=png&style=${qrStyle}`;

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
              <p className="mt-0.5 text-xs text-foreground/65">
                {text(
                  "Nếu ClearDesk giúp máy bạn gọn gàng hơn, mời tác giả một món quà nhỏ nhé!",
                  "If ClearDesk keeps your PC clean, treat the author to a small gift!",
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

          <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,1.25fr)_242px]">
            <div className="flex min-w-0 flex-col justify-between gap-3.5">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-foreground/75">
                  {text("Chọn lời mời qua VietQR", "Pick a gift via VietQR")}
                </div>
                <div className="flex flex-col gap-1.5">
                  {PRESETS.map((item) => {
                    const active = item.id === preset.id;
                    const GiftIcon = item.Icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setQrFailed(false);
                          setSelectedId(item.id);
                        }}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left text-xs transition-all ${
                          active
                            ? "border-rose-500/40 bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-sm"
                            : "border-line bg-field/70 text-foreground/85 hover:border-rose-400/50 hover:bg-rose-500/8"
                        }`}
                      >
                        <GiftIcon size={16} weight={active ? "fill" : "duotone"} className="shrink-0" aria-hidden="true" />
                        <span className="min-w-0 flex-1 font-semibold">
                          {text(item.titleVi, item.titleEn)}
                        </span>
                        <span className={`shrink-0 tabular-nums font-bold ${active ? "text-white/95" : "text-rose-600 dark:text-rose-300"}`}>
                          {item.amount > 0 ? `${item.amount.toLocaleString("vi-VN")}đ` : text("Tuỳ ý", "Custom")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <ul className="divide-y divide-line rounded-xl border border-line bg-field/60 px-3.5">
                {methods.map((method) => {
                  const isCopied = copiedValue === method.value;
                  return (
                    <li key={method.label} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold">{method.label}</div>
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
                          <Check size={15} weight="bold" className="text-ok" aria-hidden="true" />
                        ) : (
                          <Copy size={15} aria-hidden="true" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>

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

            <div className="flex flex-col items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-3.5 text-slate-800 shadow-sm">
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-700">
                  <QrCode size={15} weight="bold" className="shrink-0 text-blue-600" aria-hidden="true" />
                  <span>VietQR</span>
                </div>
                <div className="flex items-center gap-1" role="group" aria-label={text("Kiểu mã QR", "QR style")}>
                  {QR_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      title={st.label}
                      aria-label={st.label}
                      aria-pressed={qrStyle === st.id}
                      onClick={() => {
                        setQrFailed(false);
                        setQrStyle(st.id);
                      }}
                      className={`size-4 cursor-pointer rounded-full border transition-transform ${
                        qrStyle === st.id ? "scale-115 border-slate-900 ring-2 ring-blue-500/35" : "border-slate-300 opacity-75 hover:opacity-100"
                      }`}
                      style={{ background: `linear-gradient(135deg, ${st.colors[0]} 50%, ${st.colors[1]} 50%)` }}
                    />
                  ))}
                </div>
              </div>

              <div className="my-2 flex items-center justify-center">
                {qrFailed ? (
                  <div className="flex size-[196px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-center text-xs text-slate-500">
                    <p>
                      {text(
                        "Không tải được mã QR. Vui lòng kiểm tra mạng hoặc sao chép STK bên trái.",
                        "Unable to load QR code. Check connection or copy account number.",
                      )}
                    </p>
                    <button
                      type="button"
                      className="mt-2 cursor-pointer font-semibold text-blue-600 hover:underline"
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
                    width={196}
                    height={196}
                    className="pop size-[196px] rounded-xl bg-white object-contain"
                    onError={() => setQrFailed(true)}
                  />
                )}
              </div>

              <div className="w-full text-center leading-tight">
                <div className="text-xs font-bold tracking-wide text-slate-900">{BANK_OWNER}</div>
                <div className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                  {BANK_ACC}
                  {preset.amount > 0 ? ` · ${preset.amount.toLocaleString("vi-VN")}đ` : ""}
                </div>
                <div className="mt-1.5 inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  {text(preset.titleVi, preset.titleEn)}
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
