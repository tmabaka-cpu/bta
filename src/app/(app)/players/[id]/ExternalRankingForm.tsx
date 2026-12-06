"use client";

import { useActionState, useState } from "react";
import type { ExternalRankingSystem } from "@prisma/client";
import { CAT_AGE_GROUPS, EXTERNAL_SYSTEM_LABELS } from "@/lib/external-rankings";
import { saveExternalRankingAction } from "../actions";

export function ExternalRankingForm({ playerId, systems }: { playerId: string; systems: ExternalRankingSystem[] }) {
  const [result, action, pending] = useActionState(saveExternalRankingAction.bind(null, playerId), undefined);
  const [system, setSystem] = useState<ExternalRankingSystem>(systems[0]);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3" key={result === "ok" ? Date.now() : "form"}>
      <label className="field">
        <span>Ranking</span>
        <select name="system" value={system} onChange={(e) => setSystem(e.target.value as ExternalRankingSystem)}>
          {systems.map((s) => (
            <option key={s} value={s}>
              {EXTERNAL_SYSTEM_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      {system === "CAT" && (
        <label className="field">
          <span>Age group</span>
          <select name="ageGroup" defaultValue="" required>
            <option value="" disabled>
              Choose
            </option>
            {CAT_AGE_GROUPS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>Event</span>
        <select name="eventType" defaultValue="SINGLES">
          <option value="SINGLES">Singles</option>
          <option value="DOUBLES">Doubles</option>
        </select>
      </label>
      <label className="field">
        <span>Rank</span>
        <input name="rank" type="number" min={1} required className="w-24" />
      </label>
      <label className="field">
        <span>Points</span>
        <input name="points" type="number" min={0} className="w-24" placeholder="optional" />
      </label>
      <label className="field">
        <span>List date</span>
        <input name="asOf" type="date" required />
      </label>
      <button className="btn-primary" disabled={pending}>
        Save ranking
      </button>
      {result === "ok" && <span className="pb-2 text-green-700">Saved.</span>}
      {result && result !== "ok" && <span className="error pb-2">{result}</span>}
    </form>
  );
}
