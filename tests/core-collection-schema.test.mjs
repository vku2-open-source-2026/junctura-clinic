// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { buildClinicData, SCHEMAS } from "../server/data.mjs";
import { TODAY, createFakeCore, fixture } from "./helpers.mjs";

const coreDir = resolve(process.env.JUNCTURA_DXOS_DIR ?? "../junctura-dxos");
const coreAvailable = statSync(coreDir, { throwIfNoEntry: false })?.isDirectory();

test("Clinic collection policies and sample write bodies pass the Core HTTP parsers", {
  skip: !coreAvailable && `Junctura DX-OS checkout not found at ${coreDir}; set JUNCTURA_DXOS_DIR to enable this test`,
}, async t => {
  const { parseCollectionSchema } = await import(pathToFileURL(resolve(coreDir, "src/modules/data/schema/collection.mjs")));
  const { parseRecordWrite } = await import(pathToFileURL(resolve(coreDir, "src/modules/data/records.mjs")));
  const client = createFakeCore();
  const { clinic, accounts } = structuredClone(fixture);
  clinic.patients[0].chronicConditions.push({ name: "Tăng huyết áp", since: TODAY });
  clinic.patients[0].currentMedications.push({ name: "Amlodipine", dose: "5 mg", since: TODAY });
  clinic.patients[0].encounters[0].diagnosis = { name: "Tăng huyết áp" };
  const data = await buildClinicData({ client, clinic, accounts, today: TODAY });
  await data.enqueue({ patientId: "P0001", reason: "Tái khám" }, { username: "ysi.tramyte" });
  await data.updateSettings({ aiSummary: true }, { username: "ysi.tramyte" });

  assert.deepEqual([...client.schemas.keys()].sort(), Object.keys(SCHEMAS).sort());
  for (const collection of Object.keys(SCHEMAS)) {
    await t.test(collection, () => {
      const policy = client.schemas.get(collection);
      assert.deepEqual(parseCollectionSchema(policy), policy);
      const write = client.requests.find(({ method, path }) => method === "POST" && path === `/v2/data/${collection}`);
      assert.ok(write, "Clinic should produce a sample write body");
      assert.deepEqual(parseRecordWrite(write.json), write.json);
    });
  }
  await data.close();
});
