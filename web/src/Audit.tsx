// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { Badge, DataTable, PageHeader, PermissionState, SelectField, TextField } from "@junctura/health-ui";
import { useMemo, useState } from "react";
import { getAudit } from "./api";
import { actionLabel, fold, formatDate, formatDateTime } from "./format";
import { PatientLink, REFERRAL_STATUS } from "./parts";
import { Remote, useRemote, useSession } from "./session";
import type { AuditEntry, ReferralStatus, ReportKind } from "./types";

const auditAction = (action: string) => {
  if (action === "patient.update") return "Sửa thông tin hành chính";
  const label = actionLabel(action);
  return label === action ? "Thao tác khác" : label;
};

const REPORT_LABEL: Record<ReportKind, string> = {
  daily: "Theo ngày", diagnoses: "Theo chẩn đoán", wards: "Theo xã/phường", ages: "Theo nhóm tuổi", vaccines: "Theo vắc xin",
};

function auditDetail({ action, detail = "" }: AuditEntry): string {
  if (action === "referral.status") {
    const match = /^(.*): (issued|received|cancelled)$/.exec(detail);
    return match ? `${match[1]} · ${REFERRAL_STATUS[match[2] as ReferralStatus].label}` : "";
  }
  if (action === "settings.update") {
    const match = /^(aiSummary|aiModel) = (true|false)$/.exec(detail);
    return match ? `${match[2] === "true" ? "Bật" : "Tắt"} ${match[1] === "aiModel" ? "mô hình AI" : "tóm tắt tự động"}` : "";
  }
  if (action === "report.export") {
    const match = /^(daily|diagnoses|wards|ages|vaccines) (\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(detail);
    return match ? `${REPORT_LABEL[match[1] as ReportKind]} · Từ ${formatDate(match[2])} đến ${formatDate(match[3])}` : "";
  }
  return detail;
}

export function Audit() {
  const { settings, can } = useSession();
  const [text, setText] = useState("");
  const [action, setAction] = useState("");
  const { state, reload } = useRemote(signal => (can("audit.read") ? getAudit(settings, signal) : Promise.resolve([])), [settings, can]);
  const rows = useMemo(() => {
    if (state.status !== "ready") return [];
    const needle = fold(text.trim());
    return state.data.filter(entry => (!action || entry.action === action) && (!needle || fold([entry.displayName, entry.patientName, entry.patientId, auditDetail(entry)].filter(Boolean).join(" ")).includes(needle)));
  }, [state, text, action]);
  if (!can("audit.read")) return <PermissionState title="Chỉ quản lý trạm xem được nhật ký">Nhật ký ghi ai đã xem hoặc sửa hồ sơ nào. Nhờ người quản lý trạm xem giúp.</PermissionState>;
  return (
    <div className="space-y-5">
      <PageHeader title="Nhật ký thao tác" description="Mọi lần xem hồ sơ và mọi thay đổi đều được ghi lại: ai làm, lúc nào, với hồ sơ nào. Nhật ký không chứa nội dung khám bệnh." />
      <Remote state={state} reload={reload}>
        {all => (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-full sm:w-72"><TextField label="Tìm theo người làm, người bệnh, nội dung" value={text} onChange={event => setText(event.target.value)} /></div>
              <div className="w-full sm:w-64"><SelectField label="Loại thao tác" value={action} onChange={event => setAction(event.target.value)} placeholder="Tất cả"
                options={[...new Set(all.map(entry => entry.action))].sort().map(value => ({ value, label: auditAction(value) }))} /></div>
            </div>
            <p role="status" className="text-sm text-muted">{rows.length} / {all.length} dòng gần nhất</p>
            <DataTable<AuditEntry> caption="Nhật ký thao tác" rows={rows} rowKey={row => String(row.id)} empty="Chưa có thao tác nào phù hợp."
              columns={[
                { key: "at", header: "Lúc", sortValue: row => row.at, render: row => formatDateTime(row.at) },
                { key: "who", header: "Người làm", sortValue: row => row.displayName, render: row => row.displayName },
                { key: "action", header: "Thao tác", sortValue: row => auditAction(row.action), render: row => <Badge tone={row.action.endsWith(".view") ? "neutral" : "brand"}>{auditAction(row.action)}</Badge> },
                { key: "patient", header: "Hồ sơ", sortValue: row => row.patientName ?? "", render: row => (row.patientId ? <PatientLink id={row.patientId} name={row.patientName ?? row.patientId} /> : "—") },
                { key: "detail", header: "Chi tiết", render: auditDetail },
              ]} />
          </>
        )}
      </Remote>
    </div>
  );
}
