<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Kiểm thử Clinic

Chạy các lệnh sau từ thư mục gốc của Clinic với phiên bản Node.js trong [.node-version](../.node-version).

| Lệnh | Phạm vi và điều kiện |
| --- | --- |
| `npm run check` | Kiểm tra cú pháp, tiêu đề SPDX, tệp giấy phép và khai báo phụ thuộc. |
| `npm run check:storage` | Phát hiện SQLite và thao tác ghi dữ liệu cục bộ trong `server/`. |
| `npm run check:reuse` | Kiểm tra REUSE 3.3. Cài công cụ Python bằng `python -m pip install -r requirements-reuse.txt`. |
| `npm test` | Kiểm tra API, phân quyền, năng lực, hàng chờ, báo cáo và ghi hồ sơ với client Core giả. Cài phụ thuộc máy chủ và chuẩn bị repo Health tại `JUNCTURA_HEALTH_DIR` cho bộ kiểm tra dữ liệu mẫu. |
| `npm run web:test` | Kiểm tra giao diện hồ sơ, tiếp đón, báo cáo, lấy số và bảng số sau khi cài phụ thuộc web. |

GitHub Actions chạy các lệnh trên, dựng giao diện và kiểm tra thông báo giấy phép trong ảnh container. Xem [workflow kiểm tra](../.github/workflows/ci.yml) và [cấu hình REUSE](../REUSE.toml).

## Chuẩn bị để chạy bộ kiểm thử

Cài phụ thuộc máy chủ và giao diện từ lockfile.

```bash
npm ci
npm run web:install
```

Đặt checkout Health ở `../junctura-health` hoặc trỏ `JUNCTURA_HEALTH_DIR` tới checkout đó. Bộ kiểm thử dữ liệu mẫu dùng dữ liệu giả lập của Health. Các bài kiểm thử máy chủ dùng Core giả lập. Xem [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json) để chọn phiên bản tương ứng.

Dùng [hướng dẫn demo](DEMO.md) để kiểm tra các luồng với Core thật, gồm đăng nhập, cấp số qua điện thoại và bàn giao phiếu.

`npm test` dùng mã Core để kiểm tra schema đăng ký và cấu trúc yêu cầu ghi mẫu. Đặt checkout Core ở `../junctura-dxos` hoặc trỏ `JUNCTURA_DXOS_DIR` tới checkout đó. Khi thiếu checkout, bài kiểm thử này báo bỏ qua, kể cả trên CI. Bước này chạy ngoại tuyến và không cần chạy máy chủ hay PostgreSQL.
