// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { createCatalogSearch } from "./catalog.mjs";
import { HOSPITALS } from "./clinical-fhir.mjs";
import { DomainError } from "./data.mjs";
import { AuthError } from "./jwt.mjs";
import { REPORT_KINDS, buildReport, reportCsv } from "./reports.mjs";
import { can, knownRole } from "./roles.mjs";
import { ValidationError, bool, check, date, decimal, integer, list, object, oneOf, pattern, text } from "./validate.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8", ".ico": "image/x-icon", ".png": "image/png", ".txt": "text/plain; charset=utf-8",
};

const securityHeaders = config => ({
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "content-security-policy": [
    "default-src 'self'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
    `connect-src 'self' ${new URL(config.issuer).origin}`, "img-src 'self' data:", "style-src 'self' 'unsafe-inline'",
  ].join("; "),
});

const MAX_BODY = 64 * 1024;

/** An audit line written by capabilities.mjs, as the Junctura call it records. */
function callOf({ id, at, patientId, patientName, detail }) {
  let call = {};
  try { call = JSON.parse(detail ?? "{}"); } catch { /* an unreadable line is still listed, without details */ }
  return Object.fromEntries(Object.entries({ id, at, capability: call.capability, purpose: call.purpose, emergency: call.emergency === true, outcome: call.outcome, patientId, patientName }).filter(([, v]) => v !== undefined && v !== null));
}
const SEVERITY = ["mild", "moderate", "severe"];
const URGENCY = ["routine", "urgent", "emergency"];

const strict = { strict: true };
const diagnosis = label => object({ code: text("Mã bệnh", { max: 12, required: false }), name: text(label, { min: 2, max: 120 }) }, strict);
const override = { overrideAllergy: bool, overrideReason: text("Lý do kê thuốc dù có cảnh báo dị ứng", { min: 5, max: 200, required: false }) };
const needReason = input => {
  if (input.overrideAllergy && !input.overrideReason) throw new ValidationError({ overrideReason: "Nhập lý do kê thuốc dù có cảnh báo dị ứng." });
  return input;
};

/**
 * Request handler of the Clinic server: a small JSON API behind Junctura sign-in plus the
 * built web UI. Staff are the accounts of this application; every other signed-in person is
 * refused. What each role may do is in roles.mjs, and every write is recorded in the audit log.
 */
