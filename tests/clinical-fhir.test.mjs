// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import test from "node:test";
import { validateResource } from "@junctura/health-contracts/fhir";
import { COLLECTIONS, buildClinicData } from "../server/data.mjs";
import { createRecord, patchRecord, readRecord } from "../server/records.mjs";
import { TODAY, createFakeCore, fixture } from "./helpers.mjs";

test("clinical writes reject unknown, unselected and malformed FHIR fields before sending data", async () => {
  const client = createFakeCore();
  await buildClinicData({ client, ...fixture, today: TODAY });
  const collection = COLLECTIONS.allergies;
  const [saved] = client.records(collection);
  const row = saved.data;
  const { etag } = await readRecord(client, collection, saved.id);
  const before = client.requests.length;
  assert.deepEqual(validateResource("allergyintolerance.allergy-list", row.resource), []);
  for (const fields of [{ extension: [] }, { category: ["medication"] }, { patient: { reference: "Patient/P0001", display: "An" } }, { patient: "P0001" }]) {
    const invalid = { ...row, resource: { ...row.resource, ...fields } };
    await assert.rejects(createRecord(client, collection, invalid), { code: "invalid-fhir", status: 422 });
    await assert.rejects(patchRecord(client, collection, saved.id, invalid, etag), { code: "invalid-fhir", status: 422 });
  }
  assert.equal(client.requests.length, before);
});

test("startup converts legacy clinical rows in place and preserves diagnosis text and notes", async () => {
  const client = createFakeCore();
  const legacy = await client.createRecord(COLLECTIONS.encounters, {
    patient_id: "P0001", seq: 50, date: "2026-11-01", reason: "Đau ngực",
    diagnosis_code: "legacy-code", diagnosis_name: "Đau ngực", notes: "Tái khám sau một tuần",
  });
  for (const [collection, fields] of [
    [COLLECTIONS.allergies, { seq: 50, substance: "Latex", severity: "mild", reaction: "Phát ban" }],
    [COLLECTIONS.conditions, { seq: 50, name: "Tăng huyết áp" }],
    [COLLECTIONS.referrals, { referral_id: "CT-LEGACY", to_facility: "Bệnh viện A", urgency: "routine", reason: "Theo dõi" }],
  ]) await client.createRecord(collection, { patient_id: "P0001", ...fields });

  const request = client.request;
  client.request = async (path, options) => {
    if (options?.method === "PUT" && options.json.schema.required?.includes("resource")) {
      const collection = path.split("/").at(-1);
      // Core rejects a schema change if any existing row lacks a newly required field.
      if (client.records(collection).some(({ data }) => !Object.hasOwn(data, "resource"))) {
        return new Response(null, { status: 409 });
      }
    }
    return request(path, options);
  };
  for (let run = 0; run < 2; run++) {
    const clinic = await buildClinicData({ client, ...fixture, today: TODAY });
    const record = await clinic.get("P0001");
    assert.deepEqual(record.encounters.at(-1), {
      date: "2026-11-01", reason: "Đau ngực", diagnosis: { name: "Đau ngực" },
      notes: "Tái khám sau một tuần",
    });
  }
  const { data } = await client.getRecord(COLLECTIONS.encounters, legacy.id);
  assert.deepEqual(validateResource("encounter.referral-summary", data.resource), []);
  assert.deepEqual(validateResource("condition.referral-summary", data.diagnosis), []);
  assert.equal(Object.hasOwn(data, "diagnosis_code"), false);
  assert.deepEqual(data.diagnosis.code, { text: "Đau ngực" });

  const encoded = await readRecord(client, COLLECTIONS.encounters, legacy.id);
  await client.request(`/v2/data/${COLLECTIONS.encounters}/${legacy.id}`, {
    method: "PATCH", ifMatch: encoded.etag, json: { data: {
      ...encoded.data, enteredCode: "legacy-code",
      diagnosis: { ...data.diagnosis, code: { ...data.diagnosis.code, coding: [{ system: "urn:legacy", code: "legacy-code" }] } },
    } },
  });
  await buildClinicData({ client, ...fixture, today: TODAY });
  assert.deepEqual((await client.getRecord(COLLECTIONS.encounters, legacy.id)).data, data);
});

test("a workflow retry reuses the same referral and sends Hospital B as recipient", async () => {
  const client = createFakeCore();
  const data = await buildClinicData({ client, ...fixture, today: TODAY });
  const start = client.startWorkflow;
  client.startWorkflow = async (...args) => {
    await start.call(client, ...args);
    throw new Error("lost response");
  };
  const input = { toFacility: "benh-vien-b", urgency: "urgent", reason: "Cần theo dõi hô hấp" };
  const by = { username: "ysi.tramyte" };
  await assert.rejects(data.addReferral("P0002", input, by), { code: "referral-workflow-unavailable" });
  assert.deepEqual((await data.get("P0002")).referrals, []);
  client.startWorkflow = start;
  const result = await data.addReferral("P0002", input, by);
  const attempts = client.requests.filter(item => item.path === "/v1/workflows/executions");
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].idempotencyKey, attempts[1].idempotencyKey);
  assert.equal(attempts[1].json.input.donViNhan, "benh-vien-b");
  const [referral] = client.records(COLLECTIONS.referrals).filter(item => item.data.resource.id === result.referralId);
  assert.deepEqual(referral.data.resource.performer, [{ reference: "Organization/benh-vien-b" }]);
  assert.equal(referral.data.resource.status, "active");
});
