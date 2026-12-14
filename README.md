<p align="center">
  <img src="webui/public/app-brand.png" width="96" alt="ClearDesk">
</p>

<h1 align="center">ClearDesk</h1>

<p align="center">
  <b>Công cụ dọn rác, phân tích ổ đĩa và bảo trì Windows + AI.</b><br>
  Giao diện Kính mờ macOS Pastel (Sáng / Tối · Tiếng Việt / English).
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows%2010%20%7C%2011-0b63ce" alt="Windows 10 | 11">
  <img src="https://img.shields.io/badge/Python%20%2B%20React%20%2B%20pywebview-0f766e" alt="Python + React + pywebview">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-See%20LICENSE-475569" alt="License"></a>
</p>

---

## Tính năng chính

- **Tổng quan máy tính (Dashboard):** Theo dõi dung lượng từng ổ đĩa trực quan với biểu đồ donut, cảnh báo khi ổ sắp đầy và truy cập nhanh mọi công cụ.
- **Dọn nhanh (Quick Clean):** Quét và dọn tệp tạm, bộ đệm trình duyệt (giữ nguyên lịch sử và mật khẩu), cache lập trình (`npm`, `pip`, `NuGet`, `Yarn`…), model AI, Docker, tệp trùng và bộ cài cũ; kèm bộ lọc *Tất cả / Có dữ liệu / Đã chọn*.
- **Dọn chuyên sâu & Cây thư mục:** Phân tích dung lượng toàn ổ (hỗ trợ tăng tốc MFT với quyền quản trị), duyệt từng cấp thư mục qua breadcrumb bấm trực tiếp và tìm tệp lớn nhất.
- **Dọn dẹp Windows:**
  - Quét và dọn **Shortcut mồ côi** (chuyển vào Thùng rác an toàn).
  - Tìm và xóa **Thư mục trống** đủ điều kiện.
  - Rà soát **Registry gỡ ứng dụng** lỗi thời (tự động sao lưu `.reg` trước khi xóa).
- **Quản lý ứng dụng & khởi động:** Tìm kiếm, sắp xếp các app lâu không dùng để gỡ cài đặt và bật/tắt/xóa ứng dụng tự chạy cùng Windows.
- **Tình trạng ổ đĩa (SMART):** Kiểm tra sức khỏe, nhiệt độ, giờ hoạt động và lỗi đọc/ghi của ổ cứng.
- **Sao lưu AI:** Đóng gói, kiểm chứng SHA-256 và lên lịch sao lưu định kỳ dữ liệu **Codex · 9Router** và **Antigravity**.

## Chạy từ mã nguồn & đóng gói

Xem hướng dẫn chi tiết trong [BUILD-WINDOWS.md](BUILD-WINDOWS.md).

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci --prefix webui
npm run build --prefix webui
.\.venv\Scripts\python.exe main.py
```

## Bản quyền & Giấy phép

ClearDesk do **Nguyễn Thế Lợi (TheLoi / lowji194)** phát triển cho Windows và phát hành theo **Giấy phép MIT**. Toàn văn giấy phép đính kèm trong [LICENSE](LICENSE) và có thể xem trực tiếp ngay trong ứng dụng qua mục **Giấy phép & Bản quyền**.

---

## Ủng hộ phát triển

<div align="center">

<a href="https://theloi.io.vn/pay/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://theloi.io.vn/pay/embed/header-dark.svg?lang=vi"><img src="https://theloi.io.vn/pay/embed/header-light.svg?lang=vi" alt="Ủng hộ phát triển mã nguồn mở" width="100%"></picture></a>

<a href="https://theloi.io.vn/pay/?tier=banh-mi"><picture><source media="(prefers-color-scheme: dark)" srcset="https://theloi.io.vn/pay/embed/banh-mi-dark.svg?lang=vi"><img src="https://theloi.io.vn/pay/embed/banh-mi-light.svg?lang=vi" alt="Mời cái bánh mì – 10.000đ" width="48%"></picture></a>
<a href="https://theloi.io.vn/pay/?tier=ca-phe"><picture><source media="(prefers-color-scheme: dark)" srcset="https://theloi.io.vn/pay/embed/ca-phe-dark.svg?lang=vi"><img src="https://theloi.io.vn/pay/embed/ca-phe-light.svg?lang=vi" alt="Mời cốc cà phê – 25.000đ" width="48%"></picture></a>

<a href="https://theloi.io.vn/pay/?tier=pho"><picture><source media="(prefers-color-scheme: dark)" srcset="https://theloi.io.vn/pay/embed/pho-dark.svg?lang=vi"><img src="https://theloi.io.vn/pay/embed/pho-light.svg?lang=vi" alt="Mời bát phở – 50.000đ" width="48%"></picture></a>
<a href="https://theloi.io.vn/pay/?tier=bua-an"><picture><source media="(prefers-color-scheme: dark)" srcset="https://theloi.io.vn/pay/embed/bua-an-dark.svg?lang=vi"><img src="https://theloi.io.vn/pay/embed/bua-an-light.svg?lang=vi" alt="Mời bữa ăn ngon – 100.000đ" width="48%"></picture></a>

<a href="https://theloi.io.vn/pay/?tier=tuy-tam"><picture><source media="(prefers-color-scheme: dark)" srcset="https://theloi.io.vn/pay/embed/tuy-tam-dark.svg?lang=vi"><img src="https://theloi.io.vn/pay/embed/tuy-tam-light.svg?lang=vi" alt="Ủng hộ tùy tâm" width="48%"></picture></a>

<a href="https://theloi.io.vn/pay/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://theloi.io.vn/pay/embed/footer-dark.svg?lang=vi"><img src="https://theloi.io.vn/pay/embed/footer-light.svg?lang=vi" alt="VietQR, PayPal và USDT" width="100%"></picture></a>

</div>
