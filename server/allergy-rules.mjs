// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0

import { matchesDrugAllergy } from "@junctura/health-contracts/fhir";

// Snapshot of Junctura Health's schemas/registry/data/drugs.json.
import drugs from "./catalog/registry-drugs.json" with { type: "json" };

/** Folds case and Vietnamese diacritics so "Sulfamid" matches "sulfamid". */
export const fold = text => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();

/**
 * Returns `{ medicine, allergen, severity }` for every prescribed medicine that matches a
 * recorded allergy by name or registry drug group.
 */
export function findAllergyConflicts(items = [], allergies = []) {
  const conflicts = [];
  for (const item of items) {
    const medicine = fold(item?.name);
    if (medicine.length < 3) continue;
    const ingredients = medicine.split(/\s*\+\s*/).map(name => name.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml)\b.*$/u, ""));
    for (const allergy of allergies) {
      const allergen = fold(allergy?.substance);
      if (allergen.length < 3) continue;
      const sameName = medicine.includes(allergen) || allergen.includes(medicine);
      if (sameName || ingredients.some(name => matchesDrugAllergy(name, allergen, drugs))) {
        conflicts.push({ medicine: item.name, allergen: allergy.substance, severity: allergy.severity });
      }
    }
  }
  return conflicts;
}
