<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Nhật ký thay đổi

Tài liệu này ghi lại mọi thay đổi đáng chú ý của Junctura Clinic. Nhật ký theo định dạng
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) và dùng cách đánh số phiên bản theo
[Semantic Versioning](https://semver.org/).

## Unreleased

- Build referral bundles with the patient's name, gender, birth year, ongoing conditions and treatment given (health contracts 3.2.0).
- Register Core-compatible FHIR collection schemas after upgrading existing clinical records in place.

- Upgrade health contracts to 3.0.0, store diagnoses and allergens as FHIR text, and check prescriptions against registry drug groups.

- Store clinical data as validated FHIR R4 resources, provide FHIR referral and allergy bundles, and route referrals to the selected hospital.

## 0.6.0

- Dùng chung số phiên bản của Junctura Suite khi phát hành thành phần này.
- Đưa đầy đủ thông báo giấy phép của các thư viện chạy trên trình duyệt và phông chữ vào bản dựng. Kiểm tra các thông báo này trong image chạy ứng dụng.
- Gợi ý chẩn đoán từ danh mục mẫu của Health và vẫn cho phép nhập thủ công.

## 0.3.1

- Bổ sung tài liệu về quy trình bàn giao khi chuyển tuyến. Kèm thông báo giấy phép phông chữ web và giấy phép dự án trong môi trường chạy ứng dụng.

- Hiển thị cả hai mã tra cứu trên Hospital ngay trong phiếu chuyển tuyến. Nhân viên có quyền có thể sao chép mã và đổi tài khoản khi gặp lỗi truy cập.
- Cho phép nhân viên có quyền xem hồ sơ người bệnh sao chép số điện thoại ngay trên lời nhắc về các mũi tiêm quá hạn.
- Cho phép hoàn tất hoặc loại bỏ số thứ tự đã gọi ngay tại màn hình tiếp nhận.
- Hiển thị ghi chú khám, số lô vắc xin và số điện thoại trong hồ sơ. Hỗ trợ tìm theo số điện thoại hoặc số bảo hiểm.
- Cho phép sửa thông tin nhân khẩu học ngay trong hồ sơ người bệnh và ghi lại thay đổi vào nhật ký kiểm toán.
- Yêu cầu xác nhận khi hủy chuyển tuyến. Đánh dấu bản in của phiếu đã hủy và loại các lượt chuyển tuyến đã hủy khỏi kết quả tra cứu qua capability.
- Kiểm tra tính hợp lệ của số điện thoại và tên chẩn đoán. Bản địa hóa thông tin chi tiết trong nhật ký kiểm toán.
- Giữ lại thông tin dị ứng đã ghi nhận khi ghi đè dữ liệu. Dùng chung logic đối chiếu dị ứng và làm mới cảnh báo dị ứng trong biểu mẫu kê đơn và tiêm chủng.

## [0.3.0] - 2026-12-04

- Thêm liên kết đến nguồn dữ liệu trong phần chi tiết người bệnh và chuyển tuyến khi đã cấu hình Junctura Console.
- Chỉ đọc trạng thái Core một lần để trả lời mỗi lệnh gọi capability. Đánh số các mục nhật ký kiểm toán chỉ dựa vào bộ sưu tập nhật ký. Nhờ vậy, `referral-summary` phản hồi trong giới hạn 3 giây.

## [0.2.1] - 2026-12-01

### Sửa lỗi

- Lưu trữ qua `/v2/data` của Junctura DX-OS. Khai báo các bộ sưu tập `clinic_*` khi khởi động, dùng `Idempotency-Key` khi tạo và `If-Match` khi cập nhật. Bỏ SQLite cục bộ, `CLINIC_DB`, thư mục dữ liệu và volume dữ liệu. Nạp hồ sơ mẫu bằng `npm run seed`.

## [0.2.0] - 2026-12-01

- Yêu cầu Junctura DX-OS 0.3.0.
- Nâng cấp lên Junctura DX-OS 0.3. Vé gọi capability chấp nhận ngữ cảnh `exceptionalAccess` của phiên bản 0.3.
- `0.0.0` là phiên bản khởi tạo để phát triển, chưa từng được gắn thẻ hay phát hành. `0.1.0` được phát hành với thẻ `v0.1.0`.

## 0.1.0 - 2026-11-12

### Thay đổi

- **Đồng bộ giao diện web với Junctura Console** (`@junctura/health-ui` 0.3.0). Dùng thanh bên nổi và thanh trên cùng có đường dẫn điều hướng, với tên người bệnh đang xem ở cấp cuối, cùng nhãn dữ liệu mẫu. Màn hình Hôm nay có các thẻ thống kê kèm biểu tượng và gợi ý. Dùng `rounded-lg` trên toàn bộ giao diện.
- **Trang công khai** có đầy đủ các phần giới thiệu lợi ích, cách hoạt động, đối tượng sử dụng, thông tin tạo niềm tin, câu hỏi và lời kêu gọi hành động. Nút "Đăng nhập" mở thẳng trang đăng nhập Junctura. Trang thông báo theo kiểu Console chỉ xuất hiện khi đăng nhập thất bại hoặc phiên hết hạn. Người dùng vẫn chỉ nhập thông tin đăng nhập trên trang Junctura.

### Thêm mới

- **Docker** có `Dockerfile` dựng qua nhiều giai đoạn và chạy bằng tài khoản không có quyền root. Dùng `compose.yaml` để chạy Clinic cùng Junctura DX-OS cục bộ. Biến tùy chọn mới `JUNCTURA_ISSUER_INTERNAL` cho phép máy chủ lấy khóa ký từ một địa chỉ khác với địa chỉ công khai của bên phát hành. Máy chủ vẫn xác minh token theo bên phát hành công khai.
- **Chính sách dự án** gồm `SECURITY.md`, `CODE_OF_CONDUCT.md` và `THIRD-PARTY.md`. NOTICE dẫn chiếu đến các tài liệu này.
- **Tiếp nhận** bổ sung số bảo hiểm y tế (BHYT) trên hồ sơ. Tự động ưu tiên trẻ dưới 6 tuổi và người từ 60 tuổi trở lên. Trang tự lấy số `/lay-so` có mã QR để mở trên điện thoại. Trang này và bảng phòng chờ `/bang-so` chỉ hiển thị số thứ tự. Các endpoint công khai giới hạn tần suất yêu cầu và chỉ phản hồi khi họ tên và năm sinh khớp đúng một hồ sơ.
- **Theo dõi chuyển tuyến** hiển thị trạng thái đã lập phiếu, đã tiếp nhận, đã hoàn tất hoặc đã hủy. Dựa trên các lệnh gọi `referral-summary` đã được trả lời, hệ thống cho biết bệnh viện đã đọc phiếu qua Junctura hay chưa, đọc bao nhiêu lần và vào lúc nào.
- **Danh mục** cung cấp gợi ý chẩn đoán và thuốc trong biểu mẫu khám, dựa trên các danh sách mẫu ngắn.
- **Báo cáo** dành cho quản lý trạm, dùng quyền mới `report`. Báo cáo chỉ hiển thị số liệu đếm, gồm số ca theo ngày, nhóm bệnh, phường, nhóm tuổi và số lượt tiêm chủng. Có thể tải xuống dưới dạng CSV.
- **Điểm làm việc** cho phép một cơ sở có nhiều điểm làm việc, mỗi điểm có hàng đợi riêng. Có trang quản lý các điểm làm việc.
- **Khung tóm tắt bằng AI** mặc định tắt. Tính năng này cần `AI_SUMMARY_URL/KEY/MODEL` và loại thông tin định danh khỏi nội dung gửi cho AI. Bản tóm tắt có nhãn "cần xem lại". Khi gặp lỗi, hệ thống dùng bản tóm tắt theo mẫu. Thêm thư viện `qrcode` (MIT).

- **Thẻ "Nhật ký Junctura"** dành cho quản lý trạm. Thẻ hiển thị mọi lệnh gọi capability mà ứng dụng khác thực hiện qua Junctura. Mỗi mục hiển thị capability, mục đích, dấu hiệu khẩn cấp, hồ sơ của người được tra cứu và kết quả (đã trả lời, bị từ chối kèm lý do, hoặc không có hồ sơ). Thêm `GET /api/junctura-calls`, yêu cầu quyền `audit.read`. Nhật ký kiểm toán lưu từng lệnh gọi dưới dạng có cấu trúc, gồm capability, mục đích và kết quả. Nhật ký này không lưu nội dung hồ sơ. Các lệnh gọi không còn xuất hiện trong nhật ký thao tác của nhân viên.
- **Clinic cung cấp bốn capability qua Junctura** gồm `pre-visit-summary`, `allergy-list`, `vaccination-history` và `referral-summary` (`POST /capabilities/<slug>`, HTTPS). Mỗi lệnh gọi dùng vé một lần qua `@junctura/server-client` và kiểm tra mục đích, quy tắc khẩn cấp cùng người được chỉ định trên vé. Phản hồi trả về đúng cấu trúc `{ output }` theo `@junctura/health-contracts` 1.1.0. Danh sách dị ứng trống trả về `not-recorded`, trừ khi nhân viên xác nhận "không có dị ứng đã biết" (`none-known`). Nhật ký kiểm toán ghi mọi lệnh gọi kèm mục đích và không lưu nội dung y tế. Tính năng được bật khi có `PROVIDER_TLS_CERT`/`PROVIDER_TLS_KEY` cùng thông tin xác thực dùng cho bản demo. Khi thiếu cấu hình này, ứng dụng vẫn chạy như trước.
- Thêm hai thư viện đầu tiên cần khi chạy ứng dụng, `@junctura/server-client` và `@junctura/health-contracts`. Phiên bản được khóa trong `package-lock.json` (`npm ci`).
- **Clinic có thể vận hành như một trạm y tế** (Issue #5). Lưu dữ liệu trong SQLite bằng `node:sqlite`, dùng `CLINIC_DB` và không cần thêm thư viện. Dữ liệu khởi tạo chỉ được nạp một lần. Hàng đợi tiếp nhận hỗ trợ thêm người bệnh mới có cảnh báo trùng, cấp số theo ngày, gọi và hủy số. Hồ sơ khám lưu chỉ số sinh tồn, chẩn đoán, đơn thuốc và lời dặn. Khi có xung đột với thông tin dị ứng, người dùng phải nêu lý do nếu muốn tiếp tục. Cho phép sửa thông tin dị ứng, bệnh mạn tính và thuốc đang dùng. Trạng thái "chưa ghi nhận" không bao giờ hiển thị thành "không có". Hệ thống tự xác định số thứ tự mũi tiêm khi ghi nhận tiêm chủng và hỗ trợ lập phiếu chuyển tuyến để in. Nhật ký kiểm toán có trang riêng và ghi ai làm gì, khi nào, trên hồ sơ nào. Phần cài đặt mặc định tắt tóm tắt bằng AI và dùng bản tóm tắt theo quy tắc, không cần mô hình. Quyền được phân theo vai trò. Nhân viên tiếp nhận không có quyền ghi thông tin khám. Có thông báo lỗi kiểm tra dữ liệu bằng tiếng Việt và các bài kiểm thử máy chủ, giao diện.
- **Giao diện web của Clinic được xây dựng lại trên `@junctura/health-ui`**. Có trang giới thiệu và khung ứng dụng hỗ trợ tìm nhanh người bệnh bằng `/` hoặc Ctrl+K. Màn hình **Hôm nay** hiển thị số liệu, việc cần xử lý, các lượt khám và chuyển tuyến gần đây. Danh sách người bệnh lọc được theo tình trạng dị ứng, người cao tuổi và trẻ nhỏ. Hồ sơ người bệnh có các thẻ tổng quan, thuốc, tiêm chủng, chuyển tuyến và lịch sử. Cảnh báo dị ứng luôn nằm ở đầu hồ sơ. Có danh sách Tiêm chủng và Chuyển tuyến, giao diện sáng và tối, tùy chỉnh cỡ chữ và bố cục cho điện thoại.
- **API đọc dữ liệu** gồm `GET /api/overview`, `/api/vaccinations` và `/api/referrals`. Ngày đến hạn tiêm dựa trên lịch mẫu ngắn và không dùng làm hướng dẫn lâm sàng.
- **Quy tắc hiển thị dị ứng**. Danh sách dị ứng trống hiển thị là "chưa ghi nhận" và không bao giờ hiển thị là "không có dị ứng".

- **Máy chủ và giao diện web của Clinic** hỗ trợ đăng nhập qua Junctura bằng OpenID Connect với PKCE. Máy chủ xác minh token RS256 bằng khóa của bên phát hành và chỉ cho nhân viên phòng khám đăng nhập. Danh sách người bệnh hỗ trợ tìm kiếm không phân biệt dấu. Hồ sơ hiển thị dị ứng kèm cảnh báo dị ứng nghiêm trọng, bệnh mạn tính, thuốc, lượt khám, tiêm chủng và chuyển tuyến. Ứng dụng đọc bộ dữ liệu giả lập từ bản sao mã nguồn junctura-health và dịch chuyển các mốc ngày theo ngày hiện tại. Máy chủ không cần thư viện khi chạy. Giao diện dùng React 19, Vite và Tailwind CSS, cài đặt theo `web/package-lock.json`.

- **Thiết lập nền tảng cho kho mã** gồm giấy phép Apache-2.0, dòng khai báo SPDX, siêu dữ liệu REUSE, NOTICE, các lệnh kiểm tra kho mã (`npm run check`, `npm run check:reuse`), CI, mẫu issue và pull request, cùng hướng dẫn đóng góp.
