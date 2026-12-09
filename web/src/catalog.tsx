// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { TextField } from "@junctura/health-ui";
import { useEffect, useId, useState } from "react";
import { searchCatalog } from "./api";
import { useSession } from "./session";
import type { CatalogItem } from "./types";

/** Suggestions from the station's sample diagnosis or medicine list while typing; typing anything else is still allowed. */
export function useCatalog(kind: "diagnoses" | "medicines", query: string): CatalogItem[] {
  const { settings } = useSession();
  const [items, setItems] = useState<CatalogItem[]>([]);
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) { setItems([]); return; }
    let cancelled = false;
    const timer = setTimeout(() => {
      searchCatalog(settings, kind, text).then(found => { if (!cancelled) setItems(found); }, () => { if (!cancelled) setItems([]); });
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [kind, query, settings]);
  return items;
}

export function DiagnosisInputs({ name, onChange, error, nameLabel = "Chẩn đoán" }: { name: string; onChange: (name: string) => void; error?: string; nameLabel?: string }) {
  const listId = useId();
  const items = useCatalog("diagnoses", name);
  return (
    <>
      <TextField label={nameLabel} hint="Gõ tên chẩn đoán" value={name} list={listId} autoComplete="off" error={error}
        onChange={event => onChange(event.target.value)} />
      <datalist id={listId}>{items.map(item => <option key={item.name} value={item.name} />)}</datalist>
    </>
  );
}

/** Medicine name with suggestions; choosing one proposes its usual dose when the dose is still empty. */
export function MedicineInput({ label = "Tên thuốc", value, dose, onChange, error }: { label?: string; value: string; dose: string; onChange: (value: { name: string; dose: string }) => void; error?: string }) {
  const listId = useId();
  const items = useCatalog("medicines", value);
  return (
    <>
      <TextField label={label} value={value} list={listId} autoComplete="off" error={error}
        onChange={event => { const picked = items.find(item => item.name === event.target.value); onChange({ name: event.target.value, dose: dose || picked?.dose || "" }); }} />
      <datalist id={listId}>{items.map(item => <option key={item.name} value={item.name}>{item.group}</option>)}</datalist>
    </>
  );
}
