<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Cấu hình Clinic

Biến môi trường có ưu tiên cao hơn tệp do Health tạo. Mẫu khai báo nằm ở [`.env.example`](../.env.example).

| Tên | Bắt buộc | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `JUNCTURA_HEALTH_DIR` | Khi repo Health ở đường dẫn khác | `../junctura-health` | Repo chứa cấu hình demo, danh mục chẩn đoán và dữ liệu mẫu. |
| `JUNCTURA_CLINIC_ENV` | Khi đổi đường dẫn tệp cấu hình | `<JUNCTURA_HEALTH_DIR>/.junctura/demo/junctura-clinic.env` | Tệp cấu hình máy chủ. |
| `JUNCTURA_ISSUER`, `JUNCTURA_WEB_CLIENT_ID` | Có | Theo tệp cấu hình, nếu có | Issuer công khai và ID client OIDC của giao diện. |
| `JUNCTURA_URL`, `JUNCTURA_APP_CLIENT_ID`, `JUNCTURA_APP_CLIENT_SECRET` | Có | Theo tệp cấu hình, nếu có | Địa chỉ Core và thông tin xác thực backend để đọc, ghi và đổi vé. |
| `JUNCTURA_ISSUER_INTERNAL` | Không | `JUNCTURA_ISSUER` | Nơi máy chủ lấy khóa xác minh. Token vẫn được kiểm tra theo issuer công khai. |
| `JUNCTURA_CONSOLE_URL`, `JUNCTURA_APP_ID` | Cùng có để bật Xem nguồn gốc | Không đặt | URL Console và UUID ứng dụng Clinic đã đăng ký trong Core. |
| `HOST`, `PORT` | Không | `127.0.0.1`, `5181` | Địa chỉ và cổng HTTP. |
| `WEB_PORT` | Không | Không đặt | Cổng HTTP dự phòng khi thiếu `PORT`. |
| `CLINIC_STATIC_DIR` | Không | `web/dist` | Thư mục bản build mà máy chủ phục vụ. |
| `CLINIC_API` | Không | `http://127.0.0.1:5191` | Đích proxy `/api` của Vite khi phát triển. |
| `PROVIDER_TLS_CERT`, `PROVIDER_TLS_KEY` | Cùng có để bật máy chủ năng lực | Không đặt | Đường dẫn chứng chỉ và khóa TLS. |
| `PROVIDER_BIND`, `PROVIDER_PORT` | Không | `127.0.0.1`, `8443` | Địa chỉ và cổng HTTPS nhận yêu cầu năng lực. |

Các biến dành cho container và dịch vụ tóm tắt hồ sơ nằm trong [hướng dẫn demo](HUONG-DAN-DEMO.md).

## Chạy khi phát triển

Sau khi chuẩn bị Core, Health và cài phụ thuộc theo [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh), chạy API và giao diện ở hai terminal.

```bash
npm run dev:server
```

```bash
npm run dev
```

Mở <http://localhost:5181>. Vite chuyển tiếp `/api` đến máy chủ ở cổng `5191` theo mặc định. Khi đóng gói, máy chủ HTTP của Node.js phục vụ API và bản build tĩnh. Node.js cũng phục vụ các yêu cầu năng lực qua HTTPS khi có cặp tệp TLS.

Phiên bản Node.js được ghi trong [.node-version](../.node-version). npm dùng lockfile riêng cho máy chủ và giao diện. Bộ sinh dữ liệu mẫu của Health điều chỉnh mốc ngày theo ngày nạp demo.

Phiên bản mã nguồn Clinic nằm trong [package.json](../package.json). Chọn phiên bản tương thích của cả bộ theo [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json). Xem [hướng dẫn demo](HUONG-DAN-DEMO.md) để chạy bằng Docker hoặc dùng bản phát hành.
