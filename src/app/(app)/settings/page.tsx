import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { JUNIOR_AGE_LIMITS } from "@/lib/age-groups";
import { BandForm } from "./BandForm";

export default async function SettingsPage() {
  await requirePermission("settings:edit");
  const bands = await prisma.veteransBand.findMany({
    orderBy: { minAge: "asc" },
    include: { categories: { select: { code: true, name: true, active: true }, orderBy: { code: "asc" } } },
  });
  return (
    <div className="max-w-4xl space-y-6">
      <h1>Age groups</h1>

      <fieldset>
        <legend>Veterans bands</legend>
        <p className="muted mb-4 text-sm">
          Add as many bands as you need, e.g. 35+, 45+, 55+, or a closed band like 35 to 44. Each band gets its own
          Singles and Doubles rankings for the genders you tick. A player may enter a band when the age they turn this
          year is within its range. Turning a band off hides its rankings but keeps the history.
        </p>
        <div className="space-y-4">
          {bands.map((b) => (
            <div key={b.id} className="border-b border-[var(--line)] pb-4">
              <BandForm band={b} />
              <p className="muted mt-1 text-xs">
                Rankings: {b.categories.filter((c) => c.active).map((c) => c.code).join(", ") || "none active"}
              </p>
            </div>
          ))}
          <div>
            <h3>New band</h3>
            <BandForm />
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Fixed rules</legend>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Juniors (Boys / Girls): {JUNIOR_AGE_LIMITS.map((l) => `U${l}`).join(", ")}. Over 18: Men&apos;s / Women&apos;s Open.</li>
          <li>Age for eligibility is the age the player turns on their birthday this calendar year.</li>
          <li>Players may enter their own age group and any group above it. Juniors and veterans may also enter Open.</li>
          <li>On 1 January, points in a group the player has outgrown stop counting (they stay in history).</li>
          <li>Rankings are kept separately for Singles and Doubles.</li>
        </ul>
      </fieldset>
    </div>
  );
}
