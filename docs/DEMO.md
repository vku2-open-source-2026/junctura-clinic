<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Hướng dẫn demo Junctura Clinic

Demo dùng 50 hồ sơ giả lập tại Đà Nẵng do Health cung cấp. Khi nạp dữ liệu vào DX-OS, lệnh nạp dời ngày trong các bản ghi theo ngày chạy lệnh. Máy chủ đọc dữ liệu từ Core. Phần nhắc tiêm dùng lịch mẫu, chỉ để trình diễn.

## Giao diện demo

| Công việc | Ảnh chụp |
| --- | --- |
| Hôm nay | [Việc cần xử lý trong ngày](screenshots/01-today.png) |
| Tiếp đón | [Hàng chờ và thứ tự ưu tiên](screenshots/02-queue.png) |
| Hồ sơ | [Thanh dị ứng, thẻ BHYT và nhắc tiêm](screenshots/03-record.png) |
| Chuyển tuyến | [Trạng thái phiếu và số lượt Hospital tra cứu](screenshots/04-referral-tracking.png) |
| Báo cáo | [Số liệu tổng hợp và tải CSV](screenshots/05-reports.png) |
| Chia sẻ | [Nhật ký các yêu cầu qua Junctura](screenshots/06-junctura-log.png) |
| Tự phục vụ | [Màn hình chờ](screenshots/08-waiting-board.png), [lấy số trên điện thoại](screenshots/09-self-service-phone.png) |

## Chuẩn bị Core và Health

Xem các bước chuẩn bị và phiên bản tương ứng trong [hướng dẫn Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md). Sau khi chuẩn bị xong, chạy `npm run local:up` trong repo `junctura-dxos` để khởi động DX-OS. Trong repo `junctura-health`, chạy `npm run demo:setup` để tạo tài khoản, đăng ký ứng dụng và ghi cấu hình demo. Đường dẫn mặc định tới repo Health là `../junctura-health`. Nếu repo nằm ở chỗ khác, đặt `JUNCTURA_HEALTH_DIR`.

Nếu chạy demo cục bộ, vào repo DX-OS và tạo chứng chỉ cho Clinic.

```bash
npm run provider:pki -- clinic
```

Trong cấu hình Clinic, đặt `PROVIDER_TLS_CERT` và `PROVIDER_TLS_KEY` trỏ tới cặp tệp của `clinic.provider.internal`. Chạy `npm start` với địa chỉ và cổng TLS mà DX-OS có thể truy cập. Làm theo hướng dẫn của lệnh tạo chứng chỉ để DX-OS tin cậy CA cục bộ và kết nối đúng địa chỉ của năng lực.

## Dùng bản phát hành

