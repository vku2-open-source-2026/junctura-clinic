// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildClinicData } from "../server/data.mjs";
import { createFakeCore, fixture, startApp } from "./helpers.mjs";

const staff = { username: "ysi.tramyte", displayName: "Y sĩ Lê Thị Hoa" };
const api = app => async (path, { method = "GET", body, user = "ysi.tramyte" } = {}) => {
  const response = await fetch(app.base + path, {
    method, headers: { authorization: `Bearer ${app.signer.sign({ preferred_username: user })}`, ...(body !== undefined && { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = response.headers.get("content-type") ?? "";
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, body: type.includes("json") ? JSON.parse(bytes.toString("utf8")) : bytes.toString("utf8"), headers: response.headers };
};
const patient = (id, name, birthYear) => ({
  subject: `s-${id}`, patientId: id, patientName: name, birthYear, sex: "female", ward: "Hòa Khánh Bắc",
  allergies: [], chronicConditions: [], currentMedications: [], encounters: [], vaccinations: [],
});
const crowd = () => buildClinicData({
  client: createFakeCore(), ...fixture, today: "2026-11-01",
  clinic: { ...fixture.clinic, patients: [...fixture.clinic.patients, patient("P0003", "Bé Lê Na", 2024), patient("P0004", "Cụ Ngô Thị Lan", 1945), patient("P0005", "Phạm Văn Ba", 1990)] },
});

test("an insurance number is optional, checked, and kept on the record", async () => {
  const app = await startApp();
  const call = api(app);
  try {
    const created = await call("/api/patients", { method: "POST", body: { patientName: "Võ Thị Cúc", birthYear: 1990, sex: "female", ward: "Hòa Khánh", insuranceNo: "dn4 797 9123456 78" } });
    assert.equal(created.status, 201);
    assert.equal(created.body.insuranceNo, "DN4797912345678");
    const bad = await call("/api/patients", { method: "POST", body: { patientName: "Võ Thị Dung", birthYear: 1990, sex: "female", ward: "Hòa Khánh", insuranceNo: "12345" } });
    assert.equal(bad.status, 422);
    assert.match(bad.body.fields.insuranceNo, /định dạng/);
    const updated = await call("/api/patients/P0001/insurance", { method: "PUT", body: { insuranceNo: "DN4797912340000" } });
    assert.equal(updated.body.insuranceNo, "DN4797912340000");
    assert.equal((await call("/api/patients/P0001/insurance", { method: "PUT", body: {} })).body.insuranceNo, undefined, "clearing is allowed");
    const note = (await app.data.audit({ patientId: "P0001", limit: 5 })).find(entry => entry.action === "patient.insurance");
    assert.ok(note && !note.detail.includes("DN4"), "the audit line never repeats the number");
  } finally { await app.close(); }
});

test("urgent people go first, then young children and older people, then everyone else by number", async () => {
  const data = await crowd();
  for (const [id, priority] of [["P0005", "normal"], ["P0001", "normal"], ["P0003", "normal"], ["P0004", "normal"], ["P0002", "urgent"]]) await data.enqueue({ patientId: id, reason: "Khám", priority }, staff);
  assert.deepEqual((await data.queueToday()).map(item => item.patientId), ["P0002", "P0003", "P0004", "P0005", "P0001"]);
  assert.deepEqual((await data.queueToday()).map(item => item.group), [null, "child", "senior", null, null]);
  await data.close();
});

test("each station keeps its own line and its own ticket numbers", async () => {
  const data = await crowd();
  const stations = await data.addStation("Điểm khám Hòa Khánh Nam", staff);
  const second = stations.at(-1);
  assert.deepEqual((await data.stations()).map(item => item.name), ["Trạm Y tế thử nghiệm", "Điểm khám Hòa Khánh Nam"]);
  assert.equal((await data.enqueue({ patientId: "P0001", reason: "Khám" }, staff)).ticket, "001");
  assert.equal((await data.enqueue({ patientId: "P0002", reason: "Khám", stationId: second.id }, staff)).ticket, "001");
  assert.deepEqual([(await data.queueToday("main")).length, (await data.queueToday(second.id)).length, (await data.queueToday()).length], [1, 1, 2]);
  await assert.rejects(data.enqueue({ patientId: "P0003", reason: "Khám", stationId: "nowhere" }, staff), { code: "station-not-found" });
  await assert.rejects(data.addStation("Điểm khám Hòa Khánh Nam", staff), { code: "station-exists" });
  assert.equal((await data.renameStation(second.id, "Điểm khám phụ", staff)).at(-1).name, "Điểm khám phụ");
  await data.close();
});

test("every collection is declared and every update carries the current ETag", async () => {
  const client = createFakeCore();
  const data = await buildClinicData({ client, ...fixture, today: "2026-11-01" });
  assert.deepEqual([...client.schemas.keys()].sort(), [
    "clinic_allergies", "clinic_audit", "clinic_conditions", "clinic_encounters", "clinic_medications",
    "clinic_meta", "clinic_patients", "clinic_queue", "clinic_referrals", "clinic_settings", "clinic_staff", "clinic_stations", "clinic_vaccinations",
  ]);
  for (const body of client.schemas.values()) {
    assert.equal(body.schema.type, "object");
    assert.deepEqual([body.indexed, body.uniqueKey, body.searchable, body.sensitive], [[], null, [], []], "Core requires every schema policy field");
  }
  const before = client.requests.length;
  await data.setInsurance("P0001", "DN4797912340000", staff);
  const writes = client.requests.slice(before);
  const read = writes.find(item => item.method === "GET" && /clinic_patients\/[^/]+$/.test(item.path));
  const patch = writes.find(item => item.method === "PATCH");
  assert.ok(read && patch, "the update reads the record before replacing it");
  assert.match(patch.ifMatch, /^"record-/);
  assert.ok(writes.filter(item => item.method === "POST").every(item => typeof item.idempotencyKey === "string"));
  assert.equal((await data.get("P0001")).insuranceNo, "DN4797912340000");
  await data.close();
});

test("collections are read across every v2 cursor page", async () => {
  const data = await buildClinicData({ client: createFakeCore({ pageSize: 1 }), ...fixture, today: "2026-11-01" });
  assert.equal((await data.list()).length, 2);
  assert.equal((await data.get("P0001")).allergies.length, 1);
  await data.close();
});

test("a referral shows how often the receiving side read it through Junctura, and staff can set its status", async () => {
  const app = await startApp();
  const call = api(app);
  try {
    assert.deepEqual((await call("/api/referrals")).body.referrals.map(item => item.viewCount), [undefined]);
    const line = { capability: "referral-summary", purpose: "referral_intake", emergency: false, outcome: "answered", reference: "CT-1" };
    await app.data.log({ username: "junctura", displayName: "Junctura" }, "capability.call", "P0001", JSON.stringify(line));
    await app.data.log({ username: "junctura", displayName: "Junctura" }, "capability.call", "P0001", JSON.stringify({ ...line, outcome: "refused:purpose_not_allowed" }));
    await app.data.log({ username: "junctura", displayName: "Junctura" }, "capability.call", "P0001", JSON.stringify({ ...line, reference: "CT-OTHER" }));
    const [row] = (await call("/api/referrals")).body.referrals;
    assert.equal(row.viewCount, 1, "only answered calls for this referral count");
    assert.ok(row.viewedAt);
    const set = await call("/api/patients/P0001/referrals/CT-1/status", { method: "PUT", body: { status: "received" } });
    assert.equal(set.body.referrals[0].status, "received");
    assert.equal((await call("/api/patients/P0001/referrals/CT-1/status", { method: "PUT", body: { status: "bogus" } })).status, 422);
    assert.equal((await call("/api/patients/P0001/referrals/CT-404/status", { method: "PUT", body: { status: "received" } })).status, 404);
    assert.equal((await call("/api/patients/P0001/referrals/CT-1/status", { method: "PUT", body: { status: "cancelled" }, user: "letan.tram" })).status, 403);
  } finally { await app.close(); }
});

test("catalog search uses the Health sample catalog and folds diacritics", async t => {
  const healthDir = mkdtempSync(join(tmpdir(), "junctura-clinic-catalog-"));
  t.after(() => rmSync(healthDir, { recursive: true, force: true }));
  const catalogDir = join(healthDir, "seed/catalog");
  mkdirSync(catalogDir, { recursive: true });
  const diagnosis = { code: "DEMO-001", name: "Huyết áp thường cao khi đo lại" };
  writeFileSync(join(catalogDir, "diagnoses.json"), JSON.stringify({ bloodPressure: diagnosis }));
  const app = await startApp({ healthDir });
  t.after(() => app.close());
  const call = api(app);
  for (const query of ["huyet%20ap", "cao%20do"]) {
    const result = await call(`/api/catalog/diagnoses?q=${query}`);
    assert.deepEqual(result.body.items, [{ name: diagnosis.name }]);
  }
  assert.equal((await call("/api/catalog/medicines?q=amoxi")).body.items[0].name, "Amoxicillin");
  assert.deepEqual((await call("/api/catalog/diagnoses?q=")).body.items, []);
  assert.deepEqual((await call("/api/catalog/diagnoses?q=demo-001")).body.items, []);
  assert.equal((await call("/api/catalog/secrets?q=a")).status, 404);
});

test("reports count without naming anyone, export safe CSV, and need the report permission", async () => {
  const app = await startApp();
  const call = api(app);
  try {
    await app.data.addEncounter("P0001", { date: "2026-10-30", reason: "Khám", diagnosis: { name: "@cmd" }, prescriptions: [] }, staff);
    const report = await call("/api/reports?from=2026-10-01&to=2026-11-01");
    assert.equal(report.status, 200);
    assert.equal(report.body.totals.encounters, 3);
    assert.equal(report.body.daily.length, 32);
    assert.ok(!JSON.stringify(report.body).includes("Nguyễn"), "no person is named");
    const csv = await call("/api/reports.csv?from=2026-10-01&to=2026-11-01&kind=diagnoses");
    assert.match(csv.headers.get("content-type"), /text\/csv/);
    assert.match(csv.headers.get("content-disposition"), /bao-cao-chan-doan-2026-10-01-2026-11-01\.csv/);
    assert.ok(csv.body.startsWith("﻿"));
    assert.ok(csv.body.includes("'@cmd,1"), "cells that look like formulas are neutralised");
    assert.equal((await call("/api/reports?from=2026-11-02&to=2026-11-01")).status, 422);
    assert.equal((await call("/api/reports?from=2020-01-01&to=2026-11-01")).body.error, "range-too-long");
    assert.equal((await call("/api/reports.csv?kind=nope")).status, 422);
    assert.equal((await call("/api/reports", { user: "letan.tram" })).status, 403);
  } finally { await app.close(); }
});

test("people can take a ticket without signing in and learn nothing about anyone", async () => {
  const app = await startApp();
  const get = async (path, init) => { const response = await fetch(app.base + path, init); return { status: response.status, body: await response.json() }; };
  const post = body => get("/api/public/ticket", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  try {
    const first = await post({ patientName: "nguyen van an", birthYear: 1968, reason: "Đau ngực" });
    assert.equal(first.status, 200);
    assert.deepEqual(Object.keys(first.body).sort(), ["ahead", "already", "state", "station", "ticket"]);
    assert.equal(first.body.already, false);
    const again = await post({ patientName: "Nguyễn Văn An", birthYear: 1968 });
    assert.deepEqual([again.body.already, again.body.ticket], [true, first.body.ticket]);
    assert.equal((await post({ patientName: "Không Có Ai", birthYear: 1968 })).status, 404);
    assert.equal((await post({ patientName: "Nguyễn Văn An", birthYear: 1969 })).status, 404, "name and year must both match");
    assert.equal((await post({ patientName: "A" })).status, 422);
    const board = await get("/api/public/board");
    assert.deepEqual(board.body.calling, []);
    assert.deepEqual(board.body.waiting.map(item => item.ticket), [first.body.ticket]);
    assert.ok(!JSON.stringify(board.body).includes("Nguyễn"), "the board shows numbers only");
    assert.equal((await get("/api/public/board?station=nowhere")).status, 404);
    assert.equal((await get("/api/public/info")).body.facility, "Trạm Y tế thử nghiệm");
    assert.equal((await app.data.audit({ limit: 5 })).find(entry => entry.action === "queue.add").username, "self-service");
    for (let i = 0; i < 8; i += 1) await post({ patientName: "Không Có Ai", birthYear: 1968 });
    assert.equal((await post({ patientName: "Nguyễn Văn An", birthYear: 1968 })).status, 429, "guessing is rate limited");
    assert.equal((await get("/api/queue")).status, 401, "the staff queue still needs sign-in");
  } finally { await app.close(); }
});
