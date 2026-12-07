<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Cấu hình Clinic

Clinic ưu tiên giá trị trong biến môi trường hơn giá trị trong file cấu hình do Health tạo. Xem cách khai báo trong [`.env.example`](../.env.example).

| Tên | Bắt buộc | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `JUNCTURA_HEALTH_DIR` | Khi repo Health nằm ở chỗ khác | `../junctura-health` | Đường dẫn đến repo chứa cấu hình demo, danh mục chẩn đoán và dữ liệu mẫu. |
| `JUNCTURA_CLINIC_ENV` | Khi đổi đường dẫn file cấu hình | `<JUNCTURA_HEALTH_DIR>/.junctura/demo/junctura-clinic.env` | Đường dẫn đến file cấu hình máy chủ. |
| `JUNCTURA_ISSUER`, `JUNCTURA_WEB_CLIENT_ID` | Có | Lấy từ file cấu hình nếu có | Issuer công khai và ID client OIDC của giao diện. |
| `JUNCTURA_URL`, `JUNCTURA_APP_CLIENT_ID`, `JUNCTURA_APP_CLIENT_SECRET` | Có | Lấy từ file cấu hình nếu có | Địa chỉ Core và thông tin backend dùng để xác thực khi đọc, ghi và đổi vé. |
| `JUNCTURA_ISSUER_INTERNAL` | Không | `JUNCTURA_ISSUER` | Địa chỉ máy chủ dùng để lấy khóa xác minh. Máy chủ vẫn kiểm tra token theo issuer công khai. |
| `JUNCTURA_CONSOLE_URL`, `JUNCTURA_APP_ID` | Cần cả hai để bật Xem nguồn gốc | Không đặt | URL Console và UUID của ứng dụng Clinic đã đăng ký trong Core. |
| `HOST`, `PORT` | Không | `127.0.0.1`, `5181` | Địa chỉ và cổng HTTP. |
| `WEB_PORT` | Không | Không đặt | Cổng HTTP dự phòng khi thiếu `PORT`. |
| `CLINIC_STATIC_DIR` | Không | `web/dist` | Thư mục chứa bản build mà máy chủ phục vụ. |
| `CLINIC_API` | Không | `http://127.0.0.1:5191` | Địa chỉ Vite chuyển tiếp yêu cầu `/api` đến khi chạy ở chế độ phát triển. |
| `PROVIDER_TLS_CERT`, `PROVIDER_TLS_KEY` | Cần cả hai để bật máy chủ năng lực | Không đặt | Đường dẫn đến chứng chỉ và khóa TLS. |
| `PROVIDER_BIND`, `PROVIDER_PORT` | Không | `127.0.0.1`, `8443` | Địa chỉ và cổng HTTPS nhận yêu cầu năng lực. |

Xem các biến cấu hình container và dịch vụ tóm tắt hồ sơ trong [hướng dẫn demo](DEMO.md).

## Chạy khi phát triển

Chuẩn bị Core, Health và cài các gói phụ thuộc theo [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh). Sau đó mở hai terminal, một để chạy API và một để chạy giao diện.

```bash
npm run dev:server
```

```bash
npm run dev
```

Mở <http://localhost:5181>. Mặc định, Vite chuyển tiếp yêu cầu `/api` đến máy chủ ở cổng `5191`.

Khi chạy bản đóng gói, máy chủ HTTP của Node.js phục vụ API và bản build tĩnh. Nếu có đủ file chứng chỉ và file khóa TLS, Node.js xử lý cả yêu cầu năng lực qua HTTPS.

Xem phiên bản Node.js trong [.node-version](../.node-version). npm dùng hai lockfile riêng, một cho máy chủ và một cho giao diện. Khi tạo dữ liệu mẫu, Health điều chỉnh các mốc ngày theo ngày nạp demo.

Xem phiên bản mã nguồn Clinic trong [package.json](../package.json). Dựa vào [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json) để chọn các phiên bản tương thích cho cả bộ. Cách chạy bằng Docker hoặc dùng bản phát hành có trong [hướng dẫn demo](DEMO.md).
