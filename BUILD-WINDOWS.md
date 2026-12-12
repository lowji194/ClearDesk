# ClearDesk trên Windows

Thư mục này chứa mã nguồn của bản ClearDesk tùy biến. Tệp LICENSE ghi giấy phép của mã nguồn Kleaner được sử dụng trong dự án.

## Chạy từ mã nguồn

Mở PowerShell tại thư mục ClearDesk. Cần Python, Node.js/npm và Microsoft Edge WebView2 Runtime.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci --prefix webui
npm run build --prefix webui
.\.venv\Scripts\python.exe main.py
```

## Đóng gói ClearDesk.exe

Sau khi build giao diện, chạy các lệnh dưới đây tại thư mục ClearDesk. Tệp thực thi sẽ ở trong dist.

```powershell
.\.venv\Scripts\python.exe -m pip install pyinstaller
.\.venv\Scripts\python.exe tools/third-party-notices.py
.\.venv\Scripts\python.exe -m PyInstaller --onefile --noconsole --uac-admin --name ClearDesk --icon app-brand.ico --add-data "app-brand.ico;." --add-data "webui/dist;webui/dist" --add-data "notices;notices" --add-data "compact_docker.bat;." --collect-all webview main.py
```
