<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

<div align="center">

<img src="docs/assets/logo.svg" alt="Junctura" width="88" height="88">

# Junctura Clinic

**Phần mềm nguồn mở cho trạm y tế xã, hỗ trợ tiếp đón, khám, tiêm chủng và chuyển tuyến. Trạm chỉ chia sẻ hồ sơ khi người bệnh đồng ý.**

[![Checks](https://github.com/vku2-open-source-2026/junctura-clinic/actions/workflows/ci.yml/badge.svg)](https://github.com/vku2-open-source-2026/junctura-clinic/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![REUSE compliant](https://img.shields.io/badge/REUSE-compliant-18877A.svg)](REUSE.toml)
![Node.js 24](https://img.shields.io/badge/Node.js-24-5FA04E.svg)

[Giới thiệu](#giới-thiệu) · [Giao diện](#giao-diện) · [Kiến trúc](#kiến-trúc) · [Bắt đầu nhanh](#bắt-đầu-nhanh) · [Cấu hình](#cấu-hình) · [Tài liệu](#tài-liệu)

</div>

---

## Giới thiệu

Trạm y tế xã là nơi người dân gặp nhân viên y tế đầu tiên. Thông tin ở trạm thường nằm rải rác trong sổ giấy ở quầy, file tiêm chủng và phiếu chuyển tuyến viết tay. Khi người bệnh lên bệnh viện, nhân viên y tế phải hỏi lại thông tin từ đầu. Khi gửi hồ sơ, trạm cũng dễ gửi nhiều hơn mức cần thiết.

**Junctura Clinic** là ứng dụng cho trạm y tế trong gói [Junctura Health](https://github.com/vku2-open-source-2026/junctura-health). Gói Y tế này nằm ở tầng 3 của [Junctura DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos).

- **Tầng 1** là lõi Junctura DX-OS, xử lý định danh, đồng thuận, truy cập dữ liệu qua `/v2/data` và ghi nhật ký chuỗi băm.
- **Tầng 2** là junctura-workspace, ứng dụng dùng chung cho nhiều ngành, chạy theo gói của từng ngành.
- **Tầng 3** gồm gói Y tế junctura-health và các ứng dụng của ngành y tế (clinic, hospital, pharmacy, insurance, myhealth).

Nhân viên trạm dùng Clinic để tiếp đón, quản lý hàng chờ, khám, kê đơn, tiêm chủng, chuyển tuyến và xem báo cáo. Giao diện dùng được trên điện thoại.

Trạm giữ hồ sơ của mình. Khi cần dữ liệu, bệnh viện hoặc nhà thuốc gửi yêu cầu qua Junctura. Clinic chỉ trả phần dữ liệu cần thiết khi người bệnh đã đồng ý và yêu cầu đúng mục đích. Mỗi yêu cầu đều được ghi lại.

> Bản demo dùng **dữ liệu giả lập**, không có thông tin người thật.

### Ai dùng và dùng để làm gì

| Vai trò | Việc chính |
| --- | --- |
| **Nhân viên tiếp đón** (`clinic-reception`) | Tìm hoặc tạo hồ sơ, ghi mã BHYT, đưa người vào hàng chờ, gọi số |
| **Y sĩ, bác sĩ** (`clinic-staff`) | Khám, kê đơn, ghi tiêm chủng, lập phiếu chuyển tuyến |
| **Quản lý trạm** (`clinic-manager`) | Xem báo cáo, nhật ký, quản lý điểm khám, bật tắt tóm tắt AI |
| **Người dân** | Quét mã QR lấy số, xem số đang gọi trên màn hình chờ |
| **Bệnh viện, nhà thuốc** | Hỏi dữ liệu của trạm qua Junctura (không đăng nhập vào Clinic) |

## Tính năng nổi bật

**Tiếp đón và hàng chờ**
- Mỗi ngày, hàng chờ đánh số từ 001. Nhân viên có thể đánh dấu ưu tiên khẩn, gọi khám và hủy lượt. Clinic cảnh báo nếu hồ sơ mới có thể bị trùng.
- Clinic tự xếp ưu tiên cho trẻ dưới 6 tuổi và người từ 60 tuổi. Nhân viên có thể ghi và sửa mã BHYT.
- Người dân quét mã QR (`/lay-so`) để lấy số nếu họ tên và năm sinh khớp đúng một hồ sơ. API trả về số thứ tự, điểm khám, trạng thái lượt và số người đang chờ phía trước. Phản hồi cũng cho biết số đã có từ trước hay vừa được cấp và không chứa thông tin định danh của người bệnh.
- Màn hình chờ (`/bang-so`) chỉ hiện số thứ tự.
- Một trạm có thể có nhiều điểm khám, mỗi điểm có hàng chờ riêng.

**Khám, tiêm chủng, chuyển tuyến**
- Nhân viên có thể tìm hồ sơ không cần gõ dấu và lọc theo nhóm có dị ứng, cao tuổi hoặc trẻ nhỏ. Thanh dị ứng luôn nằm ở đầu hồ sơ.
- Khi khám, nhân viên ghi lý do khám, sinh hiệu, chẩn đoán, đơn thuốc và dặn dò. Clinic gợi ý chẩn đoán từ danh mục mẫu của Health và gợi ý thuốc từ danh sách mẫu. Nhân viên cũng có thể nhập tay.
- Clinic chặn thuốc cùng nhóm với thuốc đã ghi nhận gây dị ứng. Muốn tiếp tục, nhân viên phải nhập lý do.
- Clinic tự tính số mũi, chặn tiêm trùng hoặc tiêm khi đã đủ mũi và lập danh sách nhắc tiêm cho cả trạm.
- Nhân viên có thể lập, xem và in phiếu chuyển tuyến. Clinic hiển thị trạng thái phiếu và cho biết bệnh viện đã xem phiếu qua Junctura chưa, xem bao nhiêu lần và vào lúc nào.

**Chia sẻ qua Junctura**
- Clinic cung cấp bốn năng lực theo hợp đồng dùng chung (`pre-visit-summary`, `allergy-list`, `vaccination-history`, `referral-summary`).
- Khi danh sách dị ứng rỗng, trường `allergyState` phân biệt "chưa ghi nhận" (`not-recorded`) và "đã xác nhận chưa biết dị ứng nào" (`none-known`).
- Màn hình **Lần chia sẻ dữ liệu** cho biết yêu cầu đến lúc nào, xin dữ liệu gì, nhằm mục đích gì, liên quan đến hồ sơ nào và có kết quả ra sao. Mục đích có kèm dấu hiệu cấp cứu nếu có.

**Quản lý**
- Báo cáo có số đếm theo ngày, nhóm bệnh, phường/xã, nhóm tuổi và tiêm chủng. Báo cáo không hiện tên. File CSV tải về hiển thị đúng tiếng Việt khi mở bằng Excel.
- Nhật ký thao tác ghi ai làm gì, lúc nào và trên hồ sơ nào. Nhật ký ghi cả lượt xem và không chứa nội dung khám.
- Clinic tóm tắt hồ sơ theo quy tắc cố định. Trạm có thể bật mô hình AI, mặc định tắt. Kết quả AI luôn có nhãn "cần kiểm tra lại". Nếu có lỗi, Clinic dùng lại bản tóm tắt theo mẫu.
- Giao diện dùng [`@junctura/health-ui`](https://www.npmjs.com/package/@junctura/health-ui), có chế độ sáng và tối, cho phép đổi cỡ chữ và tìm nhanh (`/` hoặc Ctrl+K). Giao diện dùng được trên điện thoại.

## Giao diện

Ảnh chụp từ bản demo với dữ liệu giả lập.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/02-queue.png" alt="Hàng chờ khám"><br><sub><b>Hàng chờ khám</b>: số thứ tự, ưu tiên khẩn, trẻ nhỏ, người cao tuổi</sub></td>
    <td width="50%"><img src="docs/screenshots/03-record.png" alt="Hồ sơ bệnh nhân"><br><sub><b>Hồ sơ</b>: thanh dị ứng luôn ở đầu, thẻ BHYT, nhắc tiêm chủng</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/04-referral-tracking.png" alt="Theo dõi chuyển tuyến"><br><sub><b>Chuyển tuyến</b>: trạng thái và số lần bệnh viện đã xem qua Junctura</sub></td>
    <td width="50%"><img src="docs/screenshots/06-junctura-log.png" alt="Lần chia sẻ dữ liệu (tên cũ trong ảnh là Nhật ký Junctura)"><br><sub><b>Lần chia sẻ dữ liệu</b> (tên cũ trong ảnh là Nhật ký Junctura) gồm các cột Lúc, Dữ liệu được xin, Mục đích, Hồ sơ và Kết quả.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/05-reports.png" alt="Báo cáo"><br><sub><b>Báo cáo</b>: chỉ số đếm, tải CSV</sub></td>
    <td width="50%"><img src="docs/screenshots/01-today.png" alt="Màn hình Hôm nay"><br><sub><b>Hôm nay</b>: việc cần xử lý trong ngày</sub></td>
  </tr>
</table>

Người dân tự lấy số bằng cách quét mã QR. Điện thoại hiển thị số thứ tự và thông tin hàng chờ. Màn hình chờ ở trạm hiển thị các số đang gọi và đang chờ.

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/09-self-service-phone.png" alt="Lấy số trên điện thoại"></td>
    <td width="75%"><img src="docs/screenshots/08-waiting-board.png" alt="Màn hình chờ"></td>
  </tr>
</table>

## Kiến trúc

```mermaid
flowchart TB
  subgraph BROWSER["Trình duyệt"]
    SPA["Giao diện nhân viên<br/>React 19 · health-ui"]
    PUB["Trang công khai<br/>/lay-so · /bang-so"]
  end

  subgraph CLINIC["Junctura Clinic · Node.js 24"]
    API["API nhân viên<br/>OIDC · phân quyền"]
    PAPI["API công khai<br/>giới hạn tần suất"]
    CAP["Phần cung cấp năng lực<br/>HTTPS · /capabilities/…"]
  end

  J["Junctura DX-OS · Tầng 1<br/>định danh · đồng thuận · dữ liệu /v2/data · nhật ký chuỗi băm"]
  H["Hospital · Pharmacy"]

  SPA --> API
  PUB --> PAPI
  API -. đăng nhập .-> J
  API <-->|"đọc/ghi /v2/data"| J
  PAPI <-->|"đọc/ghi /v2/data"| J
  CAP <-->|"đọc/ghi /v2/data"| J
  H -- xin vé --> J
  J -- gọi kèm vé dùng một lần --> CAP
  CAP -. đổi vé .-> J
```

Mọi trao đổi giữa Clinic và ứng dụng khác đều đi qua Junctura. Clinic không gọi thẳng các ứng dụng đó hay đọc cơ sở dữ liệu của chúng.

Clinic lưu toàn bộ dữ liệu nghiệp vụ của trạm (bệnh nhân, dị ứng, bệnh mạn tính, thuốc, lượt khám, tiêm chủng, chuyển tuyến, hàng chờ, nhật ký, cài đặt) trong các collection `clinic_*` riêng trên Junctura DX-OS. Ứng dụng dùng `@junctura/server-client` để đọc và ghi qua `/v2/data`. Clinic không dùng SQLite hay volume dữ liệu và không ghi file dữ liệu.

Khi khởi động, Clinic khai báo schema theo cơ chế desired-state bằng `PUT /v2/data-schemas/<collection>`. Yêu cầu tạo bản ghi gửi kèm `Idempotency-Key`. Khi sửa bản ghi, Clinic dùng `PATCH` với `If-Match`.

Khi đổi vé gọi, Clinic chỉ dùng token dịch vụ backend của mình. Ứng dụng không gọi Core thay mặt người dùng nên không cần token ủy quyền.

### Một lần Hospital xin dữ liệu diễn ra thế nào

```mermaid
sequenceDiagram
  participant H as Hospital
  participant J as Junctura
  participant C as Clinic
  H->>J: Xin vé gọi (năng lực, mục đích, người bệnh)
  J->>J: Kiểm tra đồng thuận, ghi nhật ký chuỗi băm
  J->>C: POST /capabilities/allergy-list kèm vé dùng một lần
  C->>J: Đổi vé (redeemTicket)
  J-->>C: Bối cảnh đã xác thực (người bệnh, mục đích, khẩn cấp)
  C->>C: Kiểm tra mục đích, quy tắc cấp cứu, đúng người trong vé
  C-->>J: 200 { output } theo hợp đồng
  C->>C: Ghi dòng nhật ký cục bộ (kết quả, không có nội dung)
  J-->>H: Dữ liệu tối thiểu
```

### Bốn năng lực Clinic cung cấp

Clinic áp dụng [hợp đồng dùng chung](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts) (`@junctura/health-contracts` 1.1.0).

| Năng lực | Bên gọi | Mục đích | Cấp cứu |
| --- | --- | --- | --- |
| `pre-visit-summary` | Hospital | `treatment` | Có |
| `allergy-list` | Hospital, Pharmacy | `treatment`, `dispensing` | Có |
| `vaccination-history` | Hospital | `treatment` | Không |
| `referral-summary` | Hospital | `referral_intake` | Không |

Mỗi lần gọi trả về một trong bốn kết quả `answered`, `refused:<lý do>`, `no_record` hoặc `data_error`.

### Vòng đời phiếu chuyển tuyến

```mermaid
stateDiagram-v2
  direction LR
  [*] --> issued: Trạm lập phiếu
  issued --> received: Bệnh viện tiếp nhận
  issued --> cancelled: Hủy
  received --> cancelled: Hủy
```

Sơ đồ trên mô tả luồng thường dùng. Nhân viên có quyền chuyển tuyến mới cập nhật được trạng thái phiếu. Clinic đếm số lần và lấy thời điểm bệnh viện xem phiếu từ nhật ký các lần đã trả lời `referral-summary`.

### Mô hình bảo mật

| Lớp | Cơ chế |
| --- | --- |
| Xác thực | Nhân viên đăng nhập qua Junctura (OpenID Connect, PKCE). Phiên đăng nhập dùng chữ ký RS256. Clinic chỉ cho tài khoản có vai trò của trạm truy cập và trả 403 cho các tài khoản khác |
| Phân quyền | Mỗi vai trò có danh sách quyền cố định. Clinic không cấp quyền cho vai trò ngoài danh sách, nên vai trò vừa thêm trong hệ thống định danh chưa thể tự động đọc dữ liệu |
| Chia sẻ dữ liệu | Clinic chỉ trả lời khi vé hợp lệ và yêu cầu đúng mục đích, đúng người trong vé. Với các trường hợp khác, Clinic từ chối và ghi lại lý do |
| Hiển thị an toàn | Khi danh sách dị ứng rỗng, `allergyState` cho biết trạm chưa ghi nhận hay đã xác nhận chưa biết dị ứng nào. Thuốc trùng nhóm dị ứng bị chặn |
| Nhật ký | Nhật ký thao tác ghi người thực hiện, thời điểm, thao tác và hồ sơ liên quan. Màn hình **Lần chia sẻ dữ liệu** ghi thời điểm, dữ liệu được xin, mục đích, hồ sơ và kết quả. Cả hai nhật ký đều không chứa nội dung khám |
| Trang công khai | `/lay-so` trả về số thứ tự và thông tin lượt chờ. `/bang-so` hiển thị hàng chờ theo điểm khám. Phản hồi không chứa thông tin định danh của người bệnh. Clinic giới hạn tần suất lấy số và chỉ cấp số khi họ tên và năm sinh khớp đúng một hồ sơ |
| AI (tùy chọn) | Mặc định tắt. Trước khi gửi dữ liệu, Clinic bỏ các trường định danh riêng như tên, số điện thoại, địa chỉ, mã hồ sơ và ngày sinh. Clinic vẫn gửi văn bản tự do như lý do khám, phản ứng dị ứng và tên chẩn đoán. Các đoạn này có thể chứa thông tin định danh do người dùng nhập. Địa chỉ dịch vụ dùng HTTPS, riêng địa chỉ cục bộ có thể dùng HTTP. Kết quả có nhãn kiểm tra lại |
| Bí mật | Khóa và mật khẩu nằm trong biến môi trường hoặc file `.env` (đã loại khỏi git). Mã nguồn không chứa bí mật |

### Phân quyền theo vai trò

| Quyền | `clinic-staff` | `clinic-manager` | `clinic-reception` |
| --- | :---: | :---: | :---: |
| Xem hồ sơ (`read`), đăng ký người mới (`register`), quản lý hàng chờ (`queue`) | ✅ | ✅ | ✅ |
| Khám (`exam`), tiêm chủng (`vaccinate`), chuyển tuyến (`refer`) | ✅ | ✅ | |
| Nhật ký (`audit.read`), báo cáo (`report`), cài đặt và điểm khám (`settings.write`) | ✅ | ✅ | |

## Bắt đầu theo vai

Y sĩ mở hồ sơ người bệnh trong Clinic để tiếp đón, khám và lập phiếu chuyển tuyến. Để lập phiếu, vào mục **Người bệnh**, mở hồ sơ rồi bấm **Lập phiếu chuyển tuyến**. Chép mã người bệnh và mã phiếu trên phiếu chuyển tuyến sang Hospital.

Hospital tra phiếu qua năng lực `referral-summary` của DX-OS. Với quy trình bốn vai của Workspace, hãy bắt đầu bằng cách mở hồ sơ ngay trong Workspace.

Chọn phiên bản ứng dụng trong [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json). Tải file nén mã nguồn và file `.sha256` từ [Releases](https://github.com/vku2-open-source-2026/junctura-clinic/releases). Dùng `sha256sum -c` với file checksum để kiểm tra trước khi giải nén.

Trong thư mục đã giải nén, chạy các lệnh cài đặt và build bên dưới. Sau đó làm theo [hướng dẫn Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md) để chuẩn bị Core và dữ liệu giả lập.

## Bắt đầu nhanh

Junctura Clinic **0.6.0** cần Junctura DX-OS **0.6.0** trở lên.

Cài Git và Node.js 24 (xem `.node-version`). Để chạy cả hệ thống, bạn cần thêm Docker. Khởi động [junctura-dxos](https://github.com/vku2-open-source-2026/junctura-dxos) phiên bản **0.6.0** trở lên bằng `npm run local:up` và chạy `npm run demo:setup` trong [junctura-health](https://github.com/vku2-open-source-2026/junctura-health). Đặt hai repo này cạnh thư mục Clinic. Nếu để junctura-health ở nơi khác, đặt `JUNCTURA_HEALTH_DIR`.

```sh
git clone --branch v0.6.0 https://github.com/vku2-open-source-2026/junctura-clinic.git
cd junctura-clinic
npm ci                # cài thư viện máy chủ từ lockfile
npm run web:install   # cài thư viện giao diện từ lockfile
npm run build         # build giao diện vào web/dist
npm run seed          # nạp dữ liệu mẫu vào Junctura DX-OS (một lần)
npm start             # chạy máy chủ
```

Bạn cũng có thể dùng bản phát hành [Clinic 0.6.0](https://github.com/vku2-open-source-2026/junctura-clinic/releases/tag/v0.6.0). Tải `junctura-clinic-0.6.0.tar.gz` và `junctura-clinic-0.6.0.tar.gz.sha256`. Kiểm tra bằng `sha256sum -c junctura-clinic-0.6.0.tar.gz.sha256` rồi giải nén bằng `tar -xzf junctura-clinic-0.6.0.tar.gz`. Vào thư mục `junctura-clinic-0.6.0` và chạy các lệnh ở trên, bắt đầu từ `npm ci`.

Mở <http://localhost:5181> và đăng nhập bằng `ysi.tramyte`. Mật khẩu demo nằm trong `.junctura/demo/accounts.env` của junctura-health.

Để lấy số bằng điện thoại, đặt `HOST=0.0.0.0` rồi mở Clinic bằng địa chỉ mạng nội bộ của máy (ví dụ `http://192.168.1.10:5181`). Vào **Hàng chờ → QR** rồi dùng điện thoại quét mã. Mã QR dùng đúng địa chỉ bạn đang mở.

Cài Docker, khởi động Junctura DX-OS trên máy bạn (`npm run local:up`) và chạy `demo:setup` trong junctura-health. Sau đó chạy Compose.

```sh
docker compose up --build
```

Trên máy chủ, dùng cùng file thông tin demo để chạy `npm run seed` một lần rồi mở <http://localhost:5181>.

Compose build image nhiều giai đoạn từ [`Dockerfile`](Dockerfile) và chạy container bằng tài khoản không có quyền root. Container lấy file thông tin demo từ thư mục junctura-health được gắn ở chế độ chỉ đọc. Nếu junctura-health nằm ở nơi khác, đặt `JUNCTURA_HEALTH_DIR` trước khi chạy Compose. Mọi bản ghi nằm trong Junctura DX-OS nên cấu hình này không dùng volume dữ liệu.

Cấu hình Docker này chưa bật phần cung cấp năng lực. Phần này cần chứng chỉ TLS. Dùng `npm start` nếu cần cho Hospital và Pharmacy gọi Clinic.

Khi phát triển giao diện, chạy `npm run dev:server` để mở API ở cổng 5191 và `npm run dev` để mở giao diện ở cổng 5181. Máy chủ giao diện tự chuyển yêu cầu `/api` sang cổng 5191.

### Lệnh thường dùng

| Lệnh | Tác dụng |
| --- | --- |
| `npm start` | Chạy máy chủ và giao diện đã build |
| `npm run build` | Build giao diện vào `web/dist` |
| `npm run dev:server` · `npm run dev` | Chạy API và giao diện ở chế độ phát triển |
| `npm run seed` | Nạp dữ liệu mẫu vào Junctura DX-OS qua API Core |
| `npm run check` | Kiểm tra cú pháp mã nguồn |
| `npm run check:storage` | Chặn SQLite và mọi thao tác ghi file dữ liệu trong `server/` |
| `npm run check:reuse` | Kiểm tra tuân thủ REUSE 3.3 (cần `pip install -r requirements-reuse.txt`) |
| `npm test` · `npm run web:test` | Kiểm thử máy chủ · kiểm thử giao diện |

## Cấu hình

Máy chủ đọc cấu hình kết nối từ `.junctura/demo/junctura-clinic.env` do `demo:setup` tạo. Xem các biến trong file mẫu [`.env.example`](.env.example). Nếu thiếu biến, máy chủ báo tên biến đó. Giá trị đặt trực tiếp trong môi trường luôn được ưu tiên hơn giá trị trong file.

| Biến | Ý nghĩa | Mặc định |
| --- | --- | --- |
| `JUNCTURA_HEALTH_DIR` | Vị trí repo junctura-health (thông tin demo, danh mục chẩn đoán mẫu và dữ liệu cho `npm run seed`) | `../junctura-health` |
| `JUNCTURA_URL`, `JUNCTURA_APP_CLIENT_ID`, `JUNCTURA_APP_CLIENT_SECRET` | Địa chỉ Junctura DX-OS và thông tin ứng dụng backend để đọc/ghi `/v2/data` (và gọi năng lực) | đọc từ file thông tin demo |
| `PORT`, `HOST` | Địa chỉ lắng nghe của giao diện và API | `5181`, `127.0.0.1` |
| `JUNCTURA_ISSUER_INTERNAL` | Địa chỉ dùng để lấy khóa xác thực khi địa chỉ công khai của Junctura không truy cập được từ nơi chạy Clinic (ví dụ trong container). Token vẫn được kiểm tra theo địa chỉ công khai | bằng `JUNCTURA_ISSUER` |
| `JUNCTURA_CONSOLE_URL` | Địa chỉ công khai của console Junctura dùng cho nút Xem nguồn gốc. Cần đặt cùng `JUNCTURA_APP_ID` | không có |
| `JUNCTURA_APP_ID` | UUID của ứng dụng Clinic đã đăng ký trong Junctura, khác với mã OAuth client | không có |
| `PROVIDER_TLS_CERT`, `PROVIDER_TLS_KEY` | Chứng chỉ và khóa để Junctura gọi Clinic qua HTTPS. Tạo bằng `npm run provider:pki -- clinic` trong junctura-dxos. Nếu thiếu, Clinic không cung cấp năng lực | không có |
| `PROVIDER_PORT`, `PROVIDER_BIND` | Cổng và địa chỉ của phần cung cấp năng lực | `8443`, `127.0.0.1` |
| `AI_SUMMARY_URL`, `AI_SUMMARY_KEY`, `AI_SUMMARY_MODEL` | Dịch vụ tóm tắt AI (chat completions tương thích OpenAI). Thiếu thì tính năng không bật được | không có |

<details>
<summary>Ví dụ bật tóm tắt AI bằng Groq</summary>

```powershell
$env:AI_SUMMARY_URL="https://api.groq.com/openai/v1/chat/completions"
$env:AI_SUMMARY_KEY="<khóa của bạn>"
$env:AI_SUMMARY_MODEL="openai/gpt-oss-120b"
npm start
```

Sau đó vào **Cài đặt**, chọn "Bật tóm tắt tự động" rồi chọn "Dùng mô hình AI để tóm tắt". Clinic gọi API Groq qua HTTPS. Ứng dụng không chứa mã hay mô hình của bên thứ ba. Khóa chỉ nằm trong biến môi trường.

</details>

## Công nghệ

| Thành phần | Công nghệ |
| --- | --- |
| Máy chủ | Node.js 24 (không dùng framework), [`@junctura/server-client`](https://www.npmjs.com/package/@junctura/server-client), [`@junctura/health-contracts`](https://www.npmjs.com/package/@junctura/health-contracts) |
| Lưu trữ | Clinic truy cập Junctura DX-OS qua `@junctura/server-client` (`/v2/data`). Mỗi bảng tương ứng với một collection `clinic_*`. Clinic khai báo schema khi khởi động |
| Giao diện | React 19, Vite, TypeScript, [`@junctura/health-ui`](https://www.npmjs.com/package/@junctura/health-ui), `qrcode` (MIT) |
| Dữ liệu mẫu | junctura-health cung cấp dữ liệu của 50 người bệnh giả lập ở Đà Nẵng. Lệnh `npm run seed` nạp dữ liệu một lần qua API Core. Ngày tháng trong dữ liệu được dời để ngày demo trùng với hôm nay. Máy chủ không đọc dữ liệu seed |
| Đóng gói, CI | npm, Docker, GitHub Actions |

Dự án khai báo thư viện bên thứ ba trong `package.json` và `package-lock.json`. Khi cài, npm tải thư viện từ registry. Repo không chứa bản sao mã nguồn của các thư viện này. Xem phiên bản và giấy phép trong [THIRD-PARTY.md](THIRD-PARTY.md).

## Tài liệu

[API](docs/API.md) · [Cấu hình](docs/CONFIGURATION.md) · [Kiểm thử](docs/TESTING.md)

| | |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Quy trình đóng góp, quy tắc bắt buộc |
| [CHANGELOG.md](CHANGELOG.md) | Lịch sử thay đổi |
| [SECURITY.md](SECURITY.md) | Cách báo lỗ hổng bảo mật |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Quy tắc ứng xử |
| [THIRD-PARTY.md](THIRD-PARTY.md) | Thư viện bên thứ ba, giấy phép, dịch vụ ngoài tùy chọn |
| [`.env.example`](.env.example) | Mẫu biến môi trường |
| [Tính năng từng ứng dụng](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/APPS.md) | Phạm vi Clinic và ranh giới phần AI |
| [Hợp đồng năng lực](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts) | Dữ liệu vào, ra, mục đích được phép |
| [Junctura DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos) | Định danh, đồng thuận, vé gọi và nhật ký ở tầng 1 |

## Cấu trúc thư mục

```text
server/         API, kho Core, phân quyền, năng lực, báo cáo, tóm tắt, danh mục
server/catalog/ danh mục thuốc mẫu (JSON)
web/            giao diện React (web/src)
tests/          kiểm thử máy chủ (client Core giả)
scripts/        kiểm tra cú pháp/REUSE/lưu trữ và nạp dữ liệu mẫu qua API Core
docs/assets/    logo
Dockerfile      ảnh container (build nhiều giai đoạn)
compose.yaml    chạy Clinic bằng Docker
```

## Kiểm thử

```sh
npm run check          # cú pháp
npm run check:storage  # không có SQLite/ghi file dữ liệu trong server/
npm run check:reuse    # REUSE 3.3
npm test               # máy chủ: API, phân quyền, năng lực, hàng chờ, báo cáo, AI
npm run web:test       # giao diện: hồ sơ, tiếp đón, báo cáo, lấy số, bảng số
```

GitHub Actions chạy các lệnh này ở mỗi Pull Request.

## Đóng góp

Dự án hoan nghênh mọi đóng góp. Bạn có thể báo lỗi hoặc gửi đề xuất tại [Issues](https://github.com/vku2-open-source-2026/junctura-clinic/issues). Nếu phát hiện lỗ hổng bảo mật, làm theo [SECURITY.md](SECURITY.md).

Trước khi gửi Pull Request, đọc [CONTRIBUTING.md](CONTRIBUTING.md) và [Quy tắc ứng xử](CODE_OF_CONDUCT.md). Viết commit theo chuẩn Conventional Commits. Không commit file `.env` hay khóa bí mật. Xem lịch sử thay đổi trong [CHANGELOG.md](CHANGELOG.md).

## Giấy phép

Junctura Clinic là phần mềm tự do, phát hành theo [Apache License 2.0](LICENSE), một giấy phép nguồn mở được OSI phê chuẩn. Copyright 2026 Junctura Contributors.

Bạn có thể dùng, sửa đổi và phân phối lại phần mềm, kể cả cho mục đích thương mại, miễn là giữ thông báo bản quyền và giấy phép, đồng thời ghi rõ các thay đổi. Giấy phép cũng cấp quyền sử dụng bằng sáng chế liên quan và không kèm bảo hành.

<!-- REUSE-IgnoreStart -->
- Mỗi file mã nguồn ghi giấy phép ở đầu file bằng [SPDX](https://spdx.dev/) (`SPDX-License-Identifier: Apache-2.0`). Với file không hỗ trợ chú thích (JSON, dữ liệu), dự án khai báo giấy phép trong [REUSE.toml](REUSE.toml). Dùng `reuse lint` để kiểm tra việc tuân thủ chuẩn [REUSE 3.3](https://reuse.software/).
<!-- REUSE-IgnoreEnd -->
- Xem toàn văn giấy phép trong [LICENSE](LICENSE) và thông báo bản quyền trong [NOTICE](NOTICE).
- Mỗi thành phần bên thứ ba giữ giấy phép nguồn mở riêng. Dự án khai báo các thành phần này trong `package.json` và cài từ registry, không chép hay sửa mã nguồn của chúng. Xem danh sách, phiên bản và giấy phép trong [THIRD-PARTY.md](THIRD-PARTY.md). Dịch vụ AI bên ngoài (tùy chọn, mặc định tắt) không thuộc phạm vi giấy phép này.
