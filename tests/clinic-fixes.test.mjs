// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { getContract, validateValue } from "@junctura/health-contracts";
import { createApp } from "../server/app.mjs";
import { createCapabilityHandler } from "../server/capabilities.mjs";
import { buildClinicData, COLLECTIONS } from "../server/data.mjs";
import openapi from "./patient-update.openapi.json" with { type: "json" };
import { createFakeCore, fixture, ISSUER, TODAY } from "./helpers.mjs";

async function request(handler, method, url, body, user = "ysi.tramyte") {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    method, url, headers: { "content-type": "application/json", ...(user && { authorization: `Bearer ${user}` }) },
  });
  let status, result;
  await handler(req, { writeHead: code => { status = code; }, end: payload => { result = JSON.parse(payload); } });
  return { status, body: result };
}

async function setup() {
  const client = createFakeCore();
  const data = await buildClinicData({ client, ...fixture, today: TODAY });
  const app = createApp({ config: { issuer: ISSUER }, data, verifier: async username => ({ preferred_username: username }) });
  return { client, data, call: (...args) => request(app, ...args) };
}

test("finishing or discarding a called ticket removes it from the public board", async () => {
  const { call } = await setup();
  const add = async patientId => (await call("POST", "/api/queue", { patientId, reason: "Tái khám" })).body;
  const first = await add("P0001");
  const second = await add("P0002");
  for (const { id } of [first, second]) assert.equal((await call("POST", `/api/queue/${id}/call`)).body.state, "called");
  const board = async () => (await call("GET", "/api/public/board")).body.calling;
  assert.deepEqual(await board(), [first.ticket, second.ticket]);
  assert.equal((await call("POST", `/api/queue/${first.id}/done`, undefined, "letan.tram")).status, 403);
  assert.equal((await call("POST", `/api/queue/${first.id}/done`)).body.state, "done");
  assert.deepEqual(await board(), [second.ticket]);
  assert.equal((await call("POST", `/api/queue/${second.id}/cancel`, undefined, "letan.tram")).body.state, "cancelled");
  assert.deepEqual(await board(), []);
});

test("patient search finds phone and insurance numbers without returning them in list rows", async () => {
  const { call, client } = await setup();
  const legacy = client.records(COLLECTIONS.patients)[0].data;
  legacy.phone = "+84 912.345-678";
  legacy.insurance_no = "DN4797912345678";
  for (const query of ["+84-912 345 678", "912345", "dn 4797912345678", "nguyen van an", "P0001"]) {
    const { body } = await call("GET", `/api/patients?q=${encodeURIComponent(query)}`);
    assert.deepEqual(body.patients.map(row => row.patientId), ["P0001"]);
    assert.equal(body.patients[0].phone, undefined);
    assert.equal(body.patients[0].insuranceNo, undefined);
  }
  for (const query of ["++", "foo 912345", "dn4797999999999"]) {
    assert.deepEqual((await call("GET", `/api/patients?q=${encodeURIComponent(query)}`)).body.patients, []);
  }
});

test("only readers of patient records receive phone numbers for overdue vaccination reminders", async () => {
  const { call, client, data } = await setup();
  const path = "/api/vaccinations";
  const patient = client.records(COLLECTIONS.patients).find(row => row.data.patient_id === "P0002").data;
  const phone = "0901234567";
  const baseline = await call("GET", path);
  assert.equal(baseline.status, 200);
  assert.deepEqual(baseline.body.due.map(row => [row.patientId, row.state]), [["P0002", "overdue"], ["P0002", "soon"]]);
  assert.ok(baseline.body.due.every(row => !Object.hasOwn(row, "phone")));

  patient.phone = phone;
  const [overdue, soon] = baseline.body.due;
  const expected = { ...baseline.body, due: [{ ...overdue, phone }, soon] };
  for (const user of ["ysi.tramyte", "letan.tram"]) {
    assert.deepEqual(await call("GET", path, undefined, user), { status: 200, body: expected });
  }
  for (const [user, status] of [[null, 401], ["bacsi.benhvien", 403], ["khach.tram", 403]]) {
    const denied = await call("GET", path, undefined, user);
    assert.equal(denied.status, status);
    assert.ok(!JSON.stringify(denied.body).includes(phone));
  }
  assert.deepEqual(await data.vaccinesDue(), baseline.body.due);

  const capability = createCapabilityHandler({
    data, junctura: { redeemTicket: async () => ({ active: true, context: { purpose: "treatment", dataSubject: "s-2" } }) },
  });
  for (const slug of ["vaccination-history", "pre-visit-summary"]) {
    const shared = await request(capability, "POST", `/capabilities/${slug}`, { invocationId: "call-1", input: {} });
    assert.equal(shared.status, 200);
    assert.deepEqual(validateValue(getContract(slug).outputSchema, shared.body.output), []);
    assert.ok(!JSON.stringify(shared.body).includes(phone));
  }

  for (const missing of ["", "   "]) {
    patient.phone = missing;
    assert.deepEqual(await call("GET", path), baseline);
  }
});

