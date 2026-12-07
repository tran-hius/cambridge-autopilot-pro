# Cambridge Auto-Pilot Pro (Chrome Extension + License Server)

Hệ thống bán tool chống chia sẻ gồm 2 phần:
- `server/`: **License & QTI Solver Server** (Node.js thuần, không cần `npm install`). Toàn bộ logic đọc đáp án nằm trên server, khóa cứng **1 Key = 1 thiết bị** (tùy chỉnh được), có hạn sử dụng, thu hồi từ xa, kèm sẵn giao diện **Admin Dashboard**.
- `extension/`: **Chrome Extension (Manifest V3)** — người mua cài vào Chrome, nhập License Key để chạy. Không có Key hợp lệ thì server không trả đáp án.

---

## 1. Khởi chạy License Server & tạo Key

Mở PowerShell tại `D:\cambridge-autopilot-pro`:

```powershell
# (Tùy chọn) đổi mật khẩu admin trước khi chạy
$env:ADMIN_SECRET="mat-khau-bi-mat-cua-ban"
node server/index.js
```

Mở trình duyệt vào **Admin Dashboard**:
- URL: `http://localhost:8787/admin`
- Nhập `Admin Secret` (mặc định `admin123`) → nhập tên khách hàng, số ngày dùng, số máy tối đa (`1`) → bấm **+ Tạo Key Mới**.
- Key dạng `CAM-XXXX-XXXX-XXXX` sẽ tự copy vào clipboard.

---

## 2. Cài Chrome Extension

1. Mở Chrome → gõ `chrome://extensions`
2. Bật **Developer mode** (góc trên bên phải)
3. Bấm **Load unpacked** → chọn thư mục `D:\cambridge-autopilot-pro\extension`
4. Bấm vào icon **Cambridge Auto-Pilot Pro** trên thanh Chrome → dán License Key → bấm **Kích hoạt License Key**.
5. Tải lại trang Cambridge One — HUD tự bật và chạy.

---

## 3. Khi triển khai bán thật (Deploy)

1. Đẩy thư mục `server/` lên một host Node.js miễn phí/rẻ (như **Render**, **Railway**, hoặc VPS) và đặt biến môi trường `ADMIN_SECRET`.
2. Trong `extension/background.js` và `extension/popup.html`, đổi `DEFAULT_SERVER` từ `http://localhost:8787` sang domain server thật của bạn (ví dụ `https://api.tenmiencuaban.com`).
3. Nén thư mục `extension/` thành file `.zip` gửi khách (hoặc đăng Unlisted lên Chrome Web Store).
