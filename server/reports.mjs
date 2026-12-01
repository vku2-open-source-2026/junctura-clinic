// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0

/** Counts only: nothing here names a person. */
const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const REPORT_KINDS = Object.freeze({ daily: "ngay", diagnoses: "chan-doan", wards: "phuong-xa", ages: "nhom-tuoi", vaccines: "vac-xin" });

const dayNumber = value => Date.parse(`${value}T00:00:00.000Z`);
export const validDate = value => typeof value === "string" && ISO.test(value) && !Number.isNaN(dayNumber(value)) && new Date(dayNumber(value)).toISOString().startsWith(value);

/** `from` and `to` are inclusive calendar days (YYYY-MM-DD), at most one year apart. */
export async function buildReport(data, { from, to, today }) {
  if (!validDate(from) || !validDate(to) || from > to) throw new RangeError("invalid-range");
  if ((dayNumber(to) - dayNumber(from)) / DAY > 366) throw new RangeError("range-too-long");
  const source = await data.reportSource();
  const year = Number(today.slice(0, 4));
  const inRange = day => day >= from && day <= to;

  const byDay = new Map();
  for (let at = dayNumber(from); at <= dayNumber(to); at += DAY) byDay.set(new Date(at).toISOString().slice(0, 10), { date: new Date(at).toISOString().slice(0, 10), encounters: 0, vaccinations: 0, referrals: 0, queue: 0 });
  for (const item of source.encounters) if (inRange(item.date) && byDay.has(item.date)) byDay.get(item.date).encounters++;
  for (const item of source.vaccinations) if (inRange(item.date) && byDay.has(item.date)) byDay.get(item.date).vaccinations++;
  for (const item of source.referrals) { const day = item.issued_at.slice(0, 10); if (inRange(day) && byDay.has(day)) byDay.get(day).referrals++; }
  for (const item of source.queue) if (item.state === "done" && inRange(item.day) && byDay.has(item.day)) byDay.get(item.day).queue++;

  const diagnoses = [...source.encounters.filter(item => inRange(item.date) && item.diagnosis_name).reduce((groups, item) => {
    const code = item.diagnosis_code || "—";
    const key = `${code}\u0000${item.diagnosis_name}`;
    const found = groups.get(key) ?? { code, name: item.diagnosis_name, count: 0 };
    found.count++;
    return groups.set(key, found);
  }, new Map()).values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 20);

  const patients = new Map(source.patients.map(item => [item.patient_id, item]));
  const wards = [...source.encounters.filter(item => inRange(item.date) && patients.has(item.patient_id)).reduce((groups, item) => {
    const ward = patients.get(item.patient_id).ward;
    const found = groups.get(ward) ?? { ward, encounters: 0, patientIds: new Set() };
    found.encounters++;
    found.patientIds.add(item.patient_id);
    return groups.set(ward, found);
  }, new Map()).values()].map(({ ward, encounters, patientIds }) => ({ ward, encounters, patients: patientIds.size }))
    .sort((a, b) => b.encounters - a.encounters || a.ward.localeCompare(b.ward));

  const bands = new Map([["Dưới 6 tuổi", 0], ["6–17 tuổi", 0], ["18–59 tuổi", 0], ["60 tuổi trở lên", 0]]);
  const births = new Map();
  for (const item of source.encounters) {
    if (!inRange(item.date) || !patients.has(item.patient_id)) continue;
    const birth = patients.get(item.patient_id).birth_year;
    births.set(birth, (births.get(birth) ?? 0) + 1);
  }
  for (const [birth, n] of births) {
    const age = year - birth;
    const band = age < 6 ? "Dưới 6 tuổi" : age < 18 ? "6–17 tuổi" : age < 60 ? "18–59 tuổi" : "60 tuổi trở lên";
    bands.set(band, bands.get(band) + n);
  }

  const vaccines = [...source.vaccinations.filter(item => inRange(item.date)).reduce((groups, item) => {
    const found = groups.get(item.vaccine) ?? { vaccine: item.vaccine, doses: 0, patientIds: new Set() };
    found.doses++;
    found.patientIds.add(item.patient_id);
    return groups.set(item.vaccine, found);
  }, new Map()).values()].map(({ vaccine, doses, patientIds }) => ({ vaccine, doses, patients: patientIds.size }))
    .sort((a, b) => b.doses - a.doses || a.vaccine.localeCompare(b.vaccine));

  const days = [...byDay.values()];
  const totals = {
    encounters: days.reduce((sum, item) => sum + item.encounters, 0), vaccinations: days.reduce((sum, item) => sum + item.vaccinations, 0),
    referrals: days.reduce((sum, item) => sum + item.referrals, 0), queue: days.reduce((sum, item) => sum + item.queue, 0),
    patients: new Set(source.encounters.filter(item => inRange(item.date)).map(item => item.patient_id)).size,
  };
  return { from, to, totals, daily: days, diagnoses, wards, ages: [...bands].map(([band, count]) => ({ band, count })), vaccines };
}

/** A spreadsheet that opens a cell starting with = + - @ as a formula can be abused, so those cells are prefixed with an apostrophe. */
const cell = value => {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
const TABLES = {
  daily: [["Ngày", "date"], ["Lượt khám", "encounters"], ["Mũi tiêm", "vaccinations"], ["Phiếu chuyển tuyến", "referrals"], ["Số đã khám", "queue"]],
  diagnoses: [["Mã bệnh", "code"], ["Chẩn đoán", "name"], ["Số lượt", "count"]],
  wards: [["Xã/phường", "ward"], ["Lượt khám", "encounters"], ["Số người bệnh", "patients"]],
  ages: [["Nhóm tuổi", "band"], ["Lượt khám", "count"]],
  vaccines: [["Vắc xin", "vaccine"], ["Số mũi", "doses"], ["Số người", "patients"]],
};

/** UTF-8 with a byte-order mark so Excel reads Vietnamese correctly. */
export function reportCsv(report, kind) {
  const columns = TABLES[kind];
  if (!columns) throw new RangeError("unknown-report-kind");
  const lines = [columns.map(([label]) => cell(label)).join(","), ...report[kind].map(row => columns.map(([, key]) => cell(row[key])).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}
