// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const webRequire = createRequire(new URL("../web/package.json", import.meta.url));

test("allergy controls in the prescription and vaccination dialogs", async t => {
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
  const { cleanup, fireEvent, render, screen } = webRequire("@testing-library/react/pure");
  const vite = await createServer({
    root: fileURLToPath(new URL("../web/", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { ExamDialog, MedicationDialog, VaccinateDialog } = await vite.ssrLoadModule("/src/Forms.tsx");
  const { SessionProvider } = await vite.ssrLoadModule("/src/session.tsx");
  const { saveSession } = await vite.ssrLoadModule("/src/auth.ts");
  const { ToastProvider } = await vite.ssrLoadModule("@junctura/health-ui");
  saveSession({ accessToken: "test-session", expiresAt: Date.now() + 60_000 });

  const record = {
    patientId: "P0001", patientName: "Nguyễn Văn An", allergyState: "recorded", vaccinations: [],
    allergies: [{ substance: "Penicillin", severity: "severe" }, { substance: "Aspirin", severity: "moderate" }],
  };
  const session = { settings: {}, expire: () => {} };
  const open = (Dialog, patient = record) => render(element(ToastProvider, null, element(SessionProvider, { value: session },
    element(Dialog, { record: patient, open: true, onClose: () => {}, onSaved: () => {} }))));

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
});
