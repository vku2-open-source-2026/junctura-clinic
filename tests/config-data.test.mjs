// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getContract, validateValue } from "@junctura/health-contracts";
import { createCapabilityHandler } from "../server/capabilities.mjs";
import { loadConfig } from "../server/config.mjs";
import { buildClinicData, fold } from "../server/data.mjs";
import { parseEnv } from "../server/env.mjs";
import { dosesDue } from "../server/vaccines.mjs";
import { createFakeCore, fixture } from "./helpers.mjs";
import { seedFromHealthDir } from "../scripts/seed.mjs";

test("parseEnv reads KEY=VALUE lines and ignores comments", () => {
  assert.deepEqual(parseEnv("# c\nA=1\n B = \"two words\" \n\nC='x'\n#D=4\n"), { A: "1", B: "two words", C: "x" });
});

test("config requires the Junctura issuer and web client", () => {
  assert.throws(() => loadConfig({ env: { JUNCTURA_CLINIC_ENV: "/nonexistent.env" } }), /JUNCTURA_ISSUER/);
});

test("config enables provenance only when both public values are present", () => {
  const env = { JUNCTURA_CLINIC_ENV: "/nonexistent.env", JUNCTURA_ISSUER: "https://id.example.test", JUNCTURA_WEB_CLIENT_ID: "web" };
  const consoleUrl = "https://console.example.test";
  const ownerAppId = "b531fabf-586e-4bf4-9b6e-2df6df30cc17";
  assert.equal(loadConfig({ env }).provenance, null);
  assert.equal(loadConfig({ env: { ...env, JUNCTURA_CONSOLE_URL: consoleUrl } }).provenance, null);
  assert.equal(loadConfig({ env: { ...env, JUNCTURA_APP_ID: ownerAppId } }).provenance, null);
  assert.deepEqual(loadConfig({ env: { ...env, JUNCTURA_CONSOLE_URL: consoleUrl, JUNCTURA_APP_ID: ownerAppId } }).provenance, { consoleUrl, ownerAppId });
});

test("config reads the demo credentials file and lets the environment override it", () => {
  const dir = mkdtempSync(join(tmpdir(), "clinic-env-"));
  const file = join(dir, "clinic.env");
  writeFileSync(file, "JUNCTURA_ISSUER=https://id.example.test/identity/realms/junctura/\nJUNCTURA_WEB_CLIENT_ID=health-clinic-web\nWEB_PORT=5181\nJUNCTURA_APP_CLIENT_SECRET=never-exposed\n");
  const config = loadConfig({ env: { JUNCTURA_CLINIC_ENV: file }, cwd: dir });
  assert.equal(config.issuer, "https://id.example.test/identity/realms/junctura");
  assert.equal(config.port, 5181);
  assert.equal(config.issuerInternal, config.issuer, "keys come from the public issuer unless an internal address is given");
  assert.equal(loadConfig({ env: { JUNCTURA_CLINIC_ENV: file, JUNCTURA_ISSUER_INTERNAL: "http://host.docker.internal:8080/identity/realms/junctura/" }, cwd: dir }).issuerInternal, "http://host.docker.internal:8080/identity/realms/junctura");
  assert.equal(config.host, "127.0.0.1");
  assert.equal(JSON.stringify(config).includes("never-exposed"), false, "the backend client secret is not part of the configuration");
  assert.equal(loadConfig({ env: { JUNCTURA_CLINIC_ENV: file, PORT: "6000" }, cwd: dir }).port, 6000);
  assert.throws(() => loadConfig({ env: { JUNCTURA_CLINIC_ENV: file, PORT: "x" }, cwd: dir }), /PORT/);
});

test("fold ignores case and Vietnamese diacritics", () => {
  assert.equal(fold("Đặng Nguyễn Thị Bình"), "dang nguyen thi binh");
});

test("clinic data separates staff from patients and hides subjects", async () => {
  const data = await buildClinicData({ client: createFakeCore(), ...fixture });
  assert.deepEqual([...data.staff.keys()], ["ysi.tramyte", "letan.tram", "khach.tram"]);
  assert.equal((await data.list()).length, 2);
  assert.equal((await data.get("P0001")).referrals[0].referralId, "CT-1");
  assert.equal(await data.get("nope"), null);
});

