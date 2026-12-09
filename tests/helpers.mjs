// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createApp } from "../server/app.mjs";
import { buildClinicData } from "../server/data.mjs";
import { createVerifier } from "../server/jwt.mjs";

export const ISSUER = "https://id.example.test/identity/realms/junctura";
export const CLIENT = "health-clinic-web";

export function makeSigner(kid = "k1") {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const sign = (claims = {}, { header = {}, key = privateKey } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const body = { iss: ISSUER, azp: CLIENT, exp: now + 300, preferred_username: "ysi.tramyte", ...claims };
    const head = encode({ alg: "RS256", typ: "JWT", kid, ...header });
    const input = `${head}.${encode(body)}`;
    return `${input}.${createSign("RSA-SHA256").update(input).sign(key).toString("base64url")}`;
  };
  return { jwk, sign, privateKey };
}

export const TODAY = "2026-11-01";

export const fixture = {
  clinic: {
    facility: "Trạm Y tế thử nghiệm",
    patients: [
      {
        subject: "s-1", patientId: "P0001", patientName: "Nguyễn Văn An", birthYear: 1968, sex: "male", ward: "Hòa Khánh Bắc",
        allergies: [{ substance: "Penicillin", severity: "severe", reaction: "Nổi mề đay" }], chronicConditions: [], currentMedications: [],
        encounters: [{ date: "2026-03-18", reason: "Tái khám" }, { date: "2026-10-28", reason: "Đau ngực" }], vaccinations: [],
      },
      {
        subject: "s-2", patientId: "P0002", patientName: "Trần Thị Bình", birthYear: 1975, sex: "female", ward: "Hòa Khánh Bắc",
        allergies: [], chronicConditions: [], currentMedications: [], encounters: [{ date: "2026-10-30", reason: "Ho", diagnosis: { code: "J06.9", name: "Viêm đường hô hấp trên" } }],
        vaccinations: [
          { vaccine: "Vắc xin cúm mùa", code: "141", date: "2025-09-01", doseNumber: 1 },
          { vaccine: "Vắc xin viêm gan B", code: "43", date: "2026-10-10", doseNumber: 1 },
          { vaccine: "Vắc xin COVID-19", code: "213", date: "2026-10-20", doseNumber: 1 },
        ],
      },
    ],
    referrals: [{ referralId: "CT-1", subject: "s-1", issuedAt: "2026-10-28T08:00:00.000Z", toFacility: "Bệnh viện", urgency: "urgent", reason: "Đau ngực", provisionalDiagnosis: { code: "R07.4", name: "Đau ngực" }, fromFacility: "Trạm Y tế thử nghiệm" }],
  },
  accounts: {
    users: [
      { subject: "u-1", username: "ysi.tramyte", displayName: "Y sĩ Lê Thị Hoa", role: "clinic-staff", app: "junctura-clinic" },
      { subject: "u-2", username: "bacsi.benhvien", displayName: "BS. Phạm Minh Quang", role: "physician", app: "junctura-hospital" },
      { subject: "u-3", username: "letan.tram", displayName: "Lễ tân Nguyễn Thu", role: "clinic-reception", app: "junctura-clinic" },
      { subject: "u-4", username: "khach.tram", displayName: "Tài khoản vai trò lạ", role: "clinic-guest", app: "junctura-clinic" },
    ],
  },
};

const failure = (status, code) => Object.assign(new Error(code), { status, code });

/**
 * A small in-memory stand-in for Junctura DX-OS `/v2/data` and `/v2/data-schemas`.
 * It enforces the contract the app relies on: ETags on reads, If-Match on updates,
 * an Idempotency-Key on creates, and cursor pagination.
 */
