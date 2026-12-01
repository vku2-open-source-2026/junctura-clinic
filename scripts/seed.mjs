// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
// Loads the synthetic Clinic dataset into Junctura DX-OS through /v2/data.
// The server never reads these files: run `npm run seed` once against the demo stack.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createJuncturaClient } from "@junctura/server-client";
import { loadConfig } from "../server/config.mjs";
import { buildClinicData } from "../server/data.mjs";

const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Reads the shared synthetic dataset and writes it into the app's Core collections. */
export async function seedFromHealthDir({ healthDir, client, today = localDay(), now = () => new Date() }) {
  const seed = await import(pathToFileURL(resolve(healthDir, "seed/generate.mjs")).href);
  const clinic = seed.rebase(seed.loadData("clinic.json"), today);
  const accounts = seed.loadData("accounts.json");
  return buildClinicData({ client, clinic, accounts, today, now });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const config = loadConfig();
  if (!config.junctura) {
    console.error("JUNCTURA_URL, JUNCTURA_APP_CLIENT_ID and JUNCTURA_APP_CLIENT_SECRET are required.");
    process.exit(1);
  }
  const flag = process.argv.indexOf("--today");
  const today = flag === -1 ? localDay() : process.argv[flag + 1];
  const client = createJuncturaClient({
    baseUrl: config.junctura.baseUrl,
    clientId: config.junctura.clientId,
    clientSecret: config.junctura.clientSecret,
  });
  const data = await seedFromHealthDir({ healthDir: config.healthDir, client, today });
  const patients = await data.list();
  console.log(`Seeded ${patients.length} patients and ${data.staff.size} staff accounts into Junctura DX-OS (${data.facility}).`);
}
