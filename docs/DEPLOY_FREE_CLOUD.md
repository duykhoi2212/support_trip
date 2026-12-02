# HƯỚNG DẪN TRIỂN KHAI MIỄN PHÍ 0Đ (VERCEL + RENDER + NEON + CLOUDINARY)

Tài liệu này hướng dẫn từng bước đưa nền tảng **GoX – Kết nối hành trình, Tối ưu chuyến đi** lên môi trường Production **hoàn toàn miễn phí (0 VNĐ, không cần VPS, không cần mua tên miền, không cần thẻ tín dụng)**, tối ưu cho trình bày và bảo vệ Đồ án Tốt nghiệp.

---

## 1. TỔNG QUAN KIẾN TRÚC

- **Frontend (React + Vite):** Vercel Hobby (`https://<ten-app>.vercel.app`, HTTPS tự động).
- **Backend (Node.js + Express + Prisma + Cron):** Render Free Web Service — Region **Singapore** (`https://<ten-api>.onrender.com`, HTTPS tự động).
- **Database (PostgreSQL 16):** Neon Cloud (`ap-southeast-1`, Singapore — giữ nguyên dữ liệu hiện có).
- **Lưu trữ hình ảnh:** Cloudinary Free (25 GB/tháng, HTTPS CDN vĩnh viễn).
- **Chống ngủ đông Backend:** cron-job.org hoặc UptimeRobot gọi `GET /api/health` mỗi 10 phút.

---

## 2. CHUẨN BỊ 3 TÀI KHOẢN MIỄN PHÍ

1. **Cloudinary** (`https://cloudinary.com`): Đăng ký miễn phí bằng Google -> vào **Dashboard** lấy 3 giá trị:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`
2. **Render** (`https://render.com`): Đăng nhập bằng tài khoản **GitHub** chứa repo `support_trip`.
3. **Vercel** (`https://vercel.com`): Đăng nhập bằng tài khoản **GitHub**.

---

## 3. DI TRÚ 31 ẢNH CŨ LÊN CLOUDINARY (CHẠY 1 LẦN TẠI MÁY LOCAL)

1. Mở tệp `backend/.env` trên máy cục bộ và điền 3 khóa Cloudinary vừa lấy:
   ```env
   CLOUDINARY_CLOUD_NAME="your_cloud_name"
   CLOUDINARY_API_KEY="your_api_key"
   CLOUDINARY_API_SECRET="your_api_secret"
   CLOUDINARY_FOLDER="gox"
   ```
2. Chạy lệnh di trú toàn bộ ảnh cũ từ `backend/uploads/` (hoặc `backups/`) lên Cloudinary và cập nhật URL trong Neon DB:
   ```bash
   npm --prefix backend run migrate:cloudinary
   ```
3. Kiểm tra đầu ra báo thành công (`missingFilesCount: 0`). Toàn bộ ảnh đại diện, ảnh xe, ảnh đăng kiểm, ảnh đồng hồ nhiên liệu và ảnh kiện hàng cũ đã có đường dẫn HTTPS vĩnh viễn.

---

## 4. TRIỂN KHAI BACKEND LÊN RENDER (REGION: SINGAPORE)

