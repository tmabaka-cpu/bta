"use client";

import { useActionState } from "react";
import { saveBandAction } from "./actions";

type Band = {
  id: string;
  name: string;
  minAge: number;
  maxAge: number | null;
  includeMen: boolean;
  includeWomen: boolean;
  active: boolean;
};

export function BandForm({ band }: { band?: Band }) {
  const [result, action, pending] = useActionState(saveBandAction.bind(null, band?.id ?? null), undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3" key={band ? band.id : result === "ok" ? Date.now() : "new"}>
      <label className="field">
        <span>Band name</span>
        <input name="name" defaultValue={band?.name} placeholder="e.g. 35+" required className="w-28" />
      </label>
      <label className="field">
        <span>Min age</span>
        <input name="minAge" type="number" min={19} max={99} defaultValue={band?.minAge} required className="w-20" />
      </label>
      <label className="field">
        <span>Max age</span>
        <input name="maxAge" type="number" min={19} max={120} defaultValue={band?.maxAge ?? ""} placeholder="none" className="w-20" />
      </label>
      <label className="flex items-center gap-1 pb-2">
        <input type="checkbox" name="includeMen" defaultChecked={band?.includeMen ?? true} /> Men
      </label>
      <label className="flex items-center gap-1 pb-2">
        <input type="checkbox" name="includeWomen" defaultChecked={band?.includeWomen ?? true} /> Women
      </label>
      {band && (
        <label className="flex items-center gap-1 pb-2">
          <input type="checkbox" name="active" defaultChecked={band.active} /> Active
        </label>
      )}
      <button className={band ? "btn" : "btn-primary"} disabled={pending}>
        {band ? "Save" : "Add band"}
      </button>
      {result === "ok" && <span className="pb-2 text-green-700">Saved.</span>}
      {result && result !== "ok" && <span className="error pb-2">{result}</span>}
    </form>
  );
}
