<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Giao diện và API Clinic

## Trang và đường dẫn

| Trang | Đường dẫn | Người dùng hoặc quyền |
| --- | --- | --- |
| Hôm nay, Người bệnh, Tiêm chủng, Chuyển tuyến | `/`, `/patients`, `/vaccinations`, `/referrals` | Nhân viên có quyền `read`. |
| Phiếu chuyển tuyến | `/phieu-chuyen-tuyen/{patientId}/{referralId}` | Nhân viên có quyền đọc hồ sơ. |
| Hàng chờ và thiết lập mã QR/bảng số | `/reception`, `/reception/qr` | Nhân viên. |
| Nhật ký thao tác và các lần chia sẻ dữ liệu | `/audit`, `/junctura` | `audit.read`. |
| Báo cáo và điểm khám | `/reports`, `/stations` | `report` và `settings.write` tương ứng. |
| Cài đặt | `/settings` | Nhân viên. Muốn đổi cài đặt trạm thì cần quyền `settings.write`. |
| Lấy số và màn hình chờ | `/lay-so`, `/bang-so` | Người dân có thể truy cập công khai. |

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

Máy chủ dùng `@junctura/server-client` và token dịch vụ để đọc và ghi các collection `clinic_*` qua `/v2/data`. Bạn có thể thử bàn giao và tra cứu phiếu theo [hướng dẫn demo](DEMO.md#bàn-giao-phiếu-chuyển-tuyến).

## Bảo mật và phân quyền

| Vai trò | Quyền |
| --- | --- |
| `clinic-reception` | Đọc hồ sơ, đăng ký người bệnh và quản lý hàng chờ. |
| `clinic-staff`, `clinic-manager` | Tiếp đón, khám, tiêm chủng, chuyển tuyến, đọc nhật ký, xem báo cáo, sửa cài đặt và điểm khám. |

- Nhân viên đăng nhập vào Junctura qua OpenID Connect với PKCE. Máy chủ kiểm tra chữ ký RS256, issuer và audience. Nếu tài khoản đã xác thực nhưng thiếu vai trò Clinic, máy chủ trả mã `403`.
- DX-OS kiểm tra đồng thuận và ghi nhật ký chuỗi băm. Dựa vào ngữ cảnh của vé, Clinic kiểm tra mục đích và quyền truy cập cấp cứu theo hợp đồng Health. Nhật ký chia sẻ của Clinic ghi lại năng lực, mục đích, cờ cấp cứu và kết quả.
- Nhật ký thao tác ghi cả lượt xem hồ sơ. Nhật ký này có thể chứa chi tiết như tên chẩn đoán hoặc tên vắc xin. Báo cáo chỉ chứa số liệu tổng hợp.
- API cấp số công khai giới hạn tần suất gọi theo địa chỉ mạng. Kết quả cấp số và bảng số chỉ hiển thị thông tin về lượt chờ và điểm khám.

Xem kênh báo lỗ hổng trong [SECURITY.md](../SECURITY.md).

## Hành vi nghiệp vụ

- Mỗi ngày, Clinic đánh số hàng chờ từ `001` tại từng điểm khám. Hệ thống ưu tiên lượt khẩn trước, sau đó đến trẻ dưới 6 tuổi và người từ 60 tuổi trở lên. Tuổi được tính theo năm sinh.
- Khi nhân viên tạo hồ sơ, Clinic cảnh báo nếu phát hiện trùng. Nhân viên có thể tìm theo tên không dấu, mã hồ sơ, số điện thoại và BHYT. Danh sách hồ sơ có bộ lọc theo dị ứng và tuổi.
- Để lấy số qua mã QR, người dân nhập họ tên và năm sinh. Hai thông tin này phải khớp với đúng một hồ sơ. Bảng số hiển thị lượt đang gọi.
- Trong mỗi lượt khám, nhân viên ghi lý do khám, sinh hiệu, chẩn đoán, đơn thuốc và lời dặn. Có thể chọn từ danh mục gợi ý hoặc nhập tay.
- Hồ sơ có ba trạng thái dị ứng: đã ghi nhận (`recorded`), chưa ghi nhận (`not-recorded`) và đã xác nhận chưa biết dị ứng nào (`none-known`). Nếu vẫn kê thuốc có xung đột dị ứng, nhân viên phải ghi lý do.
- Clinic dùng lịch tiêm mẫu để tính số mũi, chặn mũi trùng hoặc vượt lịch và lập danh sách nhắc tiêm của trạm.
- Nhân viên có thể lập, xem, in và hủy phiếu chuyển tuyến. Clinic thống kê số lần và thời điểm trả phiếu thành công cho Hospital qua DX-OS.
- Báo cáo tổng hợp số liệu theo ngày, nhóm bệnh, phường/xã, nhóm tuổi và tiêm chủng. Tệp CSV xuất ra dùng UTF-8.
- Giao diện dùng được trên điện thoại, có chế độ sáng/tối, cho phép chỉnh cỡ chữ và tìm nhanh bằng `/` hoặc Ctrl+K. Bản web dùng React, Vite, TypeScript, `@junctura/health-ui` và `qrcode`. Thông báo giấy phép của bản build nằm tại `/notices/`. Xem [thành phần bên thứ ba](../THIRD-PARTY.md).
