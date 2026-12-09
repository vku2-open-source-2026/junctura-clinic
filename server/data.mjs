// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { buildBundle, buildCondition, buildPatient, buildServiceRequest } from "@junctura/health-contracts/fhir";
import { clinicalCollections, clinicalProperties, decodeClinicalRow, encodeClinicalRow, HOSPITALS, textOnlyClinicalRow } from "./clinical-fhir.mjs";
import { findAllergyConflicts, fold as foldAllergen } from "./allergy-rules.mjs";
import { DomainError } from "./errors.mjs";
import { createRecord, deleteRecord, keyFor, listRecords, patchRecord, readRecord, registerSchema } from "./records.mjs";
import { summarize } from "./summary.mjs";
import { SCHEDULE, dosesDue } from "./vaccines.mjs";

export { DomainError } from "./errors.mjs";

const CLINIC_APP = "junctura-clinic";
const DAY = 86_400_000;
const FHIR_WORKFLOW_STATUS = Object.freeze({
  running: "active", completed: "completed", cancelled: "revoked", failed: "entered-in-error",
});
/** The station's calendar day: the server's local date, not UTC (UTC would make 00:00-07:00 in Vietnam count as yesterday). */
const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Folds case and diacritics so "nguyen" finds "Nguyễn". */
export const fold = text => String(text).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** One collection per former table, every name owned by this application. */
export const COLLECTIONS = Object.freeze({
  meta: "clinic_meta",
  staff: "clinic_staff",
  patients: "clinic_patients",
  allergies: "clinic_allergies",
  conditions: "clinic_conditions",
  medications: "clinic_medications",
  encounters: "clinic_encounters",
  vaccinations: "clinic_vaccinations",
  referrals: "clinic_referrals",
  queue: "clinic_queue",
  audit: "clinic_audit",
  settings: "clinic_settings",
  stations: "clinic_stations",
});

const text = (extra = {}) => ({ type: "string", ...extra });
const integer = (extra = {}) => ({ type: "integer", ...extra });
const boolean = (extra = {}) => ({ type: "boolean", ...extra });
const object = properties => ({ type: "object", properties });
const clinicalSchema = (collection, fields) => ({
  ...object({ ...fields, ...clinicalProperties(collection) }), required: ["resource"],
});

/** Desired-state schemas registered at startup after upgrading legacy clinical rows. */
export const SCHEMAS = Object.freeze({
  [COLLECTIONS.meta]: object({ key: text({ minLength: 1 }), value: text() }),
  [COLLECTIONS.staff]: object({
    username: text({ minLength: 1 }), display_name: text(), role: text(), app: text(), subject: text(),
  }),
  [COLLECTIONS.patients]: object({
    patient_id: text({ pattern: "^P[0-9]{4,}$" }), subject: text(), name: text({ minLength: 1 }), name_fold: text(),
    birth_year: integer({ minimum: 1900, maximum: 2100 }), sex: text({ enum: ["male", "female"] }), ward: text(),
    phone: text(), insurance_no: text(), no_known_allergies: boolean(), created_at: text(), updated_at: text(), vaccinations_updated_at: text(),
  }),
  [COLLECTIONS.allergies]: clinicalSchema(COLLECTIONS.allergies, { seq: integer({ minimum: 1 }) }),
  [COLLECTIONS.conditions]: clinicalSchema(COLLECTIONS.conditions, { seq: integer({ minimum: 1 }), since: text() }),
  [COLLECTIONS.medications]: object({
    patient_id: text(), seq: integer({ minimum: 1 }), name: text(), dose: text(), since: text(), stopped_on: text(),
  }),
  [COLLECTIONS.encounters]: clinicalSchema(COLLECTIONS.encounters, {
    seq: integer({ minimum: 1 }), reason: text(),
    vitals: text(), notes: text(), advice: text(), prescriptions: text(), by_user: text(),
  }),
  [COLLECTIONS.vaccinations]: object({
    patient_id: text(), seq: integer({ minimum: 1 }), vaccine: text(), code: text(), date: text(), dose_number: integer({ minimum: 1 }), lot: text(), by_user: text(),
  }),
  [COLLECTIONS.referrals]: clinicalSchema(COLLECTIONS.referrals, {
    issued_at: text(), recipientLabel: text(), treatment_given: text(), by_user: text(), draftKey: text(), encounterId: text(), workflowDefinitionId: text(), workflowId: text(),
  }),
  [COLLECTIONS.queue]: object({
    seq: integer({ minimum: 1 }), day: text(), ticket: integer({ minimum: 1 }), patient_id: text(), reason: text(), priority: text({ enum: ["normal", "urgent"] }),
    state: text({ enum: ["waiting", "called", "done", "cancelled"] }), created_at: text(), called_at: text(), done_at: text(), by_user: text(), station_id: text(),
  }),
  [COLLECTIONS.audit]: object({
    seq: integer({ minimum: 1 }), at: text(), username: text(), display_name: text(), action: text(), patient_id: text(), detail: text(),
  }),
  [COLLECTIONS.settings]: object({ key: text({ minLength: 1 }), value: text() }),
  [COLLECTIONS.stations]: object({ id: text({ minLength: 1 }), name: text(), created_at: text() }),
});

const json = value => (value === undefined || value === null ? undefined : JSON.stringify(value));
const parse = value => (value ? JSON.parse(value) : undefined);
const compact = object => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== null));
const maxSeq = rows => rows.reduce((top, row) => (Number(row.seq) > top ? Number(row.seq) : top), 0);

async function registerSchemas(client) {
  for (const [collection, schema] of Object.entries(SCHEMAS)) await registerSchema(client, collection, { schema });
}

async function migrateClinicalRows(client) {
  for (const collection of clinicalCollections) {
    for (const row of await listRecords(client, collection)) {
      if (row.resource && textOnlyClinicalRow(row) === row) continue;
      const current = await readRecord(client, collection, row._coreId);
      const updated = current.data.resource
        ? textOnlyClinicalRow(current.data)
        : encodeClinicalRow(collection, current.data, row._coreId);
      if (updated !== current.data) await patchRecord(client, collection, row._coreId, updated, current.etag);
    }
  }
}