Chọn phiên bản Clinic trong [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json). Khi phiên bản đó đã phát hành, tải gói `junctura-clinic-<phiên-bản>.tar.gz` và tệp `.tar.gz.sha256` tương ứng từ [Releases](https://github.com/vku2-open-source-2026/junctura-clinic/releases).

Với phiên bản 0.6.0, kiểm tra checksum rồi giải nén gói bằng lệnh sau.

```bash
sha256sum -c junctura-clinic-0.6.0.tar.gz.sha256 &&
  tar -xzf junctura-clinic-0.6.0.tar.gz
```

Vào thư mục vừa giải nén, rồi làm tiếp từ bước `npm ci` trong [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh).

## Chạy Clinic bằng Docker Compose

Chuẩn bị DX-OS và Health như trên. Trên máy chủ, vào repo Clinic và chạy `npm run seed` một lần với cấu hình demo để nạp dữ liệu. Khởi động Compose ngay trong repo này.

```bash
docker compose up --build
```

Mở <http://localhost:5181>. [Dockerfile](../Dockerfile) build image qua nhiều giai đoạn. Container chạy với user `node`. [Cấu hình Compose](../compose.yaml) gắn repo Health ở chế độ chỉ đọc để lấy thông tin demo. Các bản ghi nằm trên DX-OS nên Compose không tạo volume dữ liệu. Nếu Health ở thư mục khác, đặt `JUNCTURA_HEALTH_DIR` trên máy chủ trước khi chạy.

Theo mặc định, container gọi Core tại `http://host.docker.internal:8080`. Muốn đổi địa chỉ gọi Core, đặt `JUNCTURA_URL_INTERNAL`. Muốn đổi địa chỉ lấy khóa xác minh OIDC, đặt `JUNCTURA_ISSUER_INTERNAL`. Trình duyệt dùng địa chỉ công khai trong cấu hình demo. Cấu hình Compose riêng của Clinic mở cổng HTTP. Để Hospital và Pharmacy gọi được Clinic trong demo, cấu hình TLS theo hướng dẫn ở trên hoặc dùng cấu hình của Suite.

## Dùng điện thoại lấy số

1. Chạy Clinic trên địa chỉ mạng nội bộ. Khi đăng nhập trên chính máy chạy Clinic, vẫn dùng <http://localhost:5181> theo cấu hình demo.

   ```bash
   HOST=0.0.0.0 npm start
   ```

2. Vào **Hàng chờ khám → Mã QR và bảng số**, chọn điểm khám rồi sao chép liên kết lấy số. Trang tạo mã QR dựa trên địa chỉ đang mở. Khi chia sẻ qua mạng nội bộ, thay `localhost` bằng địa chỉ máy chạy Clinic, ví dụ `http://192.168.1.10:5181`. Giữ nguyên phần `/lay-so?station=…`. Liên kết bảng số dùng `/bang-so?station=…`.
3. Người dân mở liên kết trên điện thoại kết nối cùng mạng. Họ tên và năm sinh phải khớp với đúng một hồ sơ đã đăng ký. Khi nhận được số thứ tự, họ có thể xem lượt gọi trên bảng số.

## Bàn giao phiếu chuyển tuyến

1. Y sĩ mở **Người bệnh**, chọn hồ sơ và bấm **Lập phiếu chuyển tuyến**.
2. Mở phiếu, vào mục **Mã tra cứu tại Hospital** rồi chép mã định danh Junctura của người bệnh và mã phiếu. Nếu phiếu thiếu mã định danh Junctura, hỏi người bệnh mã này. Nếu cần bản giấy, bấm **In phiếu**.
3. Hospital gọi `referral-summary` qua DX-OS để tra phiếu. Clinic xác định người bệnh theo vé và tìm phiếu cần trả theo mã phiếu.
4. Xem trạng thái phiếu trong Clinic. Clinic lưu được ba trạng thái: `issued` (đã lập), `received` (đã tiếp nhận) và `cancelled` (đã hủy). Khi in, Clinic đánh dấu phiếu đã hủy. Kết quả tra cứu bỏ qua các phiếu này.

Nhật ký năng lực ghi các trạng thái `answered`, `refused:<lý do>`, `no_record` và `data_error`. Clinic dựa vào các lần trả `referral-summary` thành công để tính số lượt và thời điểm xem phiếu. Để bắt đầu luồng bốn vai của Workspace, mở hồ sơ trực tiếp trong Workspace. Xem thêm [Các kịch bản Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md).

## Tùy chọn tóm tắt hồ sơ

Clinic mặc định tắt tính năng tóm tắt tự động. Khi người vận hành bật tính năng này trong **Cài đặt**, Clinic tạo bản tóm tắt theo quy tắc cố định. Để dùng AI, người vận hành có thể cấu hình dịch vụ mô hình tương thích với API chat completions rồi bật **Dùng mô hình AI để tóm tắt** trong cài đặt của trạm. Nếu dịch vụ gặp lỗi, Clinic quay về cách tóm tắt theo mẫu.

| Biến | Bắt buộc | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `AI_SUMMARY_URL` | Có nếu dùng dịch vụ mô hình | Không đặt | URL HTTPS của endpoint. Máy chủ cũng chấp nhận HTTP trên địa chỉ loopback. |
| `AI_SUMMARY_KEY` | Khi dịch vụ yêu cầu xác thực | Không đặt | Clinic gửi khóa API dưới dạng Bearer token. |
| `AI_SUMMARY_MODEL` | Khi dịch vụ yêu cầu tên mô hình cụ thể | `default` | Clinic gửi tên mô hình này trong yêu cầu. |

Clinic gửi tuổi, giới và thông tin y khoa như lý do khám và chẩn đoán. Dữ liệu gửi đi đã bỏ các trường tên, điện thoại, địa chỉ, mã hồ sơ và ngày sinh. Giao diện đánh dấu bản tóm tắt do mô hình tạo để nhân viên đối chiếu với hồ sơ gốc. Các dịch vụ bên ngoài như Groq có điều khoản riêng. Xem [Thành phần bên thứ ba](../THIRD-PARTY.md).