test("the demographic update follows its OpenAPI operation and preserves the rest of the patient record", async () => {
  const { call, data } = await setup();
  const [pathTemplate, operation] = Object.entries(openapi.paths)[0];
  const path = pathTemplate.replace("{patientId}", "P0001");
  const input = { patientName: "Lê Thị An", birthYear: 1984, sex: "female", ward: "Hòa Minh", phone: "+84 912-345-678" };
  const send = async (body, user, url = path) => {
    const response = await call("PUT", url, body, user);
    assert.ok(Object.hasOwn(operation.put.responses, response.status));
    return response;
  };
  assert.deepEqual(validateValue(operation.put.requestBody.content["application/json"].schema, input), []);
  const { body: before } = await call("GET", path);
  const invalid = await send({ patientName: "x", birthYear: 2099, sex: "x", ward: "", phone: "xxxxxxxxxx" });
  assert.equal(invalid.status, 422);
  assert.deepEqual(Object.keys(invalid.body.fields).sort(), ["birthYear", "patientName", "phone", "sex", "ward"]);
  assert.equal((await send(input, "bacsi.benhvien")).status, 403);
  assert.equal((await send(input, undefined, pathTemplate.replace("{patientId}", "P9999"))).status, 404);
  const duplicate = await send({ ...input, patientName: "Tran Thi Binh", birthYear: 1975 });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.matches[0].patientId, "P0002");
  assert.equal((await data.get("P0001")).patientName, before.patientName);

  const saved = await send(input, "letan.tram");
  assert.equal(saved.status, 200);
  for (const key of operation.put.responses["200"].content["application/json"].schema.required) assert.ok(Object.hasOwn(saved.body, key), key);
  assert.deepEqual(saved.body, { ...before, ...input, phone: "+84912345678", updatedAt: `${TODAY}T08:00:00.000Z` });
  assert.deepEqual((await call("GET", path)).body, saved.body);
  assert.deepEqual((await call("GET", "/api/patients?q=le%20thi%20an")).body.patients.map(row => row.patientId), ["P0001"]);
  const [entry] = (await data.audit({ patientId: "P0001" })).filter(row => row.action === "patient.update");
  assert.equal(entry.username, "letan.tram");
  assert.equal(entry.detail, "Cập nhật thông tin hành chính");

  const zeroPhone = await send({ ...input, phone: "" });
  assert.equal(zeroPhone.status, 200);
  assert.equal(zeroPhone.body.phone, "");
  assert.deepEqual((await call("GET", "/api/patients?q=912345678")).body.patients, []);
  assert.equal((await send({ ...input, patientName: "Tran Thi Binh", birthYear: 1975, confirmDuplicate: true })).status, 200);
});

test("phone validation rejects invalid characters on registration and updating", async () => {
  const { call } = await setup();
  const input = { patientName: "Lê Văn Cường", birthYear: 1990, sex: "male", ward: "Hòa Minh" };
  for (const phone of ["abc12345678", "090.123.4567", "090\t1234567", "+84+912345678", "---------"]) {
    for (const [method, path] of [["POST", "/api/patients"], ["PUT", "/api/patients/P0001"]]) {
      const result = await call(method, path, { ...input, phone });
      assert.equal(result.status, 422);
      assert.match(result.body.fields.phone, /số điện thoại/);
    }
  }
  const created = await call("POST", "/api/patients", { ...input, phone: "+84 912-345-678" });
  assert.equal(created.status, 201);
  assert.equal(created.body.phone, "+84912345678");
});

test("a diagnosis code without a name returns a field error", async () => {
  const { call, data } = await setup();
  const bad = await call("POST", "/api/patients/P0001/encounters", { reason: "Tái khám", diagnosis: { code: "I10" } });
  assert.equal(bad.status, 422);
  assert.match(bad.body.fields.diagnosis, /Chẩn đoán không được để trống/);
  assert.equal((await data.get("P0001")).encounters.length, 2);
});

test("the referral provider returns its existing not-found response for a cancelled referral", async () => {
  const { call, data } = await setup();
  const capability = createCapabilityHandler({
    data, junctura: { redeemTicket: async () => ({ active: true, context: { purpose: "referral_intake", dataSubject: "s-1" } }) },
  });
  const lookup = () => request(capability, "POST", "/capabilities/referral-summary", { invocationId: "call-1", input: { referralId: "CT-1" } });
  const before = await lookup();
  assert.equal(before.status, 200);
  assert.deepEqual(validateValue(getContract("referral-summary").outputSchema, before.body.output), []);
  const changed = await call("PUT", "/api/patients/P0001/referrals/CT-1/status", { status: "cancelled" });
  assert.equal(changed.body.referrals[0].status, "cancelled");
  assert.deepEqual(await lookup(), { status: 404, body: { error: "no_record" } });
  assert.equal((await data.get("P0001")).referrals[0].viewCount, 1);
});
