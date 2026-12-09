// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import test from "node:test";
import { findAllergyConflicts } from "../server/allergy-rules.mjs";
import { buildClinicData, COLLECTIONS } from "../server/data.mjs";
import { createFakeCore, fixture, TODAY } from "./helpers.mjs";

test("allergy rules match by folded name and use the shared medicine classes", () => {
  const cases = [
    ["Amoxicillin 500mg", "Penicillin", true],
    ["Amoxicillin + acid clavulanic", "Penicillin", true],
    ["Ibuprofen", "Aspirin", true],
    ["Aspirin", "Ibuprofen", true],
    ["Cotrimoxazol", "Sulfamid", true],
    ["Cotrimoxazol", "SULFAMID", true],
    ["Cotrimoxazol", "Sülfamid", true],
    ["Paracetamol", "Penicillin", false],
    ["Ib", "Ibuprofen", false],
    ["Ibuprofen", "Ib", false],
    ["Đậu nành", "dau nanh rang", true],
  ];
  for (const [medicine, allergen, matches] of cases) {
    const severity = "severe";
    assert.deepEqual(findAllergyConflicts([{ name: medicine }], [{ substance: allergen, severity }]),
      matches ? [{ medicine, allergen, severity }] : [], `${medicine} / ${allergen}`);
  }
});

test("Clinic conflict lookup and both prescribing paths use the shared classes", async () => {
  const data = await buildClinicData({ client: createFakeCore(), ...fixture, today: TODAY });
  const medicine = "Amoxicillin 500mg";
  const conflicts = [{ medicine, allergen: "Penicillin", severity: "severe" }];
  const by = { username: "ysi.tramyte" };
  const matchesConflict = error => {
    assert.equal(error.message, "allergy-conflict");
    assert.deepEqual(error.extra.conflicts, conflicts);
    return true;
  };
  assert.deepEqual(await data.allergyConflicts("P0001", [medicine]), conflicts);
  await assert.rejects(data.addMedication("P0001", { name: medicine, dose: "500 mg" }, by), matchesConflict);
  await assert.rejects(data.addEncounter("P0001", { reason: "Ho", prescriptions: [{ name: medicine }] }, by), matchesConflict);
});

test("an allergy write failure retains old rows and retry reuses folded matches", async () => {
  const client = createFakeCore();
  const data = await buildClinicData({ client, ...fixture, today: TODAY });
  const patientId = "P0001";
  const by = { username: "ysi.tramyte" };
  const old = (await data.get(patientId)).allergies[0];
  const removed = { substance: "Tôm", severity: "mild", reaction: "Ngứa" };
  await data.setAllergies(patientId, { items: [old, removed], noKnownAllergies: false }, by);
  const oldId = client.records(COLLECTIONS.allergies).find(row => row.data.resource.code.text === old.substance).id;

  const added = { substance: "Đậu nành", severity: "moderate", reaction: "Nổi mẩn" };
  const updated = { substance: "Pénicillin", severity: "severe", reaction: "Nổi mề đay và phù" };
  const last = { substance: "Aspirin", severity: "mild", reaction: "Ngứa" };
  const input = { items: [added, updated, last], noKnownAllergies: false };
  const request = client.request;
  const failedWrite = new Error("simulated allergy write failure");
  client.request = (path, options) => {
    if (path === `/v2/data/${COLLECTIONS.allergies}` && options?.json?.data.resource.code.text === last.substance) throw failedWrite;
    return request(path, options);
  };
  await assert.rejects(data.setAllergies(patientId, input, by), { code: "store-unavailable" });
  assert.deepEqual((await data.get(patientId)).allergies, [old, removed, added]);

  client.request = (path, options) => {
    if (path === `/v2/data/${COLLECTIONS.allergies}/${oldId}` && options?.method === "PATCH") throw failedWrite;
    return request(path, options);
  };
  await assert.rejects(data.setAllergies(patientId, input, by), { code: "store-unavailable" });
  assert.deepEqual((await data.get(patientId)).allergies, [old, removed, added, last]);

  client.request = request;
  assert.deepEqual((await data.setAllergies(patientId, input, by)).allergies, input.items);
  assert.equal(client.records(COLLECTIONS.allergies).find(row => row.data.resource.code.text === updated.substance).id, oldId);
});
