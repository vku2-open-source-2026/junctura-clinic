<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->
# Junctura Clinic

**Junctura Clinic giúp trạm y tế xã quản lý lượt khám từ cấp số đến ghi hồ sơ, nhắc tiêm và bàn giao phiếu chuyển tuyến cho bệnh viện.**

[Bắt đầu nhanh](#bắt-đầu-nhanh) · [Tài liệu](#tài-liệu) · [Tổ chức Junctura](https://github.com/vku2-open-source-2026)

## Tổng quan

Trạm y tế cần biết ai đang chờ ở từng điểm khám và tìm đúng hồ sơ khi gọi lượt. Clinic đưa tiếp đón, hồ sơ, khám và tiêm chủng vào cùng một ứng dụng.

Clinic quản lý hồ sơ thuộc trạm. Hospital và Pharmacy tra cứu phần dữ liệu được cấp quyền qua các hợp đồng của Health. Bản demo dùng dữ liệu giả lập.

| Ai dùng | Làm được gì |
| --- | --- |
| Người dân | Quét mã QR để lấy số và theo dõi lượt gọi trên màn hình chờ. |
| Nhân viên tiếp đón | Tìm hoặc đăng ký hồ sơ, xếp lượt theo điểm khám và mức ưu tiên. |
| Y sĩ, bác sĩ | Ghi kết quả khám, tiêm chủng và lập phiếu chuyển tuyến. |
| Quản lý trạm | Xem báo cáo, tra nhật ký và cấu hình điểm khám. |

### Vị trí trong Junctura

Clinic thuộc Tầng 3, cùng Health và bốn ứng dụng Hospital, MyHealth, Pharmacy và Insurance. Workspace ở Tầng 2 dùng Health trong luồng riêng.

| Tầng | Gọi tới | Được gọi bởi |
| --- | --- | --- |
| Tầng 3 · Clinic | DX-OS (Core, Tầng 1) để đăng nhập, lưu hồ sơ và đổi vé gọi. | Hospital và Pharmacy gọi các năng lực được cấp qua DX-OS. |

Health cung cấp hợp đồng năng lực, thành phần giao diện, danh mục và dữ liệu mẫu.

## Xem nhanh

Ảnh chụp từ bản demo, dữ liệu là dữ liệu giả lập.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/02-queue.png" alt="Hàng chờ khám"><br><sub><b>Hàng chờ khám</b></sub></td>
    <td width="50%"><img src="docs/screenshots/03-record.png" alt="Hồ sơ người bệnh"><br><sub><b>Hồ sơ người bệnh</b></sub></td>
  </tr>
</table>

## Điểm nổi bật

- Hàng chờ theo ngày và điểm khám ưu tiên lượt khẩn, trẻ dưới 6 tuổi và người từ 60 tuổi.
- Hồ sơ cảnh báo trùng và hỗ trợ tìm theo tên không dấu, mã hồ sơ, điện thoại hoặc BHYT.
- Khi kê thuốc có xung đột dị ứng, nhân viên phải ghi lý do nếu tiếp tục.
- Lịch tiêm mẫu chặn mũi trùng hoặc vượt lịch và tạo danh sách nhắc tiêm.
- Phiếu chuyển tuyến có bản in và hiển thị số lần Hospital tra cứu thành công.

## Kiến trúc

```mermaid
flowchart LR
  Staff["Giao diện nhân viên"] --> API["API Clinic"]
  Public["Lấy số và bảng số"] --> API
  Staff -->|"Đăng nhập OIDC"| Core["DX-OS (Core)"]
  API -->|"Đọc và ghi /v2/data"| Core
  Consumers["Hospital và Pharmacy"] -->|"Yêu cầu năng lực"| Core
  Core -->|"HTTPS, vé dùng một lần"| Provider["Máy chủ năng lực Clinic"]
  Provider -->|"Đổi vé và đọc hồ sơ"| Core
```

Máy chủ Clinic phục vụ giao diện và API. Bản ghi nghiệp vụ nằm trong các collection `clinic_*` trên Core. Khi chuyển tuyến, y sĩ lập phiếu và bàn giao mã định danh Junctura của người bệnh cùng mã phiếu. Hospital yêu cầu `referral-summary` qua Core. Clinic đổi vé, tra đúng phiếu và ghi nhật ký lần trả dữ liệu.

Nhân viên đăng nhập bằng OpenID Connect với PKCE. Quyền theo vai trò được kiểm tra ở API.
Core kiểm tra đồng thuận. Clinic kiểm tra mục đích và quyền truy cập cấp cứu từ vé.
API cấp số công khai giới hạn tần suất và bảng số chỉ hiển thị thông tin hàng chờ. Xem [API và phân quyền](docs/API.md).

Công nghệ chính gồm Node.js 24, React 19, TypeScript, Vite và Junctura DX-OS.

## Bắt đầu nhanh

Cần Git, [Node.js 24](.node-version), DX-OS đang chạy và [Health đã chuẩn bị cấu hình demo](docs/HUONG-DAN-DEMO.md#chuẩn-bị-core-và-health).

1. Lấy mã nguồn và mở thư mục `junctura-clinic`.

   ```bash
   git clone https://github.com/vku2-open-source-2026/junctura-clinic.git
   cd junctura-clinic
   ```

2. Cài phụ thuộc máy chủ và web. Giao diện được dựng vào `web/dist`.

   ```bash
   npm ci
   npm run web:install
   npm run build
   ```

3. Nạp dữ liệu mẫu một lần. Lệnh in số hồ sơ và tài khoản đã nạp.

   ```bash
   npm run seed
   ```

4. Chạy máy chủ và mở <http://localhost:5181>. Đăng nhập bằng `ysi.tramyte` với mật khẩu demo do Health tạo trong `.junctura/demo/accounts.env`.

   ```bash
   npm start
   ```

Chạy bộ kiểm thử máy chủ từ thư mục Clinic với checkout Health đã chuẩn bị. Xem [Kiểm thử](docs/TESTING.md) để biết cách đặt đường dẫn Health.

```bash
npm test
```

## Cấu trúc thư mục

```text
server/             Máy chủ, nghiệp vụ và kết nối Core
  catalog/          Danh mục thuốc mẫu
web/                Ứng dụng web và cấu hình build
  src/              Trang, thành phần và kiểm thử giao diện
scripts/            Kiểm tra repo và nạp dữ liệu mẫu
tests/              Kiểm thử máy chủ và hợp đồng cập nhật hồ sơ
docs/               Tài liệu, logo và ảnh chụp demo
Dockerfile          Bản dựng container nhiều giai đoạn
compose.yaml        Cấu hình chạy Clinic bằng Docker Compose
```

## Tài liệu

| Tài liệu | Nội dung |
| --- | --- |
| [Cấu hình](docs/CONFIGURATION.md) | Biến môi trường, OIDC, TLS và cách chạy khi phát triển. |
| [Giao diện và API](docs/API.md) | Trang, endpoint, phân quyền và hợp đồng năng lực. |
| [Kiểm thử](docs/TESTING.md) | Chuẩn bị dữ liệu mẫu, chạy kiểm thử máy chủ, web và CI. |
| [Hướng dẫn demo](docs/HUONG-DAN-DEMO.md) | Chạy bằng Compose hoặc bản phát hành, lấy số bằng điện thoại và bàn giao phiếu. |
| [Đối chiếu DX-OS 0.3.0](docs/UPGRADE-0.3-CHECK.md) | Lời gọi Core, đổi vé và checklist nâng cấp. |
| [Health Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md) · [Ứng dụng Health](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/APPS.md) | Thiết lập cả bộ và phạm vi từng ứng dụng. |
| [Junctura DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos) | Định danh, đồng thuận, vé gọi và nhật ký ở Tầng 1. |
| [CHANGELOG.md](CHANGELOG.md) · [Releases](https://github.com/vku2-open-source-2026/junctura-clinic/releases) | Lịch sử thay đổi và gói đã công bố. |

## Đóng góp

Mở [Issues](https://github.com/vku2-open-source-2026/junctura-clinic/issues) để báo lỗi hoặc đề xuất thay đổi.
Xem [CONTRIBUTING.md](CONTRIBUTING.md) và [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) trước khi gửi đóng góp.
Báo lỗ hổng qua kênh riêng trong [SECURITY.md](SECURITY.md).

## Giấy phép

Apache-2.0 · [LICENSE](LICENSE) · [NOTICE](NOTICE).
