<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Đối chiếu nâng cấp Junctura DX-OS 0.3.0

Ứng dụng: `junctura-clinic` (Clinic). Đối chiếu với checkout `ref-dxos` 0.3.0
(`docs/UPGRADE-0.3.md`, `docs/contracts/foundation-api.openapi.json`,
`docs/contracts/capability-api-v1.openapi.json`, `docs/CORE_API.md`). Cột
`file:dòng` trỏ tới mã sau khi nâng cấp; các lời gọi nằm trong SDK được ghi
theo chỗ ứng dụng gọi SDK và phiên bản SDK đang dùng.

## Tóm tắt

Clinic giữ dữ liệu khám trong các collection `clinic_*` của chính mình trên
Core qua `/v2/data` (schema khai báo desired-state bằng `/v2/data-schemas`), không
dùng SQLite hay file dữ liệu cục bộ. Ứng dụng dùng Junctura để:

1. đăng nhập nhân viên bằng OIDC (trình duyệt + JWKS ở máy chủ);
2. đọc/ghi bản ghi nghiệp vụ qua `/v2/data` bằng token dịch vụ backend;
3. đổi vé gọi năng lực một lần khi Hospital/Pharmacy gọi bốn năng lực của Clinic.

Vì vậy không có thao tác Core thay mặt người dùng, không cần `POST /v1/token-exchange`,
và không cần thay đổi bản ghi/tệp theo `resource_unit`.

| Hạng mục 0.3 | Trạng thái trong Clinic |
| --- | --- |
| Token exchange và ủy quyền | Không áp dụng. Clinic không gọi Core thay mặt nhân viên; token đăng nhập chỉ được máy chủ Clinic xác minh chữ ký, không chuyển tiếp tới Core. Đổi vé gọi tiếp tục dùng token dịch vụ của ứng dụng. |
| Cách ly theo `resource_unit` | Không áp dụng. Bản ghi `/v2/data` thuộc sở hữu của ứng dụng Clinic; Clinic không gửi hay chọn `resource_unit`. |
| Đồng thuận theo đơn vị nhận | Không áp dụng ở phía tạo đồng thuận. Clinic là bên cung cấp năng lực; Core kiểm đồng thuận và gửi bối cảnh đã xác thực trong vé. Bối cảnh `dataSubjectKind: canonical` dùng subjectId do operator gán, có thể khác subject đăng nhập mà Clinic đang lưu — xem mục 3. |
| BPMN do tenant đăng | Không áp dụng. Clinic không có quy trình nghiệp vụ, không đăng hay chạy BPMN. |
| Hoàn thành tác vụ có `taskId` | Không áp dụng. Clinic không làm việc với task/execution. |
| Route đổi tên | Không áp dụng. Clinic không gọi `/v1/emergency-accesses*`; route đổi vé vẫn giữ nguyên. |
| Mã lỗi mới | Đổi vé là luồng provider; lỗi Core được SDK ném kèm `status`/`error` và Clinic trả `502 junctura_unavailable` (fail closed). Không có route tiêu thụ nào cần ánh xạ mã mới. |
| Hình dạng response | Vé 0.3 thêm `exceptionalAccess`/`dataSubjectKind` trong bối cảnh; Core gửi kèm `emergency` (deprecated), Clinic chấp nhận cả hai và ghi nhật ký là khẩn cấp. |

## 1. Lời gọi DX-OS

### Xác thực và dịch vụ nền

| Lời gọi | file:dòng | Trạng thái | Lý do |
| --- | --- | --- | --- |
| `GET /identity/realms/junctura/protocol/openid-connect/auth` (PKCE, trình duyệt) | `web/src/auth.ts:22` | Giữ | Luồng đăng nhập Keycloak không đổi trong 0.3; `JUNCTURA_ISSUER` vẫn là địa chỉ realm. |
| `POST /protocol/openid-connect/token` (authorization code và refresh, trình duyệt) | `web/src/auth.ts:46` | Giữ | Token đăng nhập vẫn do Keycloak cấp cho client PKCE công khai của Clinic. |
| `GET /protocol/openid-connect/logout` (trình duyệt) | `web/src/auth.ts:33` | Giữ | Đăng xuất không đổi. |
| `GET /protocol/openid-connect/certs` (JWKS) | `server/jwt.mjs:37` | Giữ | Máy chủ tự xác minh RS256, issuer và audience của token đăng nhập; không gửi token người dùng tới Core. |
| `POST /identity/realms/junctura/protocol/openid-connect/token` (client credentials, SDK) | `server/main.mjs:26` gọi `createJuncturaClient`; SDK `@junctura/server-client` 0.1.0 tự lấy và cache token | Giữ | Token dịch vụ backend vẫn hợp lệ cho tác vụ provider thuần túy. 0.3 SDK cho phép truyền `issuer`; mặc định `/identity/realms/junctura` không đổi nên không cần cấu hình thêm. |
| `POST /v1/capability-authorizations/introspect` (`redeemTicket`, body `{ticket, invocationId, inputDigest}`) | `server/capabilities.mjs:113` | Giữ | Đường dẫn, security và hình dạng request không đổi giữa 0.2.0 và 0.3.0. Vé trả `{active:false}` hoặc `{active:true, expiresAt, context}`; Clinic chỉ cần `active` và `context`. |
| `PUT /v2/data-schemas/{collection}` | `server/records.mjs` (`registerSchema`), gọi từ `server/data.mjs` | Mới | Khai báo desired-state schema cho từng collection `clinic_*` trước khi đọc/ghi. |
| `GET/POST /v2/data/{collection}`, `GET/PATCH/DELETE /v2/data/{collection}/{id}` | `server/records.mjs` (`listRecords`, `createRecord`, `readRecord`, `patchRecord`, `deleteRecord`) | Mới | Bản ghi nghiệp vụ của Clinic; đọc theo cursor v2, ghi mới có `Idempotency-Key`, sửa/xóa có `If-Match` với ETag vừa đọc. |

