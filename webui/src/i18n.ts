import en from "./en.json";
import backend from "./en-backend.json";

export type Language = "vi" | "en";
const preference = "cleardesk.language";
let language: Language = localStorage.getItem(preference) === "en" ? "en" : "vi";
document.documentElement.lang = language;
document.title = "ClearDesk";

export function getLanguage() { return language; }
export function setLanguage(value: Language) {
  language = value;
  document.documentElement.lang = value;
  localStorage.setItem(preference, value);
}

const catalog: Record<string, string> = { ...en, ...backend };

export function tr(message: string, ...args: Array<string | number>): string {
  let result = language === "en" ? catalog[message] ?? message : message;
  if (args.length) result = result.replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)] ?? ""));
  return result;
}

export function text(vi: string, english: string): string {
  return language === "en" ? english : vi;
}

export function detailText(message: string): string {
  if (language !== "en") return message;
  const fixed = tr(message);
  if (fixed !== message) return fixed;
  const patterns: [string, string][] = [
    ["Ổ đĩa cục bộ", "Local Disk"], ["Đang quét: ", "Scanning: "], ["Đang quét ", "Scanning "],
    ["Đang xoá ", "Deleting "], ["Đang xoá (", "Deleting ("], ["sửa ", "Modified "],
    ["Không gỡ được ", "Unable to uninstall "], ["Có thể trùng (cùng dung lượng) · ", "Possible duplicate (same size) · "],
    ["Windows báo: ", "Windows reports: "], ["sức khoẻ còn ", "Remaining health: "], ["nóng ", "High temperature: "],
  ];
  for (const [source, label] of patterns) {
    if (!message.startsWith(source)) continue;
    let remainder = message.slice(source.length);
    if (source === "Đang quét: " || source === "Windows báo: " || source.startsWith("Có thể trùng")) remainder = detailText(remainder);
    if (source === "Đang quét ") remainder = remainder.replace(" bản ghi MFT · ", " MFT records · ").replace(" tệp · ", " files · ");
    if (source === "sức khoẻ còn ") remainder = remainder.replace("%, nên sao lưu và tính thay ổ", "%, back up and plan to replace the drive");
    return label + remainder;
  }
  return fixed;
}
