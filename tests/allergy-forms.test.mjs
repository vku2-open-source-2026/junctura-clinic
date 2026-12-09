// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const webRequire = createRequire(new URL("../web/package.json", import.meta.url));

test("Clinic web workflows", async t => {
  // The server test job can run before the separate web dependencies are installed.
  if (!existsSync(new URL("../web/node_modules/vite/package.json", import.meta.url))) {
    t.skip("Run npm run web:install to enable the dialog tests");
    return;
  }
  const { createServer } = await import("../web/node_modules/vite/dist/node/index.js");
  const { JSDOM } = webRequire("jsdom");
  const { window } = new JSDOM("", { url: "https://clinic.test" });
  t.after(() => window.close());
  for (const [key, value] of Object.entries({ window, document: window.document, sessionStorage: window.sessionStorage })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };

  const { createElement: element } = webRequire("react");
  const { cleanup, fireEvent, render, screen, waitFor, within } = webRequire("@testing-library/react/pure");
  const vite = await createServer({
    root: fileURLToPath(new URL("../web/", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { ExamDialog, MedicationDialog, ReferralDialog, VaccinateDialog } = await vite.ssrLoadModule("/src/Forms.tsx");
  const { Audit } = await vite.ssrLoadModule("/src/Audit.tsx");
  const { PatientRecordPage } = await vite.ssrLoadModule("/src/Record.tsx");
  const { Reception } = await vite.ssrLoadModule("/src/Reception.tsx");
  const { ReferralSlip } = await vite.ssrLoadModule("/src/ReferralSlip.tsx");
  const { Vaccinations } = await vite.ssrLoadModule("/src/Lists.tsx");
  const { SessionProvider } = await vite.ssrLoadModule("/src/session.tsx");
  const { saveSession } = await vite.ssrLoadModule("/src/auth.ts");
  const { ToastProvider } = await vite.ssrLoadModule("@junctura/health-ui");
  saveSession({ accessToken: "test-session", expiresAt: Date.now() + 60_000 });

  const record = {
    patientId: "P0001", patientName: "Nguyễn Văn An", allergyState: "recorded", vaccinations: [],
    allergies: [{ substance: "Penicillin", severity: "severe" }, { substance: "Aspirin", severity: "moderate" }],
  };
  const session = {
    settings: {}, expire: () => {}, can: () => true, setCrumbs: () => {},
    station: { aiSummary: false }, stationId: "main", stations: [], facility: "Trạm kiểm thử",
  };
  const show = (component, props, value = session) =>
    render(element(ToastProvider, null, element(SessionProvider, { value }, element(component, props))));
  const open = (Dialog, patient = record) => show(Dialog, { record: patient, open: true, onClose: () => {}, onSaved: () => {} });

  await t.test("the referral dialog submits the selected Hospital B identifier", async subtest => {
    subtest.after(cleanup);
    const requests = [];
    subtest.mock.method(globalThis, "fetch", async (_path, options) => {
      if (!options?.body) return Response.json({ items: [] });
      requests.push(JSON.parse(options.body));
      return Response.json({ referralId: "CT-1", record }, { status: 201 });
    });
    open(ReferralDialog);
    const recipient = screen.getByRole("combobox", { name: "Chuyển đến" });
    assert.deepEqual(Array.from(recipient.options).map(option => option.text), ["Chọn bệnh viện", "Bệnh viện A", "Bệnh viện B"]);
    fireEvent.change(recipient, { target: { value: "benh-vien-b" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Lý do chuyển tuyến" }), { target: { value: "Cần theo dõi tại bệnh viện" } });
    fireEvent.click(screen.getByRole("button", { name: "Lập phiếu" }));
    await waitFor(() => assert.equal(requests[0]?.toFacility, "benh-vien-b"));
  });

  for (const [Dialog, submitLabel] of [[ExamDialog, "Lưu lượt khám"], [MedicationDialog, "Thêm thuốc"]]) {
    await t.test(`${Dialog.name} asks for a new override when the medicine changes`, async subtest => {
      subtest.after(cleanup);
      const requests = [];
      subtest.mock.method(globalThis, "fetch", async (_path, options) => {
        if (!options.body) return Response.json({ items: [] });
        const body = JSON.parse(options.body);
        requests.push(body);
        return Response.json({ error: "allergy-conflict", conflicts: [
          { medicine: body.prescriptions?.[0].name ?? body.name, allergen: "Penicillin", severity: "severe" },
        ] }, { status: 409 });
      });
      open(Dialog);
      if (Dialog === ExamDialog) fireEvent.click(screen.getByRole("button", { name: "Thêm thuốc" }));
      const nameInput = screen.getByLabelText("Tên thuốc");
      const submit = screen.getByRole("button", { name: submitLabel });
      fireEvent.change(nameInput, { target: { value: "Amoxicillin" } });
      fireEvent.click(submit);
      fireEvent.click(await screen.findByRole("checkbox", { name: /Tôi đã hỏi lại/ }));
      fireEvent.change(screen.getByLabelText(/Lý do kê thuốc/), { target: { value: "Lý do cũ" } });

      fireEvent.change(nameInput, { target: { value: "Ampicillin" } });
      assert.equal(screen.queryByRole("checkbox", { name: /Tôi đã hỏi lại/ }), null);
      fireEvent.click(submit);
      const confirmation = await screen.findByRole("checkbox", { name: /Tôi đã hỏi lại/ });
      assert.equal(confirmation.checked, false);
      assert.equal(requests[1].overrideAllergy, false);
      assert.equal(requests[1].overrideReason, undefined);
      fireEvent.click(confirmation);
      assert.equal(screen.getByLabelText(/Lý do kê thuốc/).value, "");
    });
  }

  await t.test("vaccination warns about severe allergies using the current record", subtest => {
    subtest.after(cleanup);
    const view = open(VaccinateDialog);
    assert.ok(screen.getByText("Có dị ứng nặng đã ghi nhận"));
    assert.ok(screen.getByText(/Penicillin/));
    assert.equal(screen.queryByText(/Aspirin/), null);
    view.unmount();
    open(VaccinateDialog, { ...record, allergies: [record.allergies[1]] });
    assert.equal(screen.queryByText("Có dị ứng nặng đã ghi nhận"), null);
  });

  await t.test("overdue reminders show and copy phone numbers only for record readers", async subtest => {
    subtest.after(cleanup);
    const phone = "0901234567";
    const reminder = { vaccine: "Cúm mùa", code: "141", nextDose: 2, due: "2026-09-01", state: "overdue", daysLate: 61, birthYear: 1970 };
    const due = [
      { ...reminder, patientId: "P0001", patientName: "Nguyễn Văn An", phone },
      { ...reminder, patientId: "P0002", patientName: "Trần Thị Bình" },
      { ...reminder, patientId: "P0003", patientName: "Lê Văn Cường", state: "soon", daysLate: -3, phone },
    ];
    subtest.mock.method(globalThis, "fetch", async path => {
      assert.equal(path, "/api/vaccinations");
      return Response.json({ today: "2026-11-01", due });
    });
    const writeText = subtest.mock.fn(async () => {});
    const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    subtest.after(() => previous ? Object.defineProperty(navigator, "clipboard", previous) : delete navigator.clipboard);

    const view = show(Vaccinations, {}, { ...session, can: permission => permission === "read" });
    assert.ok(await screen.findByRole("columnheader", { name: "SĐT" }));
    const row = name => within(screen.getByRole("row", { name: new RegExp(name) }));
    assert.ok(row("Nguyễn Văn An").getByText(phone));
    assert.ok(row("Trần Thị Bình").getByText("Chưa có SĐT"));
    assert.equal(row("Trần Thị Bình").queryByRole("button", { name: /sao chép/i }), null);
    assert.equal(row("Lê Văn Cường").queryByText(phone), null);
    fireEvent.click(row("Nguyễn Văn An").getByRole("button", { name: "Sao chép SĐT" }));
    assert.ok(await row("Nguyễn Văn An").findByRole("button", { name: "Đã sao chép SĐT" }));
    assert.deepEqual(writeText.mock.calls.map(call => call.arguments), [[phone]]);

    fireEvent.click(screen.getByRole("radio", { name: /^Quá hạn/ }));
    assert.equal(screen.queryByText("Lê Văn Cường"), null);
    assert.ok(screen.getByText(phone));
    view.unmount();

    show(Vaccinations, {}, { ...session, can: () => false });
    assert.ok(await screen.findByText("Nguyễn Văn An"));
    assert.equal(screen.queryByRole("columnheader", { name: "SĐT" }), null);
    assert.equal(screen.queryByText(phone), null);
    assert.equal(screen.queryByRole("button", { name: /sao chép/i }), null);
  });

  const patient = {
    ...record, birthYear: 1970, sex: "male", ward: "Hòa Minh", phone: "0901234567", allergies: [],
    chronicConditions: [], currentMedications: [], vaccinesDue: [],
    encounters: [{ date: "2026-11-01", reason: "Tái khám", notes: "Theo dõi tại nhà" }],
    vaccinations: [{ date: "2026-11-01", vaccine: "Cúm mùa", code: "141", doseNumber: 1, lot: "LOT-98" }],
    referrals: [{ referralId: "CT-1", issuedAt: "2026-11-01", toFacility: "Bệnh viện", reason: "Cần theo dõi", urgency: "routine", status: "issued" }],
  };

  await t.test("reception finishes called tickets and confirms when discarding them", async subtest => {
    subtest.after(cleanup);
    const queue = [1, 2].map(id => ({
      id, ticket: `00${id}`, patientId: `P000${id}`, patientName: `Người bệnh ${id}`, birthYear: 1990, sex: "male", reason: "Tái khám",
      station: "main", priority: "normal", state: "called", allergyState: "not-recorded",
    }));
    const actions = [];
    subtest.mock.method(globalThis, "fetch", async (path, options) => {
      if (path === "/api/queue?station=main") return Response.json({ today: "2026-11-01", queue });
      assert.equal(options.method, "POST");
      const [, id, action] = /^\/api\/queue\/(\d+)\/(done|cancel)$/.exec(path);
      actions.push(action);
      const entry = queue.find(entry => entry.id === Number(id));
      entry.state = action === "done" ? "done" : "cancelled";
      return Response.json(entry);
    });
    show(Reception, {});
    fireEvent.click(await screen.findByRole("button", { name: "Xong: số 001" }));
    await waitFor(() => assert.ok(!screen.queryByRole("button", { name: "Xong: số 001" })));
    fireEvent.click(screen.getByRole("button", { name: "Bỏ lượt: số 002" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Bỏ lượt số 002?" })).getByRole("button", { name: "Giữ lượt" }));
    assert.deepEqual(actions, ["done"]);
    fireEvent.click(screen.getByRole("button", { name: "Bỏ lượt: số 002" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Bỏ lượt số 002?" })).getByRole("button", { name: "Bỏ lượt" }));
    await waitFor(() => assert.ok(!screen.queryByRole("button", { name: "Bỏ lượt: số 002" })));
    assert.deepEqual(actions, ["done", "cancel"]);
  });

  await t.test("patient records show phone, exam notes and vaccine lot", async subtest => {
    subtest.after(cleanup);
    subtest.mock.method(globalThis, "fetch", async () => Response.json(patient));
    const props = { patientId: patient.patientId, tab: "summary" };
    const view = show(PatientRecordPage, props);
    const summary = await screen.findByRole("tabpanel", { name: "Tổng quan" });
    assert.ok(within(summary).getByText(`Số điện thoại: ${patient.phone}`));
    assert.ok(within(summary).getByText(/Ghi chú khám: Theo dõi tại nhà/));
    view.unmount();
    show(PatientRecordPage, { ...props, tab: "vaccinations" });
    const vaccinations = await screen.findByRole("list", { name: "Các mũi đã tiêm" });
    assert.ok(within(vaccinations).getByText(/Số lô: LOT-98/));
  });

  await t.test("editing demographics pre-fills the record, displays validation and updates the banner", async subtest => {
    subtest.after(cleanup);
    const requests = [];
    subtest.mock.method(globalThis, "fetch", async (path, options) => {
      assert.equal(path, "/api/patients/P0001");
      if (!options.method) return Response.json(patient);
      assert.equal(options.method, "PUT");
      const input = JSON.parse(options.body);
      requests.push(input);
      if (input.phone === "sai") return Response.json({ error: "invalid", fields: { phone: "Nhập số điện thoại hợp lệ." } }, { status: 422 });
      return Response.json({ ...patient, ...input });
    });
    show(PatientRecordPage, { patientId: patient.patientId, tab: "summary" });
    fireEvent.click(await screen.findByRole("button", { name: "Sửa thông tin hành chính" }));
    const dialog = within(screen.getByRole("dialog", { name: "Sửa thông tin hành chính" }));
    const name = dialog.getByLabelText(/Họ và tên/);
    const phone = dialog.getByLabelText(/Số điện thoại/);
    assert.equal(name.value, patient.patientName);
    assert.equal(dialog.getByLabelText(/Năm sinh/).value, String(patient.birthYear));
    assert.equal(dialog.getByLabelText(/Giới tính/).value, patient.sex);
    assert.equal(dialog.getByLabelText(/Xã\/phường/).value, patient.ward);
    assert.equal(phone.value, patient.phone);
    fireEvent.change(name, { target: { value: "Lê Văn An" } });
    fireEvent.change(phone, { target: { value: "sai" } });
    fireEvent.click(dialog.getByRole("button", { name: "Lưu" }));
    assert.ok(await dialog.findByText("Nhập số điện thoại hợp lệ."));
    fireEvent.change(phone, { target: { value: "0987654321" } });
    fireEvent.click(dialog.getByRole("button", { name: "Lưu" }));
    assert.ok(await screen.findByText("Lê Văn An"));
    assert.ok(screen.getByText("Số điện thoại: 0987654321"));
    assert.equal(requests.length, 2);
    assert.equal(requests[1].birthYear, patient.birthYear);
  });

  await t.test("referral cancellation requires confirmation and the print article shows the cancelled mark", async subtest => {
    subtest.after(cleanup);
    let current = patient;
    const changes = [];
    subtest.mock.method(globalThis, "fetch", async (path, options) => {
      if (!options.method) return Response.json(current);
      assert.equal(path, "/api/patients/P0001/referrals/CT-1/status");
      assert.equal(options.method, "PUT");
      const { status } = JSON.parse(options.body);
      changes.push(status);
      current = { ...patient, referrals: [{ ...patient.referrals[0], status }] };
      return Response.json(current);
    });
    const view = show(PatientRecordPage, { patientId: patient.patientId, tab: "referrals" });
    const status = await screen.findByRole("combobox", { name: "Đổi trạng thái" });
    fireEvent.change(status, { target: { value: "cancelled" } });
    fireEvent.click(within(screen.getByRole("dialog", { name: "Hủy phiếu CT-1?" })).getByRole("button", { name: "Giữ phiếu" }));
    assert.deepEqual(changes, []);
    assert.equal(status.value, "issued");
    fireEvent.change(status, { target: { value: "cancelled" } });
    fireEvent.click(within(screen.getByRole("dialog", { name: "Hủy phiếu CT-1?" })).getByRole("button", { name: "Hủy phiếu" }));
    await waitFor(() => assert.equal(status.value, "cancelled"));
    assert.deepEqual(changes, ["cancelled"]);
    view.unmount();
    show(ReferralSlip, { patientId: patient.patientId, referralId: "CT-1" });
    const slip = await screen.findByRole("article", { name: "Phiếu chuyển tuyến" });
    assert.ok(within(slip).getByText("ĐÃ HỦY"));
  });

  await t.test("the exam sends a code entered alone and shows the required-name error", async subtest => {
    subtest.after(cleanup);
    subtest.mock.method(globalThis, "fetch", async (_path, options) => {
      assert.deepEqual(JSON.parse(options.body).diagnosis, { code: "I10" });
      return Response.json({ error: "invalid", fields: { diagnosis: "Chẩn đoán không được để trống." } }, { status: 422 });
    });
    open(ExamDialog, patient);
    fireEvent.change(screen.getByLabelText("Mã bệnh"), { target: { value: "I10" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu lượt khám" }));
    assert.ok(await screen.findByText("Chẩn đoán không được để trống."));
    assert.equal(screen.getByLabelText("Mã bệnh").value, "I10");
  });

  await t.test("staff can read and find localized details in earlier audit entries", async subtest => {
    subtest.after(cleanup);
    const entries = [
      { action: "referral.status", detail: "CT-1: cancelled" },
      { action: "settings.update", detail: "aiModel = true" },
      { action: "settings.update", detail: "aiSummary = false" },
    ].map((entry, index) => ({ ...entry, id: index, at: "2026-11-01T00:00:00Z", displayName: "Nhân viên" }));
    subtest.mock.method(globalThis, "fetch", async () => Response.json({ entries }));
    show(Audit, {});
    assert.ok(await screen.findByText("CT-1 · Đã hủy"));
    assert.ok(screen.getByText("Bật mô hình AI"));
    assert.ok(screen.getByText("Tắt tóm tắt tự động"));
    assert.equal(screen.queryByText(/cancelled|aiModel|aiSummary/), null);
    fireEvent.change(screen.getByLabelText(/Tìm theo người làm/), { target: { value: "da huy" } });
    assert.ok(screen.getByText("CT-1 · Đã hủy"));
    assert.equal(screen.queryByText("Bật mô hình AI"), null);
  });
});
