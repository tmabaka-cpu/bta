import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { createTournamentAction } from "../actions";
import { Flash } from "../ui";

export default async function NewTournamentPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requirePermission("tournaments:manage");
  const { error } = await searchParams;
  const categories = await prisma.rankingCategory.findMany({
    where: { active: true },
    orderBy: [{ eventType: "asc" }, { ageGroupKind: "asc" }, { gender: "asc" }, { maxAge: "asc" }, { minAge: "asc" }],
  });
  const groups = [
    ["Singles", categories.filter((c) => c.eventType === "SINGLES")],
    ["Doubles", categories.filter((c) => c.eventType === "DOUBLES")],
  ] as const;

  return (
    <div className="max-w-3xl">
      <h1 className="mb-4">New tournament</h1>
      <Flash error={error} />
      <form action={createTournamentAction} className="space-y-6">
        <fieldset>
          <legend>Tournament</legend>
          <div className="grid3">
            <label className="field">
              <span>
                Name<em className="req"> *</em>
              </span>
              <input name="name" required />
            </label>
            <label className="field">
              <span>
                Grade<em className="req"> *</em>
              </span>
              <select name="grade" required defaultValue="">
                <option value="" disabled>
                  Choose
                </option>
                <option value="A">A (highest points)</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D (no ranking points)</option>
              </select>
            </label>
            <label className="field">
              <span>Venue</span>
              <input name="venue" />
            </label>
            <label className="field">
              <span>
                Start date<em className="req"> *</em>
              </span>
              <input name="startDate" type="date" required />
            </label>
            <label className="field">
              <span>
                End date<em className="req"> *</em>
              </span>
              <input name="endDate" type="date" required />
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>Categories played</legend>
          <p className="muted mb-2 text-sm">You can add more later.</p>
          {groups.map(([label, list]) => (
            <div key={label} className="mb-3">
              <h3 className="text-sm">{label}</h3>
              <div className="grid3">
                {list.map((c) => (
                  <label key={c.code} className="flex items-center gap-2">
                    <input type="checkbox" name="categories" value={c.code} /> {c.name}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
        <div className="flex gap-3">
          <button className="btn-primary">Create tournament</button>
          <Link href="/tournaments" className="btn">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
