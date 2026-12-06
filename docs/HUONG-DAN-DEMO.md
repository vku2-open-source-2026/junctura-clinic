<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Hướng dẫn demo Junctura Clinic

Demo dùng 50 hồ sơ giả lập tại Đà Nẵng từ Health. Lệnh nạp dịch ngày của các bản ghi theo ngày nạp demo và đưa dữ liệu vào DX-OS. Máy chủ đọc dữ liệu từ Core. Lịch nhắc tiêm dùng bộ lịch mẫu của demo và chỉ phục vụ trình diễn.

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

Khởi động DX-OS bằng `npm run local:up` trong repo `junctura-dxos` sau khi làm các bước chuẩn bị của Suite. Trong repo `junctura-health`, chạy `npm run demo:setup` để tạo tài khoản, đăng ký ứng dụng và ghi cấu hình demo. Dùng [hướng dẫn Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md) cho các bước chuẩn bị và phiên bản tương ứng. Đặt `JUNCTURA_HEALTH_DIR` nếu checkout Health nằm ngoài đường dẫn mặc định `../junctura-health`.

Trong môi trường demo cục bộ, tạo chứng chỉ cho Clinic trong repo DX-OS.

```bash
npm run provider:pki -- clinic
```

Cấu hình `PROVIDER_TLS_CERT` và `PROVIDER_TLS_KEY` trong Clinic để trỏ tới cặp tệp của `clinic.provider.internal`. Khởi động Clinic bằng `npm start` với địa chỉ và cổng TLS mà DX-OS có thể truy cập. Làm theo chỉ dẫn của lệnh tạo chứng chỉ để DX-OS tin cậy CA cục bộ và kết nối đúng địa chỉ năng lực.

## Dùng bản phát hành

Chọn phiên bản Clinic trong [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json). Khi phiên bản đó đã phát hành, tải gói `junctura-clinic-<phiên-bản>.tar.gz` và tệp `.tar.gz.sha256` tương ứng từ [Releases](https://github.com/vku2-open-source-2026/junctura-clinic/releases).

Ví dụ kiểm checksum trước khi giải nén gói cho phiên bản 0.6.0.

```bash
sha256sum -c junctura-clinic-0.6.0.tar.gz.sha256 &&
  tar -xzf junctura-clinic-0.6.0.tar.gz
```

Mở thư mục vừa giải nén và tiếp tục từ bước `npm ci` trong [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh).

## Chạy Clinic bằng Docker Compose

Chuẩn bị DX-OS và Health như trên. Nạp dữ liệu bằng `npm run seed` một lần từ repo Clinic trên máy chủ, với cấu hình demo. Sau đó khởi động Compose từ repo Clinic.

```bash
docker compose up --build
```

Mở <http://localhost:5181>. [Dockerfile](../Dockerfile) dựng ảnh nhiều giai đoạn và chạy bằng người dùng `node`. [Cấu hình Compose](../compose.yaml) gắn repo Health ở chế độ chỉ đọc để lấy thông tin demo. Các bản ghi vẫn nằm trên DX-OS nên Compose không cấp volume dữ liệu. Nếu Health ở vị trí khác, đặt `JUNCTURA_HEALTH_DIR` trên máy chủ trước khi chạy.

Container mặc định gọi Core tại `http://host.docker.internal:8080`. Có thể đặt `JUNCTURA_URL_INTERNAL` để đổi địa chỉ gọi Core và `JUNCTURA_ISSUER_INTERNAL` để đổi địa chỉ lấy khóa xác minh OIDC. Địa chỉ công khai trong trình duyệt lấy từ cấu hình demo. Compose riêng của Clinic mở cổng HTTP. Để Hospital và Pharmacy gọi Clinic trong demo, dùng bước cấu hình TLS ở trên hoặc cấu hình của Suite.

## Dùng điện thoại lấy số

1. Chạy Clinic trên địa chỉ mạng nội bộ. Khi đăng nhập trên chính máy chạy Clinic, vẫn dùng <http://localhost:5181> theo cấu hình demo.

   ```bash
   HOST=0.0.0.0 npm start
   ```

2. Vào **Hàng chờ khám → Mã QR và bảng số**, chọn điểm khám và sao chép liên kết lấy số. Trang tạo QR dùng địa chỉ đang mở. Khi chia sẻ qua mạng nội bộ, dùng địa chỉ máy chạy Clinic thay cho `localhost`, chẳng hạn `http://192.168.1.10:5181`, và giữ nguyên phần `/lay-so?station=…`. Liên kết bảng số dùng `/bang-so?station=…`.
3. Mở liên kết trên điện thoại cùng mạng. Họ tên và năm sinh phải khớp đúng một hồ sơ đã đăng ký. Người dân nhận số thứ tự và có thể xem lượt gọi trên bảng số.

## Bàn giao phiếu chuyển tuyến

1. Y sĩ mở **Người bệnh**, chọn hồ sơ và bấm **Lập phiếu chuyển tuyến**.
2. Mở phiếu và chép mã định danh Junctura của người bệnh cùng mã phiếu từ mục **Mã tra cứu tại Hospital**. Nếu phiếu chưa có mã định danh Junctura, đề nghị người bệnh cung cấp. Dùng **In phiếu** nếu cần bản giấy.
3. Hospital tra phiếu bằng `referral-summary` qua DX-OS. Clinic dùng vé để xác định người bệnh và mã phiếu để xác định phiếu cần trả.
4. Xem trạng thái phiếu tại Clinic. Ba trạng thái lưu được là `issued` (đã lập), `received` (đã tiếp nhận) và `cancelled` (đã hủy). Phiếu đã hủy được đánh dấu khi in và bị loại khỏi kết quả tra cứu.

Các trạng thái nhật ký năng lực gồm `answered`, `refused:<lý do>`, `no_record` và `data_error`. Số lượt và thời điểm xem phiếu được tính từ các lần trả `referral-summary` thành công. Luồng bốn vai của Workspace bắt đầu bằng hồ sơ mở trực tiếp trong Workspace. [Các kịch bản Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md).

## Tùy chọn tóm tắt hồ sơ

Tóm tắt tự động tắt mặc định. Sau khi bật trong **Cài đặt**, Clinic tạo tóm tắt theo quy tắc cố định. Người vận hành có thể cấu hình dịch vụ mô hình tương thích API chat completions và bật thêm **Dùng mô hình AI để tóm tắt** trong cài đặt của trạm. Khi dịch vụ lỗi, Clinic dùng lại bản tóm tắt theo mẫu.

| Biến | Bắt buộc | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `AI_SUMMARY_URL` | Có nếu dùng dịch vụ mô hình | Không đặt | URL endpoint HTTPS. Máy chủ cũng chấp nhận HTTP trên địa chỉ loopback. |
| `AI_SUMMARY_KEY` | Khi dịch vụ yêu cầu xác thực | Không đặt | Khóa API được gửi dưới dạng Bearer token. |
| `AI_SUMMARY_MODEL` | Khi dịch vụ yêu cầu tên mô hình cụ thể | `default` | Tên mô hình được gửi trong yêu cầu. |

Các trường được gửi gồm tuổi, giới và thông tin y khoa như lý do khám và chẩn đoán. Clinic loại các trường tên, điện thoại, địa chỉ, mã hồ sơ và ngày sinh khỏi nội dung chuẩn bị để gửi. Giao diện đánh dấu kết quả do mô hình tạo để nhân viên kiểm tra lại với hồ sơ gốc. Dịch vụ bên ngoài như Groq có điều khoản riêng. [Thành phần bên thứ ba](../THIRD-PARTY.md).
