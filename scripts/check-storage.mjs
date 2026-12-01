// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
// Contest rule: a tier-3 app keeps no business data locally. The server may read
// static assets, but never open a database or write a data file.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../server/", import.meta.url));
const FORBIDDEN = /\bnode:sqlite\b|\bDatabaseSync\b|\bbetter-sqlite3\b|\bwriteFile(Sync)?\b|\bappendFile(Sync)?\b|\bcreateWriteStream\b/;
const TEST_PATH = /(^|\/)(tests?|__tests__)\//;
const SOURCE = /\.(mjs|cjs|js|ts|tsx)$/;

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

let checked = 0;
for (const file of walk(ROOT)) {
  const name = relative(ROOT, file);
  if (TEST_PATH.test(name) || !SOURCE.test(name)) continue;
  const hit = FORBIDDEN.exec(readFileSync(file, "utf8"));
  assert.equal(hit, null, `${name}: local persistence is forbidden (found ${hit?.[0]})`);
  checked++;
}
console.log(`Storage guard: ${checked} server files keep no local data store`);