1. Tại Dashboard Render, chọn **New + -> Web Service** -> chọn repo `duykhoi2212/support_trip` (nhánh `main`).
2. Nhập thông số dịch vụ:
   - **Name:** `gox-backend` (hoặc tên bạn thích)
   - **Region:** `Singapore (Southeast Asia)` *(khớp vùng với Neon DB)*
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install --include=dev && npx prisma generate && npm run build`
   - **Start Command:** `npx prisma migrate deploy && npm start`
   - **Instance Type:** `Free`
3. Trong mục **Environment Variables**, thêm các biến sau:
   - `NODE_ENV` = `production`
   - `TZ` = `Asia/Ho_Chi_Minh`
   - `DATABASE_URL` = *(chuỗi kết nối Neon Cloud từ `backend/.env`)*
   - `JWT_SECRET` = *(sinh chuỗi ngẫu nhiên mới >= 32 ký tự, không dùng chuỗi dev)*
   - `JWT_EXPIRES_IN` = `7d`
   - `CLOUDINARY_CLOUD_NAME` = *(từ bước 2)*
   - `CLOUDINARY_API_KEY` = *(từ bước 2)*
   - `CLOUDINARY_API_SECRET` = *(từ bước 2)*
   - `CLOUDINARY_FOLDER` = `gox`
   - `MAX_FILE_SIZE_MB` = `5`
   - `GEMINI_API_KEY` = *(tùy chọn — bỏ trống tự dùng CS-05 Fallback)*
   - `GEMINI_MODEL` = `gemini-2.0-flash`
   - `SMTP_HOST` = `smtp.gmail.com`
   - `SMTP_PORT` = `465`
   - `SMTP_USER` = *(email Gmail gửi OTP/đặt lại mật khẩu)*
   - `SMTP_PASS` = *(Gmail App Password 16 ký tự)*
   - `MAIL_FROM` = `GoX <your-email@gmail.com>`
   - `FRONTEND_URL` = *(tạm để `http://localhost:3000`, sẽ cập nhật sau bước 5)*
   - `CORS_ORIGINS` = *(sẽ cập nhật sau bước 5)*
4. Tại mục **Advanced -> Health Check Path**, điền: `/api/health`.
5. Bấm **Create Web Service** và đợi trạng thái **Live**.
6. Mở trình duyệt kiểm tra `https://<ten-backend>.onrender.com/api/health` -> trả về `{"success":true,"data":{"status":"UP",...}}`.

---

## 5. TRIỂN KHAI FRONTEND LÊN VERCEL & KHÓA CORS

1. Tại Dashboard Vercel, chọn **Add New -> Project** -> Import repo `duykhoi2212/support_trip`.
2. Cấu hình dự án:
   - **Root Directory:** bấm **Edit** -> chọn `frontend`
   - **Framework Preset:** `Vite` (tự động nhận diện)
   - **Environment Variables:** thêm 1 biến:
     - Name: `VITE_API_BASE_URL`
     - Value: `https://<ten-backend>.onrender.com/api` *(không có dấu `/` ở cuối)*
3. Bấm **Deploy** -> nhận tên miền công khai, ví dụ `https://gox-app.vercel.app`.
4. Quay lại Render -> mục **Environment** của `gox-backend` -> cập nhật 2 biến:
   - `FRONTEND_URL` = `https://gox-app.vercel.app`
   - `CORS_ORIGINS` = `https://gox-app.vercel.app`
5. Bấm **Save Changes** để Render tự khởi động lại và mở đúng quyền CORS cho tên miền Vercel của bạn.

---

## 6. CÀI ĐẶT CHỐNG NGỦ ĐÔNG (KEEP-ALIVE) TRƯỚC NGÀY BẢO VỆ

Render Free sẽ tự ngủ sau 15 phút không có request. Để Backend luôn phản hồi tức thì khi chấm đồ án:

1. Đăng ký tài khoản miễn phí tại `https://cron-job.org` (hoặc `https://uptimerobot.com`).
2. Tạo 1 Cronjob / Monitor mới:
   - **URL:** `https://<ten-backend>.onrender.com/api/health`
   - **Method:** `GET`
   - **Chu kỳ:** Mỗi `10 phút`
3. Lưu lại và kích hoạt. Backend sẽ luôn ở trạng thái thức (Warm) suốt ngày báo cáo.

---

## 7. SAO LƯU & KHÔI PHỤC DỮ LIỆU KHI CẦN

- Tạo bản sao lưu mới bất cứ lúc nào tại máy local:
  ```bash
  npm --prefix backend run backup
  ```
- Khôi phục dữ liệu từ bản sao lưu JSON:
  ```bash
  npm --prefix backend run restore -- ../backups/<ten-thu-muc>/database_backup.json
  ```
