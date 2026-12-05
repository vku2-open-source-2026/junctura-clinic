// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fold } from "./data.mjs";

const medicines = JSON.parse(readFileSync(new URL("./catalog/medicines.json", import.meta.url), "utf8"))
  .map(item => ({ ...item, key: fold(`${item.name} ${item.group}`) }));

function demoDiagnoses(healthDir) {
  if (!healthDir) return [];
  try {
    const data = JSON.parse(readFileSync(join(healthDir, "seed/catalog/diagnoses.json"), "utf8"));
    return Object.values(data).map(({ code, name }) => ({ code, name, key: fold(`${code} ${name}`) }));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export function createCatalogSearch(healthDir) {
  const catalogs = new Map([["diagnoses", demoDiagnoses(healthDir)], ["medicines", medicines]]);

  /** Entries whose code, name or group contains every word of the query; names that start with it come first. */
  return (kind, query = "", limit = 8) => {
    const entries = catalogs.get(kind);
    if (!entries) return null;
    const words = fold(String(query).trim()).split(/\s+/).filter(Boolean);
    const max = Math.min(Math.max(Number(limit) || 8, 1), 20);
    const hits = entries.filter(item => words.every(word => item.key.includes(word)));
    const first = fold(String(query).trim());
    const head = item => Number(item.key.startsWith(first));
    hits.sort((a, b) => head(b) - head(a) || (a.name ?? a.code).length - (b.name ?? b.code).length || a.key.localeCompare(b.key));
    return hits.slice(0, words.length ? max : 0).map(({ key, ...item }) => item);
  };
}
