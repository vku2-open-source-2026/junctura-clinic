// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomUUID } from "node:crypto";
import { validateClinicalWrite } from "./clinical-fhir.mjs";
import { DomainError } from "./errors.mjs";

const PAGE = 100;
const MAX_PAGES = 100;

/** The Core record store could not be reached or answered outside its contract. */
const unavailable = () => new DomainError("store-unavailable", 503);

/** A stable UUID for operations that must replay safely (the seed and startup schema declarations). */
export function keyFor(...parts) {
  const bytes = createHash("sha1").update(JSON.stringify(parts)).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Lists every record body of one collection, following the v2 cursor until the end. */
export async function listRecords(client, collection) {
  const items = [];
  let cursor;
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ limit: String(PAGE) });
      if (cursor) query.set("cursor", cursor);
      const response = await client.request(`/v2/data/${collection}?${query}`);
      if (response.ok === false) throw unavailable();
      const body = await response.json();
      if (!Array.isArray(body?.items)) throw new Error("invalid list response");
      for (const item of body.items) {
        if (item?.data && typeof item.data === "object" && !Array.isArray(item.data) && typeof item.id === "string") {
          items.push({ ...item.data, _coreId: item.id, _collection: collection });
        }
      }
      if (!body.nextCursor) return items;
      if (typeof body.nextCursor !== "string") throw new Error("invalid cursor");
      cursor = body.nextCursor;
    }
    throw new Error("too many pages");
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw unavailable();
  }
}

/** Creates one record with an Idempotency-Key. Returns the Core record envelope. */
export async function createRecord(client, collection, data, { idempotencyKey = randomUUID() } = {}) {
  validateClinicalWrite(collection, data);
  try {
    const response = await client.request(`/v2/data/${collection}`, {
      method: "POST", json: { data }, idempotencyKey,
    });
    if (response.ok === false) throw unavailable();
    const body = await response.json();
    if (typeof body?.id !== "string") throw new Error("invalid create response");
    return body;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw unavailable();
  }
}

/** Reads one record with the owner ETag needed for a later If-Match write. */
export async function readRecord(client, collection, id) {
  try {
    const response = await client.request(`/v2/data/${collection}/${encodeURIComponent(id)}`);
    if (response.ok === false) throw unavailable();
    const etag = response.headers.get("etag");
    if (!etag) throw new Error("record without ETag");
    return { ...(await response.json()), etag };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw unavailable();
  }
}

/** Replaces a record body under its current ETag. */
export async function patchRecord(client, collection, id, data, ifMatch, { idempotencyKey = randomUUID() } = {}) {
  validateClinicalWrite(collection, data);
  try {
    const response = await client.request(`/v2/data/${collection}/${encodeURIComponent(id)}`, {
      method: "PATCH", json: { data }, ifMatch, idempotencyKey,
    });
    if (response.ok === false) throw unavailable();
    return await response.json();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw unavailable();
  }
}

/** Deletes a record under its current ETag. */
export async function deleteRecord(client, collection, id, ifMatch, { idempotencyKey = randomUUID() } = {}) {
  try {
    const response = await client.request(`/v2/data/${collection}/${encodeURIComponent(id)}`, {
      method: "DELETE", ifMatch, idempotencyKey,
    });
    if (response.ok === false) throw unavailable();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw unavailable();
  }
}

/** Registers one collection schema; replaying the same desired-state PUT is safe. Core requires every policy field, even empty. */
export async function registerSchema(client, collection, schema) {
  try {
    const policy = { indexed: [], uniqueKey: null, searchable: [], sensitive: [], ...schema };
    const response = await client.request(`/v2/data-schemas/${collection}`, { method: "PUT", json: policy });
    if (response.ok === false) throw unavailable();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw unavailable();
  }
}