function createClinicalRow(client, collection, row, idempotencyKey = randomUUID()) {
  return createRecord(client, collection, encodeClinicalRow(collection, row, idempotencyKey), { idempotencyKey });
}

async function readState(client) {
  const entries = await Promise.all(Object.entries(COLLECTIONS).map(async ([key, collection]) => {
    const rows = await listRecords(client, collection);
    return [key, clinicalCollections.includes(collection) ? rows.map(row => decodeClinicalRow(collection, row)) : rows];
  }));
  return Object.fromEntries(entries);
}

/** Copies the synthetic dataset into the Core record store once; replaying the same keys is safe. */
export async function seedClinicData({ client, clinic, accounts, today, now = () => new Date() }) {
  const meta = await listRecords(client, COLLECTIONS.meta);
  if (meta.some(item => item.key === "seeded")) return false;
  const stamp = typeof today === "string" ? `${today}T08:00:00.000Z` : now().toISOString();

  if (clinic) {
    await createRecord(client, COLLECTIONS.meta, { key: "facility", value: clinic.facility }, { idempotencyKey: keyFor("clinic", "meta", "facility") });
    await createRecord(client, COLLECTIONS.stations, { id: "main", name: clinic.facility, created_at: stamp }, { idempotencyKey: keyFor("clinic", "station", "main") });
    const counters = { allergies: 0, conditions: 0, medications: 0, encounters: 0, vaccinations: 0 };
    const bySubject = new Map();
    for (const patient of clinic.patients) {
      const patientData = compact({
        patient_id: patient.patientId, subject: patient.subject, name: patient.patientName, name_fold: fold(patient.patientName),
        birth_year: patient.birthYear, sex: patient.sex, ward: patient.ward, phone: patient.phone, no_known_allergies: false,
        created_at: stamp, updated_at: patient.updatedAt, vaccinations_updated_at: patient.vaccinationsUpdatedAt,
      });
      await createRecord(client, COLLECTIONS.patients, patientData, { idempotencyKey: keyFor("clinic", "patient", patient.patientId) });
      bySubject.set(patient.subject, patient.patientId);
      for (const [index, item] of patient.allergies.entries()) {
        await createClinicalRow(client, COLLECTIONS.allergies, { patient_id: patient.patientId, seq: ++counters.allergies, substance: item.substance, severity: item.severity, reaction: item.reaction },
          keyFor("clinic", "allergy", patient.patientId, index));
      }
      for (const [index, item] of patient.chronicConditions.entries()) {
        await createClinicalRow(client, COLLECTIONS.conditions, compact({ patient_id: patient.patientId, seq: ++counters.conditions, name: item.name, since: item.since }),
          keyFor("clinic", "condition", patient.patientId, index));
      }
      for (const [index, item] of patient.currentMedications.entries()) {
        await createRecord(client, COLLECTIONS.medications, { patient_id: patient.patientId, seq: ++counters.medications, name: item.name, dose: item.dose, since: item.since },
          { idempotencyKey: keyFor("clinic", "medication", patient.patientId, index) });
      }
      for (const [index, item] of patient.encounters.entries()) {
        await createClinicalRow(client, COLLECTIONS.encounters, compact({
          patient_id: patient.patientId, seq: ++counters.encounters, date: item.date, reason: item.reason,
          diagnosis_name: item.diagnosis?.name,
        }), keyFor("clinic", "encounter", patient.patientId, index));
      }
      for (const [index, item] of patient.vaccinations.entries()) {
        await createRecord(client, COLLECTIONS.vaccinations, compact({
          patient_id: patient.patientId, seq: ++counters.vaccinations, vaccine: item.vaccine, code: item.code, date: item.date, dose_number: item.doseNumber, lot: item.lot,
        }), { idempotencyKey: keyFor("clinic", "vaccination", patient.patientId, index) });
      }
    }
    for (const [index, item] of clinic.referrals.entries()) {
      const patientId = bySubject.get(item.subject);
      if (!patientId) continue;
      await createClinicalRow(client, COLLECTIONS.referrals, compact({
        referral_id: item.referralId, patient_id: patientId, issued_at: item.issuedAt, to_facility: item.toFacility, urgency: item.urgency, reason: item.reason,
        diagnosis_name: item.provisionalDiagnosis?.name, treatment_given: item.treatmentGiven, status: "issued",
      }), keyFor("clinic", "referral", item.referralId, index));
    }
  }

  if (accounts) {
    for (const user of accounts.users.filter(item => item.app === CLINIC_APP)) {
      await createRecord(client, COLLECTIONS.staff, compact({
        username: user.username, display_name: user.displayName, role: user.role, app: user.app, subject: user.subject,
      }), { idempotencyKey: keyFor("clinic", "staff", user.username) });
    }
  }

  await createRecord(client, COLLECTIONS.meta, { key: "seeded", value: stamp }, { idempotencyKey: keyFor("clinic", "meta", "seeded") });
  return true;
}

/**
 * Clinic data on the Junctura DX-OS record store: one `clinic_*` collection per former table,
 * declared at startup and read or written through `/v2/data`. Nothing is kept in this process.
 */