### Bối cảnh vé gọi năng lực

| Lời gọi / trường | file:dòng | Trạng thái | Lý do |
| --- | --- | --- | --- |
| `context.emergency` (0.2) | `server/capabilities.mjs:17`, `server/capabilities.mjs:97`, `server/capabilities.mjs:121` | Giữ | Vẫn được 0.3 gửi (deprecated) và hợp đồng Health 1.1.0 vẫn dùng trường này để áp quy tắc cấp cứu. |
| `context.exceptionalAccess` (0.3) | `server/capabilities.mjs:17`, `server/capabilities.mjs:121` | Sửa/mới | Hợp đồng 0.3 thêm trường này ở bối cảnh yêu cầu. Clinic coi nó tương đương `emergency` để không bỏ qua quy tắc cấp cứu nếu bối cảnh không được chuẩn hóa. |
| `context.dataSubject` trỏ hồ sơ của trạm | `server/capabilities.mjs:126` | Giữ | Clinic tra hồ sơ theo cột `subject` nội bộ từ `context.dataSubject`. Với `dataSubjectKind: canonical` (0.3), giá trị là subjectId do operator gán, có thể khác subject đăng nhập trong seed; cần kiểm trên stack và bổ sung ánh xạ nếu khác. |
| Ghi nhật ký `emergency` từ bối cảnh | `server/capabilities.mjs:97` | Sửa | Ghi `true` cho cả hai tên trường, giữ nguyên hình dạng nhật ký và giao diện hiện có. |
| `checkContext` theo hợp đồng năng lực | `server/capabilities.mjs:121` | Sửa | Chuẩn hóa `exceptionalAccess` về `emergency` trước khi kiểm mục đích và quy tắc cấp cứu của `@junctura/health-contracts` 1.1.0. |

### Không dùng

| Lời gọi | Trạng thái | Lý do |
| --- | --- | --- |
| `POST /v1/token-exchange` | Không áp dụng | Clinic không gọi Core thay mặt nhân viên. Mọi thao tác người dùng đi qua API nội bộ dùng token dịch vụ backend cho `/v2/data`. |
| `/v2/data-masking*`, `/v2/objects*` | Không áp dụng | Clinic không đặt chính sách che trường và không lưu tệp; chỉ dùng bản ghi `/v2/data`. |
| `/v1/me/consents`, `/v1/me/resource-consents`, `/v1/resource-consent-requests` | Không áp dụng | Clinic là provider; đồng thuận do Core và ứng dụng tiêu thụ quản lý. |
| `/v1/workflows/*` (definition, execution, task, aggregate) | Không áp dụng | Clinic không có quy trình BPMN. |
| `/v1/emergency-accesses*`, `/v1/exceptional-accesses*` | Không áp dụng | Clinic không có màn hình hậu kiểm truy cập ngoại lệ. |
| `/v1/audit-events*`, `/v1/search`, `/v1/events`, `/v1/queues/*` | Không áp dụng | Nhật ký thao tác của Clinic là collection `clinic_audit` của chính ứng dụng; không dùng các route này. |

## 2. Mã lỗi

### Clinic trả cho Core khi gọi năng lực

