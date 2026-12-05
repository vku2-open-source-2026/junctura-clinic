<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Junctura Clinic

**Ứng dụng trạm y tế ở Tầng 3 của Junctura.** Tiếp đón, khám, tiêm chủng và lập phiếu chuyển tuyến từ một hồ sơ người bệnh. Ứng dụng lưu hồ sơ trên DX-OS và trả lời các yêu cầu liên thông theo quyền, mục đích và đồng thuận.

[Mở bản demo](https://clinic.junctura.studio/) · [Bắt đầu nhanh](#bắt-đầu-nhanh) · [Bản phát hành](https://github.com/vku2-open-source-2026/junctura-clinic/releases) · [Báo lỗi](https://github.com/vku2-open-source-2026/junctura-clinic/issues)

> Bản demo chỉ dùng dữ liệu giả lập. Không nhập dữ liệu người thật.

![Hồ sơ người bệnh giả lập: tóm tắt hồ sơ và cảnh báo dị ứng](docs/screenshots/03-record.png)

## Thử theo vai

| Vai | Bắt đầu ở đâu? | Kết quả cần thấy |
| --- | --- | --- |
| Tiếp đón | **Hàng chờ khám** | Tìm hồ sơ, ghi thông tin BHYT, xếp và gọi lượt. Màn hình chờ công khai chỉ hiện số thứ tự. |
| Y sĩ, bác sĩ | **Người bệnh** → mở một hồ sơ | Cảnh báo dị ứng, lịch sử khám và tiêm chủng, thao tác **Lập phiếu chuyển tuyến** nếu có quyền. |
| Quản lý trạm | **Báo cáo** hoặc **Nhật ký thao tác** | Số liệu tổng hợp và dấu vết thao tác. |
| Người dân | Trang **Lấy số** trên QR của trạm | Tự lấy số nếu họ tên và năm sinh khớp đúng một hồ sơ; không xem được hồ sơ qua trang công khai. |

### Từ Clinic đến Hospital

1. Y sĩ vào **Người bệnh**, chọn hồ sơ giả lập và bấm **Lập phiếu chuyển tuyến**. Mục **Chuyển tuyến** ở thanh bên là danh sách theo dõi phiếu đã lập.
2. Mở phiếu để đối chiếu **mã hồ sơ người bệnh** và **mã phiếu**. Hospital dùng cả hai mã ở màn **Tiếp nhận**.
3. Nếu đã cấu hình mức tích hợp phù hợp và có quyền/đồng thuận, Hospital gọi hợp đồng `referral-summary` qua DX-OS. Trạm có thể xem lượt yêu cầu dữ liệu trong **Lần chia sẻ dữ liệu**; người bệnh xem lịch sử trong MyHealth. Xem [kịch bản Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md#luồng-chuyển-tuyến-để-demo).

Clinic lưu phiếu trong DX-OS. Luồng liên đơn vị ở Tầng 2 dùng hồ sơ được mở trực tiếp tại [Junctura Workspace](https://github.com/vku2-open-source-2026/junctura-workspace), không tự sinh từ phiếu ở đây.

## Kiến trúc và dữ liệu

Giao diện React/Vite gọi máy chủ Node.js của Clinic. Người dùng đăng nhập bằng SSO của [DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos); máy chủ dùng `@junctura/server-client` để ghi/đọc các collection `clinic_*` qua `/v2/data`. Clinic không có cơ sở dữ liệu riêng. Các ứng dụng ngoài không đọc trực tiếp kho Clinic; chúng gọi đúng năng lực đã công bố qua DX-OS.

Clinic có bốn [hợp đồng năng lực](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts): `pre-visit-summary`, `allergy-list`, `vaccination-history`, `referral-summary`. Danh sách dị ứng rỗng chỉ có nghĩa **chưa ghi nhận**, không phải **không dị ứng**. Tóm tắt bằng mô hình AI là tùy chọn, tắt mặc định; không thay cho xác nhận của nhân viên y tế.

## Bắt đầu nhanh

Cần **Git**, **Node.js 24**, [DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos) **0.3.0 trở lên** đã chạy, và repo [Junctura Health](https://github.com/vku2-open-source-2026/junctura-health) đã thiết lập demo trên cùng môi trường. Dùng [bản phát hành Clinic](https://github.com/vku2-open-source-2026/junctura-clinic/releases) nếu cần khóa phiên bản; với cả bộ, dùng các ref trong [manifest của bản Health tương ứng](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json), không thay tự động bằng bản Clinic mới nhất.

```sh
git clone https://github.com/vku2-open-source-2026/junctura-clinic.git
cd junctura-clinic
npm ci
npm run web:install
npm run build
npm run seed       # chỉ trên DX-OS demo, nếu chưa nạp dữ liệu Clinic
npm start
```

Mở <http://localhost:5181>. Máy chủ đọc cấu hình Clinic sinh ra từ `demo:setup` của Health; xem [mẫu biến môi trường](.env.example). Khi Health không nằm ở `../junctura-health`, đặt `JUNCTURA_HEALTH_DIR`. Không commit tệp đã điền hoặc đăng thông tin đăng nhập.

**Docker:** Với Core và Health demo đã sẵn sàng, `docker compose up --build` dựng Clinic theo [compose.yaml](compose.yaml). Cấu hình đơn lẻ này không bật nhà cung cấp năng lực. Để thử Hospital/Pharmacy gọi Clinic, cài đặt provider TLS và cấu hình lõi theo [hướng dẫn PKI/C4A](https://github.com/vku2-open-source-2026/junctura-health/blob/main/demo/README.md).

**Phát triển:** Chạy `npm run dev:server` (API cổng 5191) và `npm run dev` (web cổng 5181) trong hai terminal.

## Kiểm thử và tài liệu

```sh
npm ci
npm run web:install
npm run check
npm run check:storage
npm test
npm run web:test
npm run build
```

Kiểm tra giấy phép: `python -m pip install -r requirements-reuse.txt` rồi `npm run check:reuse`. Kiểm thử máy chủ dùng client Core giả; build/test không thay cho nghiệm thu trên bản tích hợp thật.

- [Tương thích API DX-OS 0.3.0](docs/UPGRADE-0.3-CHECK.md) · [Tính năng và phạm vi tích hợp y tế](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/APPS.md)
- [Mẫu cấu hình](.env.example) · [Đóng góp](CONTRIBUTING.md) · [Lịch sử thay đổi](CHANGELOG.md) · [Báo vấn đề bảo mật](SECURITY.md)
- [Giấy phép Apache-2.0](LICENSE) · [Thông báo bản quyền](NOTICE) · [Thư viện bên thứ ba](THIRD-PARTY.md)