export async function createClinicData({ client, clinic, accounts, today, now = () => new Date(), seed = true } = {}) {
  if (!client) throw new TypeError("a Junctura client is required");
  // Core checks every existing row on PUT. The flat schemas allow the FHIR fields during migration.
  await migrateClinicalRows(client);
  await registerSchemas(client);
  if (seed && (clinic || accounts)) await seedClinicData({ client, clinic, accounts, today, now });

  const state = await readState(client);
  const facility = state.meta.find(item => item.key === "facility")?.value ?? "Trạm Y tế";
  const staff = new Map(state.staff.filter(user => user.app === CLINIC_APP).map(user => [user.username, compact({ username: user.username, displayName: user.display_name ?? user.username, role: user.role, subject: user.subject })]));
  const clock = typeof today === "string" ? () => today : () => localDay(now());
  const stamp = () => (typeof today === "string" ? `${today}T08:00:00.000Z` : now().toISOString());

  // ---------- reading ----------
  const patientRow = (state, patientId) => state.patients.find(item => item.patient_id === patientId);
  const need = (state, patientId) => {
    const patient = patientRow(state, patientId);
    if (!patient) throw new DomainError("patient-not-found", 404);
    return patient;
  };
  const allergiesOf = (state, patientId) => state.allergies
    .filter(item => item.patient_id === patientId)
    .sort((a, b) => Number(a.seq) - Number(b.seq))
    .map(item => ({ substance: item.substance, severity: item.severity, reaction: item.reaction }));
  const vaccinationsOf = (state, patientId) => state.vaccinations
    .filter(item => item.patient_id === patientId)
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.seq) - Number(b.seq))
    .map(item => compact({ vaccine: item.vaccine, code: item.code, date: item.date, doseNumber: item.dose_number, lot: item.lot }));
  /**
   * The seed lists recorded allergies only. An empty list cannot tell "confirmed none" from "never asked",
   * so it is "not recorded" unless staff explicitly confirmed that the person has no known allergies.
   */
  const allergyStateOf = (patient, count) => (count > 0 ? "recorded" : patient.no_known_allergies ? "none-known" : "not-recorded");
  const lastVisitOf = (state, patientId) => state.encounters
    .filter(item => item.patient_id === patientId)
    .reduce((last, item) => (!last || item.date > last ? item.date : last), null);
  const summary = (state, patient) => {
    const allergies = allergiesOf(state, patient.patient_id);
    return {
      patientId: patient.patient_id, patientName: patient.name, birthYear: patient.birth_year, sex: patient.sex, ward: patient.ward,
      allergyState: allergyStateOf(patient, allergies.length), allergyCount: allergies.length,
      severeAllergy: allergies.some(item => item.severity === "severe"), lastVisit: lastVisitOf(state, patient.patient_id),
    };
  };
  const nameOf = patient => ({ patientId: patient.patient_id, patientName: patient.name });
  const since = days => new Date(Date.parse(`${clock()}T00:00:00.000Z`) - days * DAY).toISOString().slice(0, 10);
  /** How often, and when last, the receiving side read each referral through Junctura (from the capability-call audit lines). */
  function referralViews(state) {
    const views = new Map();
    for (const line of [...state.audit].sort((a, b) => Number(a.seq) - Number(b.seq))) {
      if (line.action !== "capability.call") continue;
      let call;
      try { call = JSON.parse(line.detail); } catch { continue; }
      if (call?.capability !== "referral-summary" || call.outcome !== "answered" || typeof call.reference !== "string") continue;
      const seen = views.get(call.reference) ?? { viewCount: 0 };
      views.set(call.reference, { viewCount: seen.viewCount + 1, viewedAt: line.at });
    }
    return views;
  }
  const referralOf = (item, views) => compact({
    ...views.get(item.referral_id), status: item.status ?? "issued",
    referralId: item.referral_id, issuedAt: item.issued_at, toFacility: item.to_facility, urgency: item.urgency, reason: item.reason,
    provisionalDiagnosis: item.diagnosis_name ? { name: item.diagnosis_name } : undefined, treatmentGiven: item.treatment_given,
  });
  const encounterOf = item => compact({
    date: item.date, reason: item.reason, diagnosis: item.diagnosis_name ? { name: item.diagnosis_name } : undefined,
    vitals: parse(item.vitals), notes: item.notes, advice: item.advice, prescriptions: parse(item.prescriptions), by: item.by_user,
  });

  const referralEncounter = (state, patientId, day) => state.encounters
    .filter(item => item.patient_id === patientId && item.date <= day)
    .sort((a, b) => b.date.localeCompare(a.date) || Number(b.seq) - Number(a.seq))[0];

  function capabilityBundle(state, patientId, slug, input) {
    const row = patientRow(state, patientId);
    const patient = slug === "referral-summary" && row
      ? buildPatient({ id: patientId, name: [{ text: row.name }], gender: row.sex, birthDate: String(row.birth_year) }, slug)
      : buildPatient({ id: patientId }, slug);
    if (slug === "allergy-list") {
      const resources = state.allergies.filter(item => item.patient_id === patientId)
        .sort((a, b) => Number(a.seq) - Number(b.seq)).map(item => item.resource);
      return buildBundle([patient, ...resources], slug);
    }
    const referral = state.referrals.find(item => item.patient_id === patientId && item.referral_id === input.referralId
      && (item.status === "issued" || item.status === "received"));
    if (!referral) return null;
    const encounter = referral.encounterId
      ? state.encounters.find(item => item.patient_id === patientId && item.resource.id === referral.encounterId)
      : referralEncounter(state, patientId, referral.issued_at.slice(0, 10));
    if (!encounter) return null;
    const diagnosis = referral.diagnosis ?? encounter.diagnosis;
    if (!diagnosis) return null;
    const chronic = state.conditions.filter(item => item.patient_id === patientId)
      .sort((a, b) => a.since.localeCompare(b.since) || Number(a.seq) - Number(b.seq))
      .map(item => buildCondition({
        id: `chronic-${patientId}-${item.seq}`, subject: { reference: `Patient/${patientId}` }, code: { text: item.name },
        clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: "active" }] },
        onsetDateTime: item.since,
      }, slug));
    const request = buildServiceRequest({
      ...referral.resource,
      reasonReference: [{ reference: `Condition/${diagnosis.id}` }],
      ...(referral.treatment_given ? { note: [{ text: referral.treatment_given }] } : {}),
    }, slug);
    return buildBundle([request, diagnosis, ...chronic, encounter.resource, patient], slug);
  }

  function getFrom(state, patientId) {
    const patient = patientRow(state, patientId);
    if (!patient) return null;
    const allergies = allergiesOf(state, patientId);
    const vaccinations = vaccinationsOf(state, patientId);
    const views = referralViews(state);
    return compact({
      patientId, patientName: patient.name, birthYear: patient.birth_year, sex: patient.sex, ward: patient.ward, phone: patient.phone, insuranceNo: patient.insurance_no,
      allergyState: allergyStateOf(patient, allergies.length), allergies,
      chronicConditions: state.conditions.filter(item => item.patient_id === patientId).sort((a, b) => a.since.localeCompare(b.since) || Number(a.seq) - Number(b.seq))
        .map(item => compact({ id: item.seq, name: item.name, since: item.since })),
      currentMedications: state.medications.filter(item => item.patient_id === patientId && !item.stopped_on)
        .sort((a, b) => a.since.localeCompare(b.since) || Number(a.seq) - Number(b.seq))
        .map(item => ({ id: item.seq, name: item.name, dose: item.dose, since: item.since })),
      encounters: state.encounters.filter(item => item.patient_id === patientId).sort((a, b) => a.date.localeCompare(b.date) || Number(a.seq) - Number(b.seq)).map(encounterOf),
      vaccinations, vaccinesDue: dosesDue(vaccinations, clock()),
      referrals: state.referrals.filter(item => item.patient_id === patientId && item.status !== "draft").sort((a, b) => a.issued_at.localeCompare(b.issued_at) || a.referral_id.localeCompare(b.referral_id)).map(item => referralOf(item, views)),
      updatedAt: patient.updated_at, vaccinationsUpdatedAt: patient.vaccinations_updated_at,
    });
  }

  const allPatients = state => [...state.patients].sort((a, b) => a.patient_id.localeCompare(b.patient_id));
  const listFrom = (state, query = "") => {
    const needle = fold(query.trim());
    const insurance = needle.replace(/\s/g, "");
    const phone = /^[\d+.\s-]+$/.test(needle) ? needle.replace(/\D/g, "") : "";
    return allPatients(state).filter(patient => !needle || patient.name_fold.includes(needle) ||
      patient.patient_id.toLowerCase().includes(needle) ||
      (insurance && patient.insurance_no?.replace(/\s/g, "").toLowerCase().includes(insurance)) ||
      (phone && patient.phone?.replace(/[+.\s-]/g, "").includes(phone))
    ).map(patient => summary(state, patient));
  };

  const vaccinesDueFrom = (state, { includePhone = false } = {}) => allPatients(state)
    .flatMap(patient => {
      const phone = includePhone ? patient.phone?.trim() : undefined;
      return dosesDue(vaccinationsOf(state, patient.patient_id), clock()).map(item => ({
        ...nameOf(patient), birthYear: patient.birth_year, ...item,
        ...(item.state === "overdue" && phone && { phone }),
      }));
    })
    .sort((a, b) => a.due.localeCompare(b.due) || a.patientName.localeCompare(b.patientName, "vi"));
  const referralsFrom = state => {
    const views = referralViews(state);
    const patients = new Map(state.patients.map(patient => [patient.patient_id, patient]));
    return state.referrals.filter(item => item.status !== "draft").sort((a, b) => b.issued_at.localeCompare(a.issued_at) || b.referral_id.localeCompare(a.referral_id))
      .map(item => ({ ...referralOf(item, views), patientId: item.patient_id, patientName: patients.get(item.patient_id)?.name }));
  };

  // ---------- queue ----------
  /** Young children and older people are called ahead of ordinary arrivals (after urgent cases). */
  const groupOf = birthYear => { const age = Number(clock().slice(0, 4)) - birthYear; return age < 6 ? "child" : age >= 60 ? "senior" : null; };
  const queueItem = (state, item) => {
    const patient = patientRow(state, item.patient_id);
    const itemSummary = summary(state, patient);
    return {
      group: groupOf(patient.birth_year), station: item.station_id ?? "main",
      id: item.seq, ticket: String(item.ticket).padStart(3, "0"), patientId: item.patient_id, patientName: patient.name, birthYear: patient.birth_year, sex: patient.sex,
      reason: item.reason, priority: item.priority, state: item.state, since: item.created_at, calledAt: item.called_at ?? null, doneAt: item.done_at ?? null,
      severeAllergy: itemSummary.severeAllergy, allergyState: itemSummary.allergyState,
    };
  };
  const rank = entry => (entry.state !== "waiting" ? 3 : entry.priority === "urgent" ? 0 : entry.group ? 1 : 2);
  const queueTodayFrom = (state, stationId) => {
    const found = state.queue.filter(item => item.day === clock() && (!stationId || (item.station_id ?? "main") === stationId));
    return found.map(item => queueItem(state, item)).sort((a, b) => rank(a) - rank(b) || a.ticket.localeCompare(b.ticket));
  };

  function overviewFrom(state) {
    const all = allPatients(state);
    const due = vaccinesDueFrom(state);
    const encounters = [...state.encounters].sort((a, b) => b.date.localeCompare(a.date) || Number(b.seq) - Number(a.seq));
    const patients = new Map(state.patients.map(patient => [patient.patient_id, patient]));
    const refs = referralsFrom(state);
    const severe = all.map(patient => summary(state, patient)).filter(item => item.severeAllergy);
    const line = queueTodayFrom(state);
    return {
      today: clock(),
      counts: {
        patients: all.length, severeAllergy: severe.length,
        vaccinesOverdue: due.filter(item => item.state === "overdue").length, vaccinesSoon: due.filter(item => item.state === "soon").length,
        encounters30d: encounters.filter(item => item.date >= since(30)).length, referrals30d: refs.filter(item => item.issuedAt.slice(0, 10) >= since(30)).length,
        waiting: line.filter(item => item.state === "waiting").length, inExam: line.filter(item => item.state === "called").length, seenToday: line.filter(item => item.state === "done").length,
      },
      severeAllergy: severe.slice(0, 5),
      recentEncounters: encounters.slice(0, 8).map(item => compact({ patientId: item.patient_id, patientName: patients.get(item.patient_id)?.name, date: item.date, reason: item.reason, diagnosis: item.diagnosis_name ? { name: item.diagnosis_name } : undefined })),
      recentReferrals: refs.slice(0, 4),
      queue: line.filter(item => item.state !== "done" && item.state !== "cancelled").slice(0, 6),
    };
  }

  // ---------- audit ----------
  async function log(by, action, patientId, detail) {
    // Only the audit collection decides the next sequence number.
    const audit = await listRecords(client, COLLECTIONS.audit);
    await createRecord(client, COLLECTIONS.audit, compact({
      seq: maxSeq(audit) + 1, at: stamp(), username: by.username, display_name: by.displayName ?? by.username,
      action, patient_id: patientId ?? undefined, detail: detail ?? undefined,
    }));
  }
  /** `calls`: true lists only the capability calls other apps made through Junctura, false leaves them out, omitted lists everything. */
  function auditFrom(state, { limit = 100, patientId, calls } = {}) {
    const max = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const patients = new Map(state.patients.map(patient => [patient.patient_id, patient]));
    return [...state.audit]
      .filter(item => (!patientId || item.patient_id === patientId) && (calls !== true || item.action === "capability.call") && (calls !== false || item.action !== "capability.call"))
      .sort((a, b) => Number(b.seq) - Number(a.seq))
      .slice(0, max)
      .map(item => compact({
        id: item.seq, at: item.at, username: item.username, displayName: item.display_name, action: item.action,
        patientId: item.patient_id, patientName: item.patient_id ? patients.get(item.patient_id)?.name : undefined, detail: item.detail,
      }));
  }

  // ---------- writing helpers ----------
  const touch = async (state, patientId, changes = {}) => {
    const patient = need(state, patientId);
    const at = stamp();
    await patchRow(state, patient, { ...changes, updated_at: at });
  };
  async function patchRow(state, row, changes) {
    const collection = row._collection;
    if (!collection) throw new Error("row without collection");
    const current = await readRecord(client, collection, row._coreId);
    await patchRecord(client, collection, row._coreId, { ...current.data, ...changes }, current.etag);
    Object.assign(row, changes);
  }

  // ---------- allergy check ----------
  function allergyConflictsFrom(state, patientId, names) {
    return findAllergyConflicts(names.map(name => ({ name })), allergiesOf(state, patientId));
  }
  function guardAllergy(state, patientId, names, override) {
    const conflicts = allergyConflictsFrom(state, patientId, names);
    if (conflicts.length && !override) throw new DomainError("allergy-conflict", 409, { conflicts });
    return conflicts;
  }

  // ---------- writing ----------
  const nextPatientId = state => `P${String(state.patients.reduce((top, patient) => Math.max(top, Number(patient.patient_id.slice(1)) || 0), 0) + 1).padStart(4, "0")}`;

  function guardDuplicate(state, input, patientId) {
    const duplicate = state.patients.filter(patient => patient.patient_id !== patientId && patient.name_fold === fold(input.patientName) && patient.birth_year === input.birthYear);
    if (duplicate.length && !input.confirmDuplicate) throw new DomainError("possible-duplicate", 409, { matches: duplicate.map(patient => summary(state, patient)) });
  }

  async function createPatient(input, by) {
    const state = await readState(client);
    guardDuplicate(state, input);
    const patientId = nextPatientId(state);
    const at = stamp();
    await createRecord(client, COLLECTIONS.patients, compact({
      patient_id: patientId, name: input.patientName, name_fold: fold(input.patientName), birth_year: input.birthYear, sex: input.sex, ward: input.ward,
      phone: input.phone, insurance_no: input.insuranceNo, no_known_allergies: false, created_at: at, updated_at: at,
    }));
    await log(by, "patient.create", patientId, "Thêm người bệnh mới");
    return getFrom(await readState(client), patientId);
  }

  async function updatePatient(patientId, input, by) {
    const state = await readState(client);
    const patient = need(state, patientId);
    const nameFold = fold(input.patientName);
    if (patient.name_fold !== nameFold || patient.birth_year !== input.birthYear) guardDuplicate(state, input, patientId);
    // The Core record schema stores phone as a string. An empty string removes a previously entered number.
    await touch(state, patientId, {
      name: input.patientName, name_fold: nameFold, birth_year: input.birthYear, sex: input.sex, ward: input.ward, phone: input.phone ?? "",
    });
    await log(by, "patient.update", patientId, "Cập nhật thông tin hành chính");
    return getFrom(await readState(client), patientId);
  }

  const allergyWrites = new Map();
  async function setAllergies(patientId, input, by) {
    const previous = allergyWrites.get(patientId);
    const write = (previous ?? Promise.resolve()).catch(() => {}).then(() => writeAllergies(patientId, input, by));
    allergyWrites.set(patientId, write);
    try {
      return await write;
    } finally {
      if (allergyWrites.get(patientId) === write) allergyWrites.delete(patientId);
    }
  }

  async function writeAllergies(patientId, input, by) {
    const state = await readState(client);
    need(state, patientId);
    const surplus = state.allergies.filter(item => item.patient_id === patientId);
    const updates = [];
    const additions = [];
    let seq = maxSeq(state.allergies);
    let lastSeq = 0;
    for (const { substance, severity, reaction } of input.items) {
      const changes = { substance, severity, reaction };
      const key = foldAllergen(substance);
      const index = surplus.findIndex(item => foldAllergen(item.substance) === key);
      if (index === -1) {
        lastSeq = ++seq;
        additions.push(encodeClinicalRow(COLLECTIONS.allergies, { patient_id: patientId, seq: lastSeq, ...changes }, randomUUID()));
      } else {
        const [existing] = surplus.splice(index, 1);
        lastSeq = existing.seq > lastSeq ? existing.seq : ++seq;
        if (existing.seq !== lastSeq || existing.substance !== substance || existing.severity !== severity || existing.reaction !== reaction) {
          const row = encodeClinicalRow(COLLECTIONS.allergies, { patient_id: patientId, seq: lastSeq, ...changes }, existing.resource.id);
          updates.push({ existing, row });
        }
      }
    }
    for (const row of additions) await createRecord(client, COLLECTIONS.allergies, row);
    for (const { existing, row } of updates) await patchRow(state, existing, row);
    await touch(state, patientId, { no_known_allergies: input.items.length === 0 && input.noKnownAllergies });
    // Keep old allergens until every requested row has been saved.
    for (const item of surplus) {
      const current = await readRecord(client, COLLECTIONS.allergies, item._coreId);
      await deleteRecord(client, COLLECTIONS.allergies, item._coreId, current.etag);
    }
    await log(by, "allergy.update", patientId, input.items.length ? `${input.items.length} dị ứng` : input.noKnownAllergies ? "Xác nhận chưa biết dị ứng nào" : "Xóa danh sách dị ứng (về chưa ghi nhận)");
    return getFrom(await readState(client), patientId);
  }

  async function addCondition(patientId, input, by) {
    const state = await readState(client);
    need(state, patientId);
    await createClinicalRow(client, COLLECTIONS.conditions, compact({ patient_id: patientId, seq: maxSeq(state.conditions) + 1, name: input.name, since: input.since }));
    await touch(state, patientId);
    await log(by, "condition.add", patientId, input.name);
    return getFrom(await readState(client), patientId);
  }

  async function addMedication(patientId, input, by) {
    const state = await readState(client);
    need(state, patientId);
    const conflicts = guardAllergy(state, patientId, [input.name], input.overrideAllergy && input.overrideReason);
    await createRecord(client, COLLECTIONS.medications, { patient_id: patientId, seq: maxSeq(state.medications) + 1, name: input.name, dose: input.dose, since: input.since ?? clock() });
    await touch(state, patientId);
    await log(by, "medication.add", patientId, conflicts.length ? `${input.name} (đã xác nhận trái cảnh báo dị ứng: ${input.overrideReason})` : input.name);
    return getFrom(await readState(client), patientId);
  }

  async function stopMedication(patientId, medicationId, by) {
    const state = await readState(client);
    need(state, patientId);
    const item = state.medications.find(medication => Number(medication.seq) === Number(medicationId) && medication.patient_id === patientId);
    if (!item || item.stopped_on) throw new DomainError("medication-not-found", 404);
    await patchRow(state, item, { stopped_on: clock() });
    await touch(state, patientId);
    await log(by, "medication.stop", patientId, item.name);
    return getFrom(await readState(client), patientId);
  }

  async function addEncounter(patientId, input, by) {
    const state = await readState(client);
    const patient = need(state, patientId);
    const day = input.date ?? clock();
    if (day < `${patient.birth_year}-01-01`) throw new DomainError("before-birth", 422, { fields: { date: "Ngày khám không được trước năm sinh." } });
    const names = input.prescriptions.map(item => item.name);
    const conflicts = guardAllergy(state, patientId, names, input.overrideAllergy && input.overrideReason);
    await createClinicalRow(client, COLLECTIONS.encounters, compact({
      patient_id: patientId, seq: maxSeq(state.encounters) + 1, date: day, reason: input.reason, diagnosis_name: input.diagnosis?.name,
      vitals: json(input.vitals && Object.keys(input.vitals).length ? input.vitals : undefined), notes: input.notes, advice: input.advice,
      prescriptions: json(input.prescriptions.length ? input.prescriptions.map(({ name, dose, ongoing }) => ({ name, dose, ...(ongoing && { ongoing: true }) })) : undefined), by_user: by.username,
    }));
    let seq = maxSeq(state.medications);
    for (const item of input.prescriptions) {
      if (item.ongoing) await createRecord(client, COLLECTIONS.medications, { patient_id: patientId, seq: ++seq, name: item.name, dose: item.dose, since: day });
    }
    if (input.queueId) {
      const entry = state.queue.find(item => Number(item.seq) === Number(input.queueId) && item.patient_id === patientId && item.day === clock());
      if (entry && (entry.state === "waiting" || entry.state === "called")) await patchRow(state, entry, { state: "done", done_at: stamp() });
    }
    await touch(state, patientId);
    await log(by, "encounter.create", patientId, [input.diagnosis?.name ?? input.reason, input.prescriptions.length ? `${input.prescriptions.length} thuốc` : null, conflicts.length ? `đã xác nhận trái cảnh báo dị ứng: ${input.overrideReason}` : null].filter(Boolean).join("; "));
    return getFrom(await readState(client), patientId);
  }

  /** The next dose of the demo schedule for this person, or a reason there is none. */
  function nextDose(state, patientId, code) {
    const rule = SCHEDULE[code];
    if (!rule) return { error: "unknown-vaccine" };
    const given = vaccinationsOf(state, patientId).filter(item => item.code === code);
    const last = given.reduce((top, item) => (item.doseNumber > top ? item.doseNumber : top), 0);
    if (rule.doses && last >= rule.doses) return { error: "series-complete", rule };
    return { dose: last + 1, rule };
  }

  async function addVaccination(patientId, input, by) {
    const state = await readState(client);
    const patient = need(state, patientId);
    const day = input.date ?? clock();
    if (day < `${patient.birth_year}-01-01`) throw new DomainError("before-birth", 422, { fields: { date: "Ngày tiêm không được trước năm sinh." } });
    const next = nextDose(state, patientId, input.code);
    if (next.error === "unknown-vaccine") throw new DomainError("unknown-vaccine", 422, { fields: { code: "Vắc xin này chưa có trong lịch tiêm của bản demo." } });
    if (next.error === "series-complete") throw new DomainError("series-complete", 409, { vaccine: next.rule.name });
    if (state.vaccinations.some(item => item.patient_id === patientId && item.code === input.code && item.date === day)) throw new DomainError("duplicate-vaccination", 409);
    await createRecord(client, COLLECTIONS.vaccinations, compact({
      patient_id: patientId, seq: maxSeq(state.vaccinations) + 1, vaccine: next.rule.name, code: input.code, date: day, dose_number: next.dose, lot: input.lot, by_user: by.username,
    }));
    const at = stamp();
    await patchRow(state, patient, { vaccinations_updated_at: at, updated_at: at });
    await log(by, "vaccination.record", patientId, `${next.rule.name}, mũi ${next.dose}`);
    return getFrom(await readState(client), patientId);
  }

  let referralWrite = Promise.resolve();
  function addReferral(patientId, input, by) {
    const write = referralWrite.then(() => openReferral(patientId, input, by));
    referralWrite = write.catch(() => {});
    return write;
  }

  async function openReferral(patientId, input, by) {
    const state = await readState(client);
    const patient = need(state, patientId);
    if (!Object.hasOwn(HOSPITALS, input.toFacility)) throw new DomainError("invalid-recipient", 422);
    const encounter = referralEncounter(state, patientId, clock());
    if (!encounter) {
      throw new DomainError("encounter-required", 422, { fields: { _: "Cần ghi lượt khám trước khi chuyển tuyến." } });
    }

    if (!input.provisionalDiagnosis && !encounter.diagnosis) {
      throw new DomainError("diagnosis-required", 422, { fields: { provisionalDiagnosis: "Nhập chẩn đoán sơ bộ để gửi hồ sơ." } });
    }

    const draftKey = keyFor(patientId, by.username, input);
    const draft = state.referrals.find(item => item.status === "draft" && item.draftKey === draftKey);
    const year = clock().slice(0, 4);
    const last = state.referrals.reduce((top, item) => Math.max(top, Number(item.referral_id.slice(-6)) || 0), 0);
    const referralId = draft?.referral_id ?? `CT-${year}-${String(last + 1).padStart(6, "0")}`;
    const oldRow = draft && (await readRecord(client, COLLECTIONS.referrals, draft._coreId)).data;
    let workflowDefinitionId = oldRow?.workflowDefinitionId;
    if (!workflowDefinitionId) {
      try {
        const { items } = await client.workflowDefinitions();
        const definition = items.find(item => item.key === "chuyen-tuyen")
          ?? items.find(item => item.key === "junctura_chuyen_tuyen")
          ?? items.find(item => item.key === "chuyentuyen");
        workflowDefinitionId = definition?.id;
        if (!workflowDefinitionId) throw new Error("missing referral workflow");
      } catch {
        throw new DomainError("referral-workflow-unavailable", 503);
      }
    }
    const row = oldRow ?? {
      ...encodeClinicalRow(COLLECTIONS.referrals, compact({
        referral_id: referralId, patient_id: patientId, issued_at: stamp(), to_facility: input.toFacility, urgency: input.urgency, reason: input.reason,
        diagnosis_name: input.provisionalDiagnosis?.name,
        treatment_given: input.treatmentGiven, by_user: by.username, status: "draft",
      })),
      draftKey, encounterId: encounter.resource.id, workflowDefinitionId,
    };
    const coreId = draft?._coreId ?? (await createRecord(client, COLLECTIONS.referrals, row)).id;
    let execution;
    try {
      execution = await client.startWorkflow(workflowDefinitionId, {
        loai: "chuyen-tuyen", ma_ho_so: referralId, ma_benh_nhan: patientId, donViNhan: input.toFacility,
        ...(patient.subject && { dataSubject: patient.subject }),
      }, keyFor("clinic", "referral-workflow", coreId));
      if (typeof execution?.id !== "string" || !execution.id || !Object.hasOwn(FHIR_WORKFLOW_STATUS, execution.status)) {
        throw new Error("invalid workflow execution");
      }
    } catch {
      throw new DomainError("referral-workflow-unavailable", 503);
    }
    await patchRow(state, { _collection: COLLECTIONS.referrals, _coreId: coreId }, {
      resource: { ...row.resource, status: FHIR_WORKFLOW_STATUS[execution.status] }, workflowId: execution.id,
    });
    await touch(state, patientId);
    await log(by, "referral.create", patientId, `${referralId} → ${HOSPITALS[input.toFacility]}`);
    return { referralId, record: getFrom(await readState(client), patientId) };
  }

  async function enqueue(input, by) {
    const state = await readState(client);
    const patient = need(state, input.patientId);
    const stationId = input.stationId ?? "main";
    if (!state.stations.some(item => item.id === stationId)) throw new DomainError("station-not-found", 404);
    const day = clock();
    if (state.queue.some(item => item.day === day && item.patient_id === input.patientId && (item.state === "waiting" || item.state === "called"))) throw new DomainError("already-in-queue", 409);
    const ticket = state.queue.filter(item => item.day === day && (item.station_id ?? "main") === stationId).reduce((top, item) => Math.max(top, item.ticket), 0) + 1;
    const entry = {
      seq: maxSeq(state.queue) + 1, day, ticket, patient_id: input.patientId, reason: input.reason, priority: input.priority ?? "normal",
      state: "waiting", created_at: stamp(), by_user: by.username, station_id: stationId,
    };
    await createRecord(client, COLLECTIONS.queue, entry);
    await log(by, "queue.add", patient.patient_id, `Số ${String(ticket).padStart(3, "0")}: ${input.reason}`);
    return queueItem(state, entry);
  }

  const QUEUE_MOVES = { call: ["waiting", "called", "called_at"], done: ["called", "done", "done_at"], cancel: ["waiting", "cancelled", "done_at"] };
  async function moveQueue(id, action, by) {
    const state = await readState(client);
    const entry = state.queue.find(item => Number(item.seq) === Number(id) && item.day === clock());
    if (!entry) throw new DomainError("queue-entry-not-found", 404);
    const [from, to, column] = QUEUE_MOVES[action];
    const allowed = action === "cancel" ? ["waiting", "called"] : [from];
    if (!allowed.includes(entry.state)) throw new DomainError("queue-state-conflict", 409, { state: entry.state });
    await patchRow(state, entry, { state: to, [column]: stamp() });
    await log(by, `queue.${action}`, entry.patient_id, `Số ${String(entry.ticket).padStart(3, "0")}`);
    return queueItem(state, entry);
  }

  // ---------- insurance card, referral status ----------
  async function setInsurance(patientId, insuranceNo, by) {
    const state = await readState(client);
    const patient = need(state, patientId);
    await patchRow(state, patient, { insurance_no: insuranceNo ?? undefined, updated_at: stamp() });
    await log(by, "patient.insurance", patientId, insuranceNo ? "Cập nhật mã thẻ BHYT" : "Xóa mã thẻ BHYT");
    return getFrom(await readState(client), patientId);
  }

  async function setReferralStatus(patientId, referralId, status, by) {
    const state = await readState(client);
    need(state, patientId);
    const item = state.referrals.find(referral => referral.referral_id === referralId && referral.patient_id === patientId && referral.status !== "draft");
    if (!item) throw new DomainError("referral-not-found", 404);
    const fhirStatus = { issued: "active", received: "completed", cancelled: "revoked" }[status];
    await patchRow(state, item, { resource: { ...item.resource, status: fhirStatus } });
    await touch(state, patientId);
    await log(by, "referral.status", patientId, `${referralId}: ${status}`);
    return getFrom(await readState(client), patientId);
  }

  // ---------- stations ----------
  const stationsFrom = state => [...state.stations].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).map(item => ({ id: item.id, name: item.name }));
  async function addStation(name, by) {
    const state = await readState(client);
    if (state.stations.some(item => item.name === name)) throw new DomainError("station-exists", 409);
    await createRecord(client, COLLECTIONS.stations, { id: `st-${state.stations.length + 1}`, name, created_at: stamp() });
    await log(by, "station.add", null, name);
    return stationsFrom(await readState(client));
  }
  async function renameStation(id, name, by) {
    const state = await readState(client);
    const item = state.stations.find(station => station.id === id);
    if (!item) throw new DomainError("station-not-found", 404);
    if (state.stations.some(station => station.name === name && station.id !== id)) throw new DomainError("station-exists", 409);
    await patchRow(state, item, { name });
    await log(by, "station.rename", null, name);
    return stationsFrom(await readState(client));
  }

  // ---------- self service (no sign-in): only a ticket number, never a person's data ----------
  const SELF = { username: "self-service", displayName: "Người bệnh tự lấy số" };
  async function selfTicket({ patientName, birthYear, reason, stationId = "main" }) {
    const state = await readState(client);
    const matches = state.patients.filter(patient => patient.name_fold === fold(patientName.trim()) && patient.birth_year === birthYear);
    if (matches.length !== 1) throw new DomainError("record-not-found", 404);
    const patientId = matches[0].patient_id;
    const existing = state.queue.find(item => item.day === clock() && item.patient_id === patientId && (item.state === "waiting" || item.state === "called"));
    const entry = existing ? queueItem(state, existing) : await enqueue({ patientId, reason, stationId }, SELF);
    const ahead = queueTodayFrom(await readState(client), entry.station).filter(item => item.state === "waiting" && item.id !== entry.id && (rank(item) < rank(entry) || (rank(item) === rank(entry) && item.ticket < entry.ticket))).length;
    return { ticket: entry.ticket, state: entry.state, ahead, station: entry.station, already: Boolean(existing) };
  }
  /** What the waiting-room screen shows: ticket numbers only. */
  async function board(stationId = "main") {
    const state = await readState(client);
    const line = queueTodayFrom(state, stationId);
    return {
      today: clock(), station: state.stations.find(item => item.id === stationId)?.name ?? null,
      calling: line.filter(item => item.state === "called").map(item => item.ticket),
      waiting: line.filter(item => item.state === "waiting").slice(0, 12).map(item => ({ ticket: item.ticket, priority: item.priority === "urgent" ? "urgent" : item.group ? "group" : "normal" })),
      waitingCount: line.filter(item => item.state === "waiting").length,
    };
  }

  // ---------- settings ----------
  const DEFAULTS = { aiSummary: false, aiModel: false };
  function settingsFrom(state) {
    const stored = Object.fromEntries(state.settings.map(item => [item.key, JSON.parse(item.value)]));
    return { ...DEFAULTS, ...stored };
  }
  async function updateSettings(patch, by) {
    const state = await readState(client);
    for (const [key, value] of Object.entries(patch)) {
      if (!(key in DEFAULTS)) continue;
      const item = state.settings.find(setting => setting.key === key);
      if (item) await patchRow(state, item, { value: JSON.stringify(value) });
      else await createRecord(client, COLLECTIONS.settings, { key, value: JSON.stringify(value) });
      await log(by, "settings.update", null, `${key} = ${value}`);
    }
    return settingsFrom(await readState(client));
  }

  return {
    facility, staff,
    get today() { return clock(); },
    async list(query = "") { return listFrom(await readState(client), query); },
    async get(patientId, { includeJuncturaPatientId = false } = {}) {
      const state = await readState(client);
      const record = getFrom(state, patientId);
      if (!record || !includeJuncturaPatientId) return record;
      const subject = patientRow(state, patientId).subject;
      return subject ? { ...record, juncturaPatientId: subject } : record;
    },
    async vaccinesDue(options) { return vaccinesDueFrom(await readState(client), options); },
    async referrals() { return referralsFrom(await readState(client)); },
    async overview() { return overviewFrom(await readState(client)); },
    async queueToday(stationId) { return queueTodayFrom(await readState(client), stationId); },
    async audit(options) { return auditFrom(await readState(client), options); },
    async settings() { return settingsFrom(await readState(client)); },
    async stations() { return stationsFrom(await readState(client)); },
    board,
    async summaryOf(patientId) {
      const record = getFrom(await readState(client), patientId);
      return record ? summarize(record, clock()) : null;
    },
    /** The patient a Junctura subject identifies, or null (people created at this station have no subject). */
    patientIdBySubject: async subject => (await readState(client)).patients.find(patient => patient.subject === subject)?.patient_id ?? null,
    /** The patient record a Junctura subject identifies, from one read of the Core state. */
    async patientBySubject(subject, slug, input) {
      const state = await readState(client);
      const patientId = state.patients.find(patient => patient.subject === subject)?.patient_id ?? null;
      if (!patientId) return { patientId };
      return { patientId, patient: getFrom(state, patientId),
        ...(slug === "allergy-list" || slug === "referral-summary" ? { bundle: capabilityBundle(state, patientId, slug, input) } : {}) };
    },
    allergyConflicts: async (patientId, names) => allergyConflictsFrom(await readState(client), patientId, names),
    log,
    createPatient, updatePatient, setInsurance, setReferralStatus, addStation, renameStation, selfTicket, setAllergies, addCondition, addMedication, stopMedication, addEncounter, addVaccination, addReferral,
    enqueue, callQueue: (id, by) => moveQueue(id, "call", by), finishQueue: (id, by) => moveQueue(id, "done", by), cancelQueue: (id, by) => moveQueue(id, "cancel", by),
    updateSettings,
    /** Raw collections for counts-only reports. */
    async reportSource() {
      const state = await readState(client);
      return { patients: state.patients, encounters: state.encounters, vaccinations: state.vaccinations, referrals: state.referrals.filter(item => item.status !== "draft"), queue: state.queue };
    },
    close: () => Promise.resolve(),
  };
}

export const buildClinicData = createClinicData;