test("dosesDue lists the next dose of a series and the yearly repeat, and nothing else", () => {
  const today = "2026-11-01";
  const dose = (code, date, doseNumber) => ({ vaccine: "x", code, date, doseNumber });
  assert.deepEqual(dosesDue([dose("141", "2025-09-01", 1)], today).map(d => [d.state, d.nextDose, d.due]), [["overdue", 2, "2026-09-01"]]);
  assert.deepEqual(dosesDue([dose("141", "2025-11-20", 1)], today).map(d => [d.state, d.due]), [["soon", "2026-11-20"]]);
  assert.deepEqual(dosesDue([dose("141", "2026-10-01", 1)], today), [], "a recent flu shot is not due");
  assert.deepEqual(dosesDue([dose("43", "2026-01-01", 3)], today), [], "a finished series is not due");
  assert.deepEqual(dosesDue([dose("43", "2026-01-01", 1), dose("43", "2026-02-01", 2)], today).map(d => d.nextDose), [3], "uses the latest dose");
  assert.deepEqual(dosesDue([dose("999", "2020-01-01", 1)], today), [], "unknown vaccines are ignored");
});

const installedContracts = new URL(import.meta.resolve("@junctura/health-contracts"));
const healthDir = resolve(process.env.JUNCTURA_HEALTH_DIR ?? fileURLToPath(new URL("..", installedContracts)));
test("the shared synthetic dataset loads when junctura-health is available", { skip: !existsSync(join(healthDir, "seed/generate.mjs")) && "junctura-health checkout not found" }, async () => {
  const data = await seedFromHealthDir({ healthDir, client: createFakeCore(), today: "2026-11-01" });
  assert.equal((await data.list()).length, 50);
  assert.ok(data.staff.has("ysi.tramyte"));
  const an = await data.get("P0001");
  assert.equal(an.patientName, "Nguyễn Văn An");
  assert.equal(an.allergies[0].substance, "Penicillin");
  assert.equal(an.allergies[0].severity, "severe");
  assert.equal("subject" in an, false);
  assert.deepEqual(await data.allergyConflicts("P0001", ["Amoxicillin"]), [
    { medicine: "Amoxicillin", allergen: "Penicillin", severity: "severe" },
  ]);
  const { loadData } = await import(pathToFileURL(join(healthDir, "seed/generate.mjs")).href);
  const { patients } = loadData("clinic.json");
  for (const [patientId, referralId, substance] of [
    ["P0001", "CT-2026-000123", "Penicillin"],
    ["P0002", "CT-BINH-CHUYEN-TUYEN", "Aspirin"],
  ]) {
    const dataSubject = patients.find(item => item.patientId === patientId).subject;
    for (const [slug, purpose, input] of [
      ["allergy-list", "treatment", {}], ["referral-summary", "referral_intake", { referralId }],
    ]) {
      const handler = createCapabilityHandler({ data, junctura: {
        redeemTicket: async () => ({ active: true, context: { purpose, dataSubject } }),
      } });
      let status;
      let result;
      const body = JSON.stringify({ invocationId: "demo", input });
      await handler({
        method: "POST", url: `/capabilities/${slug}`, headers: { "content-type": "application/json" },
        async *[Symbol.asyncIterator]() { yield Buffer.from(body); },
      }, {
        writeHead(value) { status = value; },
        end(payload) { result = JSON.parse(payload); },
      });
      assert.equal(status, 200);
      assert.deepEqual(validateValue(getContract(slug).outputSchema, result.output), []);
      const resources = result.output.entry.map(item => item.resource);
      const { name, gender, birthDate, ...patient } = resources.find(item => item.resourceType === "Patient");
      assert.deepEqual(patient, { id: patientId, resourceType: "Patient" });
      if (slug === "referral-summary") assert.ok(name?.[0]?.text && gender && birthDate);
      else assert.deepEqual([name, gender, birthDate], [undefined, undefined, undefined]);
      if (slug === "allergy-list") assert.deepEqual(resources[1].code, { text: substance });
      else {
        assert.equal(resources[0].id, referralId);
        const referral = (await data.get(patientId)).referrals.find(item => item.referralId === referralId);
        assert.deepEqual(resources[1].code, { text: referral.provisionalDiagnosis.name });
        assert.deepEqual(resources[0].reasonCode, [{ text: referral.reason }]);
      }
    }
  }
  const later = await seedFromHealthDir({ healthDir, client: createFakeCore(), today: "2026-12-02" });
  assert.equal((await later.get("P0001")).encounters.at(-1).date, "2026-11-28", "dates move with the demo day");
});