export function createFakeCore({ pageSize = 100 } = {}) {
  const collections = new Map();
  const schemas = new Map();
  const receipts = new Map();
  const requests = [];
  let sequence = 0;
  const collectionOf = name => { if (!collections.has(name)) collections.set(name, []); return collections.get(name); };
  const etagOf = record => `"record-${record.id}-${record.version}"`;
  const envelope = (record, versioned = false) => ({
    id: record.id, collection: record.collection, data: structuredClone(record.data), created_at: record.created_at,
    ...(versioned && { version: record.version }),
  });
  const respond = (body, status = 200, headers = {}) => new Response(body === undefined ? null : JSON.stringify(body), {
    status, headers: { "content-type": "application/json", ...headers },
  });

  async function request(path, { method = "GET", json, ifMatch, idempotencyKey } = {}) {
    requests.push({ path, method, ifMatch, idempotencyKey, json });
    const url = new URL(path, "http://core.test");
    if (path === "/v1/workflows/definitions") {
      return respond({ items: [{ id: "transfer-definition", key: "junctura_chuyen_tuyen" }] });
    }
    if (path === "/v1/workflows/executions" && method === "POST") {
      if (!idempotencyKey || json.definitionId !== "transfer-definition") throw failure(400, "invalid_execution");
      if (!receipts.has(idempotencyKey)) receipts.set(idempotencyKey, { id: randomUUID(), status: "running" });
      return respond(receipts.get(idempotencyKey), 201);
    }
    if (method === "PUT" && url.pathname.startsWith("/v2/data-schemas/")) {
      const collection = decodeURIComponent(url.pathname.slice("/v2/data-schemas/".length));
      // The same required policy fields as Core's parseCollectionSchema.
      if (!json || typeof json !== "object" || json.schema?.type !== "object" ||
        !["indexed", "uniqueKey", "searchable", "sensitive"].every(key => Object.hasOwn(json, key)) ||
        !Array.isArray(json.indexed) || !Array.isArray(json.searchable) || !Array.isArray(json.sensitive) ||
        !(json.uniqueKey === null || typeof json.uniqueKey === "string")) {
        throw failure(400, "invalid_schema");
      }
      schemas.set(collection, structuredClone(json));
      return respond({ collection, schema: json.schema }, 200);
    }
    const match = /^\/v2\/data\/([a-z][a-z0-9_-]{0,62})(?:\/([^/]+))?$/.exec(url.pathname);
    if (!match) throw failure(404, "not_found");
    const collection = match[1];
    const encodedId = match[2];
    if (!encodedId) {
      if (method === "GET") {
        const all = collectionOf(collection);
        const limit = Math.min(Number(url.searchParams.get("limit") ?? 100) || 100, pageSize);
        const offset = Number(url.searchParams.get("cursor") ?? 0) || 0;
        const slice = all.slice(offset, offset + limit);
        return respond({
          items: slice.map(record => envelope(record)),
          nextCursor: offset + limit < all.length ? String(offset + limit) : null,
        });
      }
      if (method === "POST") {
        if (!idempotencyKey) throw failure(400, "idempotency_required");
        const digest = JSON.stringify(json);
        const prior = receipts.get(idempotencyKey);
        if (prior) {
          if (prior.digest !== digest) throw failure(422, "idempotency_key_reused");
          return respond({ ...envelope(prior.record, true), replayed: true }, 200, { etag: etagOf(prior.record) });
        }
        const record = { id: randomUUID(), collection, data: structuredClone(json.data), version: 1, created_at: new Date(Date.UTC(2026, 0, 1) + sequence++ * 1000).toISOString() };
        collectionOf(collection).push(record);
        receipts.set(idempotencyKey, { digest, record });
        return respond({ ...envelope(record, true), version: record.version }, 201, { etag: etagOf(record) });
      }
      throw failure(405, "method_not_allowed");
    }
    const id = decodeURIComponent(encodedId);
    const record = collectionOf(collection).find(item => item.id === id);
    if (!record) throw failure(404, "not_found");
    if (method === "GET") return respond({ ...envelope(record), version: record.version }, 200, { etag: etagOf(record) });
    if (method === "PATCH") {
      if (ifMatch !== etagOf(record)) throw failure(412, "precondition_failed");
      record.data = structuredClone(json.data);
      record.version += 1;
      return respond({ ...envelope(record), version: record.version }, 200, { etag: etagOf(record) });
    }
    if (method === "DELETE") {
      if (ifMatch !== etagOf(record)) throw failure(412, "precondition_failed");
      collectionOf(collection).splice(collectionOf(collection).indexOf(record), 1);
      return respond(undefined, 204);
    }
    throw failure(405, "method_not_allowed");
  }

  return {
    requests,
    schemas,
    async workflowDefinitions() { return (await this.request("/v1/workflows/definitions")).json(); },
    async startWorkflow(definitionId, input, idempotencyKey) {
      return (await this.request("/v1/workflows/executions", { method: "POST", json: { definitionId, input }, idempotencyKey })).json();
    },
    records: collection => collectionOf(collection),
    createRecord: async (collection, data) => {
      const response = await request(`/v2/data/${collection}`, { method: "POST", json: { data }, idempotencyKey: randomUUID() });
      return response.json();
    },
    getRecord: async (collection, id) => (await request(`/v2/data/${collection}/${encodeURIComponent(id)}`)).json(),
    request,
  };
}

/** Starts the real app on an ephemeral port with a fake identity provider key set. */
export async function startApp({ staticDir = "/nonexistent", healthDir, summarizer, client = createFakeCore(), today = TODAY, clinic = fixture.clinic, accounts = fixture.accounts } = {}) {
  const signer = makeSigner();
  const config = { issuer: ISSUER, webClientId: CLIENT, staticDir, healthDir };
  const verifier = createVerifier({ issuer: ISSUER, clientId: CLIENT, getJson: async () => ({ keys: [signer.jwk] }) });
  const data = await buildClinicData({ client, clinic, accounts, today });
  const server = createServer(createApp({ config, data, verifier, summarizer }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    signer, base, data, client,
    close: () => new Promise(resolve => server.close(resolve).on("close", () => data.close())),
  };
}