| Mã nội bộ | HTTP | Khi nào |
| --- | --- | --- |
| `invalid_json`, `invocation_id_required`, `invalid_input` | 400 | Body không đọc được, thiếu `invocationId` hoặc input sai hợp đồng; kiểm tra trước khi tiêu vé. |
| `unsupported_media_type` | 415 | Không phải `application/json`. |
| `payload_too_large` | 413 | Body vượt 64 KiB; kiểm tra trước khi tiêu vé. |
| `method_not_allowed` | 405 | Đúng slug nhưng không phải `POST`. |
| `ticket_not_active` | 403 | Vé không hoạt động, đã dùng hoặc không dành cho Clinic. |
| `data_subject_required`, `purpose_not_allowed`, `emergency_not_allowed` | 403 | Vi phạm quy tắc `checkContext` của hợp đồng năng lực. |
| `no_record` | 404 | Không có hồ sơ cục bộ cho subject trong vé. |
| `unknown_capability` | 404 | Slug không nằm trong bốn năng lực Clinic cung cấp. |
| `junctura_unavailable` | 502 | SDK không đổi được vé (mạng, xác thực dịch vụ, giới hạn tần suất, lỗi Core). Fail closed, không trả dữ liệu. |
| `output_does_not_fit_contract`, `internal_error` | 500 | Lỗi lập trình; không trả dữ liệu. |

### Mã Core 0.3 có thể xuất hiện khi đổi vé

SDK `@junctura/server-client` 0.1.0 đọc `{error, requestId}` và ném
`JuncturaError` với `status`, `code`, `requestId`; Clinic không phân nhánh theo
mã vì đây là lỗi cấu hình/hạ tầng phía provider, chỉ ghi log và trả
`502 junctura_unavailable`:

`invalid_token` (401), `not_assigned_to_app`, `unit_mismatch`,
`capability_not_granted`, `delegation_not_allowed` (403), `not_found` (404),
lỗi xung đột (409), `rate_limited`, `quota_exceeded` (429), lỗi tạm thời (503).

Không có mã 0.3 nào bị hiểu nhầm thành "vé hợp lệ": mọi lỗi SDK đều dừng trước
khi đọc hồ sơ.

## 3. Checklist theo UPGRADE-0.3

| Mục | Đã làm trong repo | Còn phụ thuộc stack thật |
| --- | --- | --- |
| 1. Token exchange | Xác nhận không áp dụng: Clinic không gọi Core thay mặt người dùng. Đổi vé vẫn dùng token dịch vụ. | Không cần smoke token exchange cho Clinic. |
| 2. `resource_unit` | Xác nhận không áp dụng: bản ghi `/v2/data` thuộc ứng dụng, không gửi đơn vị trong body/header. | Không có bản ghi Core nào của Clinic cần ánh xạ đơn vị. |
| 3. Đồng thuận theo đơn vị nhận | Không tạo đồng thuận; bối cảnh vé đã được Core xác thực. | Kiểm Hospital/Pharmacy xin dữ liệu bằng đồng thuận `recipientUnit`: xác nhận `dataSubjectKind: canonical` trỏ tới subject hồ sơ cục bộ; nếu khác subject đăng nhập cần ánh xạ thêm. |
| 4. BPMN tenant tự đăng | Không dùng BPMN. | Không cần. |
| 5. Hoàn thành task | Không dùng workflow. | Không cần. |
| 6. Route/hình dạng | Route đổi vé giữ nguyên; bối cảnh 0.3 thêm `exceptionalAccess` đã được xử lý. | Kiểm một vé 0.3 thật có `exceptionalAccess` và `dataSubjectKind`. |
| 7. Mã lỗi | Provider fail closed với mọi lỗi đổi vé; giữ nguyên mã lỗi nội bộ cho Core. | Thử một 403 cấp cứu (`emergency_not_allowed`) và một 403 `ticket_not_active` thật. |
| 8. Migration 030–078 | Có schema collection `clinic_*` do ứng dụng tự đăng ký desired-state; không sửa migration Core. | Chạy backup/migrate/check:schema-drift trên stack và xác nhận 078 trước khi đăng ký schema. |
| 10. Smoke test | Test tĩnh/unit đã chạy (xem `RESULT.md`). | Đăng nhập, gọi bốn năng lực bằng vé thật, audit và khôi phục theo checklist 0.3. |

## Ghi chú

- `@junctura/server-client` vẫn là bản published `0.1.0`; đường
  `/v1/capability-authorizations/introspect`, `TicketRedeem`, `TicketResult` và cách
  tính `inputDigest` không đổi giữa 0.2.0 và 0.3.0. SDK 0.3.0 trong `ref-dxos` chỉ
  thêm cấu hình `issuer`, helper OpenBao và các API mới mà Clinic không dùng.
- `@junctura/health-contracts` 1.1.0 không đổi; input/output của bốn năng lực giữ nguyên.
- `operationId` đổi tên trong 0.3 không ảnh hưởng vì Clinic gọi HTTP qua SDK, không
  sinh client từ OpenAPI.
- Clinic không chép tài liệu tham chiếu DX-OS vào repo.
