// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { buildAllergyIntolerance, buildCondition, buildEncounter, buildServiceRequest, getProfile, validateResource } from "@junctura/health-contracts/fhir";
import { DomainError } from "./errors.mjs";

export const HOSPITALS = Object.freeze({ "benh-vien-a": "Bệnh viện A", "benh-vien-b": "Bệnh viện B" });
export const CLINIC_ORGANIZATION = "Organization/tram-y-te-y";
const HL7 = "http://terminology.hl7.org/CodeSystem/";
const patient = id => ({ reference: `Patient/${id}` });
const coding = (system, code) => ({ system, code });
const shortId = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
const present = fields => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));

const profiles = {
  clinic_allergies: { resource: "allergyintolerance.allergy-list" },
  clinic_conditions: { resource: "condition.referral-summary" },
  clinic_encounters: { resource: "encounter.referral-summary", diagnosis: "condition.referral-summary" },
  clinic_referrals: { resource: "servicerequest.referral-summary", diagnosis: "condition.referral-summary" },
};

export const clinicalCollections = Object.keys(profiles);

// The FHIR profiles use keywords and regular expressions outside the collection schema dialect.
function collectionNode({ type, properties, items, required, enum: choices, pattern }) {
  return {
    type,
    ...(properties && { properties: Object.fromEntries(Object.entries(properties).map(([key, node]) => [key, collectionNode(node)])) }),
    ...(items && { items: collectionNode(items) }),
    ...(required?.length && { required }),
    ...(choices && { enum: choices }),
    ...(pattern === "^[A-Za-z0-9\\-\\.]{1,64}$" && { pattern: "^[A-Za-z0-9.-]{1,64}$" }),
  };
}

export const clinicalProperties = collection => Object.fromEntries(
  Object.entries(profiles[collection]).map(([field, profile]) => [field, collectionNode(getProfile(profile))]),
);

export function validateClinicalWrite(collection, row) {
  if (!Object.hasOwn(profiles, collection)) return;
  for (const [field, profile] of Object.entries(profiles[collection])) {
    if (field !== "resource" && row[field] === undefined) continue;
    if (validateResource(profile, row[field]).length) throw new DomainError("invalid-fhir", 422);
  }
}

function condition(id, patientId, name) {
  return buildCondition({
    id, subject: patient(patientId), clinicalStatus: { coding: [coding(HL7 + "condition-clinical", "active")] },
    code: { text: name },
  });
}

// Clinic keeps form details outside the narrowly shared FHIR profiles.
export function encodeClinicalRow(collection, row, id) {
  const { patient_id: patientId, seq, by_user, ...legacy } = row;
  switch (collection) {
    case "clinic_allergies": {
      const { substance, severity, reaction } = legacy;
      return { seq, resource: buildAllergyIntolerance({
        id, patient: patient(patientId), clinicalStatus: { coding: [coding(HL7 + "allergyintolerance-clinical", "active")] },
        code: { text: substance },
        reaction: [{ manifestation: [{ text: reaction }], severity }],
      }) };
    }
    case "clinic_conditions": {
      const { name, since } = legacy;
      const resource = condition(id, patientId, name);
      return present({ seq, since, resource });
    }
    case "clinic_encounters": {
      const { date, reason, diagnosis_name, vitals, notes, advice, prescriptions } = legacy;
      const resource = buildEncounter({ id, status: "finished", class: coding(HL7 + "v3-ActCode", "AMB"),
        subject: patient(patientId), period: { start: date }, serviceProvider: { reference: CLINIC_ORGANIZATION } });
      const diagnosis = diagnosis_name ? condition(shortId(id, "diagnosis"), patientId, diagnosis_name) : undefined;
      return present({ seq, resource, diagnosis,
        reason, vitals, notes, advice, prescriptions, by_user });
    }
    case "clinic_referrals": {
      const { referral_id, to_facility, urgency, reason, diagnosis_name, issued_at, treatment_given, status = "issued" } = legacy;
      const hospitalId = Object.entries(HOSPITALS).find(([key, label]) => [key, label].includes(to_facility))?.[0]
        ?? (to_facility === "Bệnh viện" ? "benh-vien-a" : undefined);
      const resource = buildServiceRequest({
        id: referral_id, status: { draft: "draft", issued: "active", received: "completed", cancelled: "revoked" }[status],
        intent: "order", priority: urgency === "emergency" ? "stat" : urgency, subject: patient(patientId),
        requester: { reference: CLINIC_ORGANIZATION }, ...(hospitalId && { performer: [{ reference: `Organization/${hospitalId}` }] }),
        reasonCode: [{ text: reason }],
      });
      const diagnosis = diagnosis_name ? condition(shortId(referral_id, "diagnosis"), patientId, diagnosis_name) : undefined;
      return present({ resource, diagnosis, issued_at,
        recipientLabel: hospitalId ? undefined : to_facility, treatment_given, by_user });
    }
  }
}

export function textOnlyClinicalRow(row) {
  const { resource, diagnosis } = row;
  if (!Object.hasOwn(row, "enteredCode") && !resource.code?.coding && !diagnosis?.code?.coding
    && !resource.reasonCode?.some(reason => reason.coding)) return row;

  const { enteredCode, ...details } = row;
  return {
    ...details,
    resource: {
      ...resource,
      ...(resource.code && { code: { text: resource.code.text } }),
      ...(resource.reasonCode && { reasonCode: resource.reasonCode.map(({ text }) => ({ text })) }),
    },
    ...(diagnosis && { diagnosis: { ...diagnosis, code: { text: diagnosis.code.text } } }),
  };
}

export function decodeClinicalRow(collection, row) {
  const { resource, diagnosis, recipientLabel, ...details } = textOnlyClinicalRow(row);
  const patientId = (resource.patient ?? resource.subject).reference.slice("Patient/".length);
  const base = { ...details, patient_id: patientId, resource, ...(diagnosis && { diagnosis }) };
  switch (collection) {
    case "clinic_allergies":
      return { ...base, substance: resource.code.text, severity: resource.reaction[0].severity, reaction: resource.reaction[0].manifestation[0].text };
    case "clinic_conditions":
      return { ...base, name: resource.code.text };
    case "clinic_encounters":
      return { ...base, date: resource.period.start, diagnosis_name: diagnosis?.code.text };
    case "clinic_referrals": {
      const hospitalId = resource.performer?.[0].reference.slice("Organization/".length);
      return { ...base, referral_id: resource.id, to_facility: HOSPITALS[hospitalId] ?? recipientLabel,
        urgency: resource.priority === "stat" ? "emergency" : resource.priority, reason: resource.reasonCode[0].text,
        diagnosis_name: diagnosis?.code.text,
        status: { draft: "draft", active: "issued", completed: "received", revoked: "cancelled", "entered-in-error": "cancelled" }[resource.status] };
    }
  }
}
