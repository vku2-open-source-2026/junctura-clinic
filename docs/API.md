<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Giao diện và API Clinic

## Trang và đường dẫn

| Trang | Đường dẫn | Người dùng hoặc quyền |
| --- | --- | --- |
| Hôm nay, Người bệnh, Tiêm chủng, Chuyển tuyến | `/`, `/patients`, `/vaccinations`, `/referrals` | Nhân viên có quyền `read`. |
| Phiếu chuyển tuyến | `/phieu-chuyen-tuyen/{patientId}/{referralId}` | Nhân viên có quyền đọc hồ sơ. |
| Hàng chờ và thiết lập mã QR/bảng số | `/reception`, `/reception/qr` | Nhân viên. |
| Nhật ký thao tác và lần chia sẻ dữ liệu | `/audit`, `/junctura` | `audit.read`. |
| Báo cáo và điểm khám | `/reports`, `/stations` | `report` và `settings.write` tương ứng. |
| Cài đặt | `/settings` | Nhân viên, thay đổi cài đặt trạm cần `settings.write`. |
| Lấy số và màn hình chờ | `/lay-so`, `/bang-so` | Người dân, truy cập công khai. |

## Endpoint chính

| Nhóm | Endpoint chính |
| --- | --- |
| Trạng thái máy chủ và cấu hình đăng nhập | `GET /healthz`, `GET /api/config`. |
| Nghiệp vụ nhân viên | `/api/me`, `/api/overview`, `/api/patients`, `/api/queue`, `/api/referrals`, `/api/vaccinations`. |
| Quản lý | `/api/reports`, `/api/reports.csv`, `/api/stations`, `/api/settings`, `/api/audit`, `/api/junctura-calls`. |
| Công khai | `GET /api/public/info` và `GET /api/public/board`, `POST /api/public/ticket`. |
| Năng lực | `POST /capabilities/{slug}` qua HTTPS, kèm vé dùng một lần của DX-OS. |

## Năng lực qua DX-OS

| Năng lực | Bên gọi | Mục đích | Cho phép cấp cứu |
| --- | --- | --- | --- |
| `pre-visit-summary` | Hospital | `treatment` | Có |
| `allergy-list` | Hospital, Pharmacy | `treatment`, `dispensing` | Có |
| `vaccination-history` | Hospital | `treatment` | Không |
| `referral-summary` | Hospital | `referral_intake` | Không |

Xem [hợp đồng năng lực Health](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts) và [OpenAPI cập nhật thông tin người bệnh](../tests/patient-update.openapi.json).

Máy chủ dùng `@junctura/server-client` và token dịch vụ để đọc, ghi các collection `clinic_*` qua `/v2/data`. Xem [đối chiếu DX-OS 0.3.0](UPGRADE-0.3-CHECK.md) để tra cách đăng ký schema, đổi vé, ghi có `Idempotency-Key`, sửa và xóa có `If-Match`. Xem [hướng dẫn demo](HUONG-DAN-DEMO.md#bàn-giao-phiếu-chuyển-tuyến) để thực hành bàn giao và tra cứu phiếu.

## Bảo mật và phân quyền

| Vai trò | Quyền |
| --- | --- |
| `clinic-reception` | Đọc hồ sơ, đăng ký người bệnh và quản lý hàng chờ. |
| `clinic-staff`, `clinic-manager` | Có các quyền tiếp đón, khám, tiêm chủng, chuyển tuyến, đọc nhật ký, xem báo cáo và sửa cài đặt, điểm khám. |

- Nhân viên đăng nhập Junctura qua OpenID Connect với PKCE. Máy chủ kiểm tra chữ ký RS256, issuer và audience. Tài khoản đã xác thực nhưng thiếu vai trò Clinic nhận mã `403`.
- DX-OS kiểm tra đồng thuận và ghi nhật ký chuỗi băm. Clinic kiểm tra mục đích và quyền truy cập cấp cứu từ bối cảnh vé theo hợp đồng Health. Nhật ký chia sẻ của Clinic ghi năng lực, mục đích, cờ cấp cứu và kết quả.
- Nhật ký thao tác ghi cả lượt xem hồ sơ và có thể chứa chi tiết nghiệp vụ như tên chẩn đoán hoặc vắc xin. Báo cáo chỉ chứa số liệu tổng hợp.
- API cấp số công khai giới hạn tần suất theo địa chỉ mạng. Kết quả cấp số và bảng số chỉ công bố thông tin lượt chờ và điểm khám.

Kênh báo lỗ hổng có trong [SECURITY.md](../SECURITY.md).

## Hành vi nghiệp vụ

- Hàng chờ đánh số từ `001` theo từng điểm khám và ngày. Lượt khẩn được ưu tiên trước, sau đó đến nhóm trẻ dưới 6 tuổi và người từ 60 tuổi, tính theo năm sinh.
- Khi tạo hồ sơ, Clinic cảnh báo trùng. Tìm kiếm hỗ trợ tên không dấu, mã hồ sơ, điện thoại và BHYT. Danh sách có bộ lọc theo dị ứng và tuổi.
- Lấy số qua QR cần họ tên và năm sinh khớp đúng một hồ sơ. Bảng số hiển thị lượt đang gọi.
- Lượt khám ghi lý do khám, sinh hiệu, chẩn đoán, đơn thuốc và dặn dò. Nhân viên có thể chọn từ danh mục gợi ý hoặc nhập tay.
- Hồ sơ phân biệt dị ứng đã ghi nhận (`recorded`), chưa ghi nhận (`not-recorded`) và đã xác nhận chưa biết dị ứng nào (`none-known`). Nhân viên phải ghi lý do nếu tiếp tục kê thuốc có xung đột dị ứng.
- Lịch tiêm mẫu tính số mũi, chặn mũi trùng hoặc vượt lịch và lập danh sách nhắc tiêm của trạm.
- Clinic hỗ trợ lập, xem, in và hủy phiếu chuyển tuyến. Clinic thống kê số lần và thời điểm trả phiếu thành công cho Hospital qua DX-OS.
- Báo cáo tổng hợp theo ngày, nhóm bệnh, phường/xã, nhóm tuổi và tiêm chủng. Tệp xuất CSV dùng UTF-8.
- Giao diện hỗ trợ điện thoại, chế độ sáng/tối, chỉnh cỡ chữ và tìm nhanh bằng `/` hoặc Ctrl+K. Bản web dùng React, Vite, TypeScript, `@junctura/health-ui` và `qrcode`. Thông báo giấy phép của bản build nằm tại `/notices/`. Xem [thành phần bên thứ ba](../THIRD-PARTY.md).
