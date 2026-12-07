<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Đóng góp cho Junctura Clinic

## Quy trình

1. Mở Issue hoặc nhận xử lý một Issue có sẵn.
2. Tạo nhánh từ `main` và đặt tên theo một trong các mẫu sau: `feat/<việc>`, `fix/<việc>`, `docs/<việc>` hoặc `chore/<việc>`.
3. Commit theo [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `chore:`, `test:`.
4. Trước khi push, chạy `npm run check`, `npm run check:reuse` và `npm test`.
5. Mở Pull Request vào `main`. Viết tiêu đề bằng tiếng Anh theo Conventional Commits và viết mô tả bằng tiếng Việt theo mẫu. CI phải chạy thành công. Pull Request cần được một người khác duyệt.

## Quy tắc bắt buộc

- Thêm header SPDX vào đầu mỗi file nguồn. Dùng cú pháp comment của file.

  <!-- REUSE-IgnoreStart -->
  ```js
  // SPDX-FileCopyrightText: 2026 Junctura Contributors
  // SPDX-License-Identifier: Apache-2.0
  ```
  <!-- REUSE-IgnoreEnd -->

  Nếu file không hỗ trợ comment (như JSON hay file dữ liệu), khai báo thông tin SPDX trong `REUSE.toml`.
- Không chép thư viện vào repo. Khai báo thư viện trong `package.json` và commit lockfile. Đừng commit `node_modules/`.
- Chỉ dùng dữ liệu giả lập (xem `junctura-health/seed`). Không dùng dữ liệu người bệnh thật.
- Đừng commit thông tin bí mật như file `.env`, khóa hay token. Dùng `.env.example` để mô tả biến môi trường.
- Hợp đồng năng lực dùng chung nằm ở `junctura-health/contracts`. Khi cần đổi hợp đồng, hãy sửa ở đó trước.
- Ghi những thay đổi đáng chú ý vào mục `Unreleased` của `CHANGELOG.md`.
- Nếu phát hiện lỗ hổng bảo mật, hãy báo riêng theo [SECURITY.md](SECURITY.md) và đừng mở Issue công khai. Mọi người tham gia đều phải tuân thủ [Quy tắc ứng xử](CODE_OF_CONDUCT.md).

## Lưu ý khi chạy `npm run check:reuse`

Công cụ `reuse` (6.2.0) đoán bảng mã của file dựa vào 2048 byte đầu. Nếu phần đầu của README hoặc file tài liệu có nhiều chữ tiếng Việt, công cụ đôi khi đoán sai bảng mã và báo thiếu header SPDX dù file đã có header. Giữ header và thêm một dấu cách vào cuối dòng comment SPDX hoặc chèn vài ký tự ASCII vào phần đầu file. Sau đó chạy lại lệnh kiểm tra.