export function createApp({ config, data, verifier, summarizer }) {
  const base = securityHeaders(config);
  const searchCatalog = createCatalogSearch(config.healthDir);

  const send = (res, status, body, headers = {}) => {
    const payload = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
    res.writeHead(status, { ...base, "cache-control": "no-store", ...(payload && { "content-type": "application/json; charset=utf-8" }), ...headers });
    res.end(payload);
  };

  async function authenticate(req) {
    const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
    if (!match) throw new AuthError("sign in required");
    const claims = await verifier(match[1]);
    const user = data.staff.get(claims.preferred_username);
    return user && knownRole(user.role) ? { username: user.username, displayName: user.displayName, role: user.role } : null;
  }

  /** JSON body of a write; empty when the request has none (queue and stop actions send nothing). */
  async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) throw new DomainError("payload-too-large", 413);
      chunks.push(chunk);
    }
    if (size === 0) return null;
    if (!/^application\/json(;|$)/i.test(req.headers["content-type"] ?? "")) throw new DomainError("unsupported-media-type", 415);
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new ValidationError({ _: "Dữ liệu gửi lên không đọc được." });
    }
  }

  const today = () => data.today;
  const future = (label, required = false) => date(label, { max: today(), required });

  const demographicRules = {
    patientName: text("Họ tên", { min: 2, max: 80 }),
    birthYear: v => integer("Năm sinh", 1900, Number(today().slice(0, 4)))(v),
    sex: oneOf("giới tính", ["male", "female"]),
    ward: text("Xã/phường", { min: 1, max: 60 }),
    phone: value => {
      if (value === undefined || value === null || value === "") return undefined;
      if (typeof value !== "string" || /[^0-9+ -]/.test(value) || !/^\+?\d{8,15}$/.test(value.replace(/[ -]/g, ""))) {
        throw new RangeError("Nhập số điện thoại có từ 8 đến 15 chữ số. Có thể dùng dấu + ở đầu, khoảng trắng và dấu gạch ngang.");
      }
      return value.replace(/[ -]/g, "");
    },
  };
  const patientRules = {
    ...demographicRules,
    insuranceNo: pattern("Mã thẻ BHYT", /^[A-Z]{2}\d{13}$/, "2 chữ cái và 13 chữ số, ví dụ DN4797912345678", { normalize: value => value.replace(/\s+/g, "").toUpperCase() }),
    confirmDuplicate: bool,
  };
  const encounterRules = () => ({
    date: future("Ngày khám"),
    reason: text("Lý do khám", { min: 2, max: 200 }),
    vitals: object({
      temperatureC: decimal("Nhiệt độ", 30, 45), pulse: integer("Mạch", 20, 250, { required: false }), systolic: integer("Huyết áp tâm thu", 50, 260, { required: false }),
      diastolic: integer("Huyết áp tâm trương", 30, 160, { required: false }), spo2: integer("SpO2", 50, 100, { required: false }), weightKg: decimal("Cân nặng", 0.5, 300),
    }, strict),
    diagnosis: diagnosis("Chẩn đoán"),
    notes: text("Ghi chú khám", { max: 2000, required: false }),
    advice: text("Dặn dò", { max: 1000, required: false }),
    prescriptions: list("Thuốc kê", { name: text("Tên thuốc", { min: 2, max: 80 }), dose: text("Liều dùng", { max: 80 }), ongoing: bool }, { max: 10, ...strict }),
    queueId: v => integer("Số thứ tự", 1, 1e9, { required: false })(v),
    ...override,
  });

  const need = (user, permission) => {
    if (!can(user.role, permission)) throw new DomainError("forbidden", 403, { need: permission });
  };

  /** Routes behind sign-in. Returns [status, body] or undefined when nothing matches. */
  async function route(req, url, user) {
    const { method } = req;
    const path = url.pathname;
    const reading = method === "GET" || method === "HEAD";
    let match;

    if (reading) {
      if (path === "/api/me") return [200, { ...user, permissions: ["read", "register", "queue", "exam", "vaccinate", "refer", "audit.read", "report", "settings.write"].filter(item => can(user.role, item)) }];
      need(user, "read");
      if (path === "/api/patients") return [200, { patients: await data.list(url.searchParams.get("q") ?? "") }];
      if (path === "/api/overview") return [200, await data.overview()];
      if (path === "/api/vaccinations") return [200, { today: data.today, due: await data.vaccinesDue({ includePhone: true }) }];
      if (path === "/api/referrals") return [200, { referrals: await data.referrals() }];
      if (path === "/api/queue") return [200, { today: data.today, queue: await data.queueToday(url.searchParams.get("station") || undefined) }];
      if (path === "/api/stations") return [200, { stations: await data.stations() }];
      if (path === "/api/settings") return [200, { ...(await data.settings()), aiConfigured: Boolean(summarizer) }];
      if ((match = /^\/api\/catalog\/([a-z0-9]+)$/.exec(path))) {
        const items = searchCatalog(match[1], url.searchParams.get("q") ?? "", url.searchParams.get("limit") ?? 8);
        if (!items) throw new DomainError("unknown-catalog", 404);
        return [200, { items }];
      }
      if (path === "/api/reports" || path === "/api/reports.csv") {
        need(user, "report");
        const to = url.searchParams.get("to") || today();
        const from = url.searchParams.get("from") || new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
        let report;
        try { report = await buildReport(data, { from, to, today: today() }); } catch (error) { if (error instanceof RangeError) throw new DomainError(error.message, 422); throw error; }
        if (path === "/api/reports") return [200, report];
        const kind = url.searchParams.get("kind") ?? "daily";
        if (!Object.hasOwn(REPORT_KINDS, kind)) throw new DomainError("unknown-report-kind", 422);
        await data.log(user, "report.export", null, `${kind} ${from}..${to}`);
        return [200, reportCsv(report, kind), { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="bao-cao-${REPORT_KINDS[kind]}-${from}-${to}.csv"` }];
      }
      if (path === "/api/audit") {
        need(user, "audit.read");
        return [200, { entries: await data.audit({ limit: url.searchParams.get("limit") ?? 100, patientId: url.searchParams.get("patient") || undefined, calls: false }) }];
      }
      if (path === "/api/junctura-calls") {
        need(user, "audit.read");
        return [200, { calls: (await data.audit({ limit: url.searchParams.get("limit") ?? 100, calls: true })).map(callOf) }];
      }
      if ((match = /^\/api\/patients\/([A-Za-z0-9-]{1,32})\/summary$/.exec(path))) {
        const station = await data.settings();
        if (!station.aiSummary) throw new DomainError("summary-disabled", 409);
        const lines = await data.summaryOf(match[1]);
        if (!lines) throw new DomainError("patient-not-found", 404);
        if (station.aiModel && summarizer) {
          try {
            const modelLines = await summarizer(await data.get(match[1]), data.today);
            await data.log(user, "summary.view", match[1], "Tóm tắt bằng mô hình AI (đã ẩn danh)");
            return [200, { kind: "ai", lines: modelLines }];
          } catch (error) {
            console.error(`AI summary failed: ${error.message}`);
            await data.log(user, "summary.view", match[1], "Mô hình AI không trả lời, dùng tóm tắt theo mẫu");
            return [200, { kind: "template", lines, notice: "ai-unavailable" }];
          }
        }
        await data.log(user, "summary.view", match[1], "Tóm tắt tự động");
        return [200, { kind: "template", lines }];
      }
      if ((match = /^\/api\/patients\/([A-Za-z0-9-]{1,32})$/.exec(path))) {
        const includeJuncturaPatientId = url.searchParams.get("include") === "juncturaPatientId" && can(user.role, "refer");
        const patient = await data.get(match[1], { includeJuncturaPatientId });
        if (!patient) throw new DomainError("patient-not-found", 404);
        if (config.provenance) {
          const { patients, referrals } = await data.reportSource();
          const coreIdsByReferral = new Map(referrals.filter(row => row.patient_id === patient.patientId).map(row => [row.referral_id, row._coreId]));
          patient.coreId = patients.find(row => row.patient_id === patient.patientId)?._coreId;
          patient.referrals = patient.referrals.map(referral => ({ ...referral, coreId: coreIdsByReferral.get(referral.referralId) }));
        }
        await data.log(user, "patient.view", match[1]);
        return [200, patient];
      }
      return undefined;
    }

    if (method !== "POST" && method !== "PUT") return [405, { error: "method-not-allowed" }];
    const body = await readBody(req);

    if (path === "/api/patients") {
      need(user, "register");
      const input = check(body, patientRules);
      return [201, await data.createPatient(input, user)];
    }
    if ((match = /^\/api\/patients\/([A-Za-z0-9-]{1,32})$/.exec(path)) && method === "PUT") {
      need(user, "register");
      const input = check(body, { ...demographicRules, confirmDuplicate: bool });
      return [200, await data.updatePatient(match[1], input, user)];
    }
    if (path === "/api/queue") {
      need(user, "queue");
      const input = check(body, { patientId: text("Người bệnh", { max: 32 }), reason: text("Lý do đến khám", { min: 2, max: 200 }), priority: oneOf("mức ưu tiên", ["normal", "urgent"], { required: false }), stationId: text("Điểm khám", { max: 32, required: false }) });
      return [201, await data.enqueue(input, user)];
    }
    if ((match = /^\/api\/queue\/(\d+)\/(call|done|cancel)$/.exec(path))) {
      need(user, match[2] === "done" ? "exam" : "queue");
      const id = Number(match[1]);
      return [200, match[2] === "call" ? await data.callQueue(id, user) : match[2] === "done" ? await data.finishQueue(id, user) : await data.cancelQueue(id, user)];
    }
    if (path === "/api/settings") {
      need(user, "settings.write");
      const input = check(body, { aiSummary: v => (v === undefined ? undefined : bool(v)), aiModel: v => (v === undefined ? undefined : bool(v)) });
      if (input.aiModel && !summarizer) throw new DomainError("ai-not-configured", 409);
      return [200, { ...(await data.updateSettings(input, user)), aiConfigured: Boolean(summarizer) }];
    }
    if (path === "/api/stations") {
      if (method !== "POST") return [405, { error: "method-not-allowed" }];
      need(user, "settings.write");
      return [201, { stations: await data.addStation(check(body, { name: text("Tên điểm khám", { min: 2, max: 80 }) }).name, user) }];
    }
    if ((match = /^\/api\/stations\/([a-z0-9-]{1,32})$/.exec(path)) && method === "PUT") {
      need(user, "settings.write");
      return [200, { stations: await data.renameStation(match[1], check(body, { name: text("Tên điểm khám", { min: 2, max: 80 }) }).name, user) }];
    }
    if ((match = /^\/api\/patients\/([A-Za-z0-9-]{1,32})\/insurance$/.exec(path)) && method === "PUT") {
      need(user, "register");
      return [200, await data.setInsurance(match[1], check(body, { insuranceNo: patientRules.insuranceNo }).insuranceNo, user)];
    }
    if ((match = /^\/api\/patients\/([A-Za-z0-9-]{1,32})\/referrals\/([A-Za-z0-9-]{1,40})\/status$/.exec(path)) && method === "PUT") {
      need(user, "refer");
      return [200, await data.setReferralStatus(match[1], match[2], check(body, { status: oneOf("trạng thái", ["issued", "received", "cancelled"]) }).status, user)];
    }

    if ((match = /^\/api\/patients\/([A-Za-z0-9-]{1,32})\/(allergies|conditions|medications|encounters|vaccinations|referrals)$/.exec(path))) {
      const [, id, part] = match;
      if (part === "allergies") {
        if (method !== "PUT") return [405, { error: "method-not-allowed" }];
        need(user, "exam");
        const input = check(body, {
          noKnownAllergies: bool,
          items: list("Dị ứng", { substance: text("Chất gây dị ứng", { min: 2, max: 80 }), severity: oneOf("mức độ", SEVERITY), reaction: text("Phản ứng", { min: 2, max: 160 }) }, { max: 20, ...strict }),
        }, strict);
        return [200, await data.setAllergies(id, input, user)];
      }
      if (method !== "POST") return [405, { error: "method-not-allowed" }];
      if (part === "conditions") {
        need(user, "exam");
        return [201, await data.addCondition(id, check(body, { code: text("Mã bệnh", { max: 12, required: false }), name: text("Tên bệnh", { min: 2, max: 120 }), since: future("Ngày bắt đầu", true) }, strict), user)];
      }
      if (part === "medications") {
        need(user, "exam");
        const input = needReason(check(body, { name: text("Tên thuốc", { min: 2, max: 80 }), dose: text("Liều dùng", { max: 80 }), since: future("Ngày bắt đầu"), ...override }));
        return [201, await data.addMedication(id, input, user)];
      }
      if (part === "encounters") {
        need(user, "exam");
        return [201, await data.addEncounter(id, needReason(check(body, encounterRules(), strict)), user)];
      }
      if (part === "vaccinations") {
        need(user, "vaccinate");
        return [201, await data.addVaccination(id, check(body, { code: text("Vắc xin", { max: 12 }), date: future("Ngày tiêm"), lot: text("Số lô", { max: 40, required: false }) }), user)];
      }
      need(user, "refer");
      const input = check(body, {
        toFacility: oneOf("nơi nhận", Object.keys(HOSPITALS)), urgency: oneOf("mức độ", URGENCY), reason: text("Lý do chuyển tuyến", { min: 5, max: 500 }),
        provisionalDiagnosis: diagnosis("Chẩn đoán sơ bộ"), treatmentGiven: text("Xử trí đã làm", { max: 500, required: false }),
      }, strict);
      return [201, await data.addReferral(id, input, user)];
    }
    if ((match = /^\/api\/patients\/([A-Za-z0-9-]{1,32})\/medications\/(\d+)\/stop$/.exec(path)) && method === "POST") {
      need(user, "exam");
      return [200, await data.stopMedication(match[1], Number(match[2]), user)];
    }
    return undefined;
  }

  /** Answers a validation or domain rule as its HTTP error; false when the error is something else. */
  function answerFailure(res, error) {
    if (error instanceof ValidationError) return send(res, 422, { error: "invalid", fields: error.fields }), true;
    if (error instanceof DomainError) {
      const { fields, ...extra } = error.extra;
      return send(res, error.status, { error: error.code, ...(fields && { fields }), ...extra }), true;
    }
    return false;
  }

  // Self service for people at the station: no sign-in, and nothing that identifies a person comes back, only a ticket number.
  const attempts = new Map();
  const tooMany = (req, now = Date.now()) => {
    const who = req.socket.remoteAddress ?? "?";
    const recent = (attempts.get(who) ?? []).filter(at => now - at < 600_000);
    recent.push(now);
    attempts.set(who, recent);
    if (attempts.size > 5000) for (const [key, list] of attempts) if (!list.some(at => now - at < 600_000)) attempts.delete(key);
    return recent.length > 8;
  };
  async function publicRoute(req, url) {
    const path = url.pathname;
    const station = url.searchParams.get("station") || "main";
    if (path === "/api/public/info" && req.method === "GET") return [200, { facility: data.facility, today: data.today, stations: await data.stations() }];
    if (path === "/api/public/board" && req.method === "GET") {
      if (!(await data.stations()).some(item => item.id === station)) throw new DomainError("station-not-found", 404);
      return [200, await data.board(station)];
    }
    if (path === "/api/public/ticket" && req.method === "POST") {
      if (tooMany(req)) throw new DomainError("too-many-requests", 429);
      const input = check(await readBody(req), {
        patientName: text("Họ tên", { min: 2, max: 80 }), birthYear: patientRules.birthYear,
        reason: text("Lý do đến khám", { min: 2, max: 200, required: false }), stationId: text("Điểm khám", { max: 32, required: false }),
      });
      return [200, await data.selfTicket({ ...input, reason: input.reason ?? "Tự lấy số tại trạm" })];
    }
    return undefined;
  }

  async function api(req, res, url) {
    if (url.pathname.startsWith("/api/public/")) {
      try {
        const result = await publicRoute(req, url);
        return result ? send(res, result[0], result[1]) : send(res, 404, { error: "not-found" });
      } catch (error) {
        if (answerFailure(res, error)) return;
        throw error;
      }
    }
    if (url.pathname === "/api/config") {
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method-not-allowed" }, { allow: "GET, HEAD" });
      return send(res, 200, { issuer: config.issuer, clientId: config.webClientId, facility: data.facility, provenance: config.provenance ?? null });
    }
    let user;
    try {
      user = await authenticate(req);
    } catch (error) {
      if (!(error instanceof AuthError)) console.error(`token check failed: ${error.message}`);
      return send(res, 401, { error: "unauthenticated" }, { "www-authenticate": "Bearer" });
    }
    if (!user) return send(res, 403, { error: "not-clinic-staff" });
    try {
      const result = await route(req, url, user);
      return result ? send(res, result[0], result[1], result[2]) : send(res, 404, { error: "not-found" });
    } catch (error) {
      if (answerFailure(res, error)) return;
      throw error;
    }
  }

  function serveStatic(res, pathname) {
    const target = normalize(join(config.staticDir, pathname === "/" ? "index.html" : pathname));
    const root = config.staticDir + sep;
    let file = target.startsWith(root) && existsSync(target) && statSync(target).isFile() ? target : null;
    // Unknown paths without an extension belong to the single-page app.
    if (!file && !extname(pathname)) file = join(config.staticDir, "index.html");
    if (!file || !existsSync(file)) return send(res, 404, { error: "not-found" });
    const immutable = pathname.startsWith("/assets/");
    res.writeHead(200, { ...base, "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
    createReadStream(file).pipe(res);
  }

  return async function handle(req, res) {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/healthz") return send(res, 200, { status: "ok" });
      if (url.pathname.startsWith("/api/")) return await api(req, res, url);
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method-not-allowed" }, { allow: "GET, HEAD" });
      return serveStatic(res, decodeURIComponent(url.pathname));
    } catch (error) {
      console.error(error);
      if (!res.headersSent) send(res, 500, { error: "internal-error" });
      else res.end();
    }
  };
}
