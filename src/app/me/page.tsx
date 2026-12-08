import { prisma } from "@/lib/db";
import { requirePlayer } from "@/lib/session";
import { ageOn, FINISH_LABELS, ID_TYPE_LABELS } from "@/lib/botswana";
import { competitionAge, effectiveAgeGroupLabel, isEligibleForCategory } from "@/lib/age-groups";
import { countsReason, playerStandings } from "@/lib/players/standings";
import { EXTERNAL_SYSTEM_LABELS } from "@/lib/external-rankings";

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Show only the last 3 characters of an ID number on screen. */
const maskId = (s: string) => (s.length <= 3 ? s : `${"•".repeat(Math.min(s.length - 3, 6))}${s.slice(-3)}`);

export default async function MyFilePage() {
  const { playerId } = await requirePlayer();
  const p = await prisma.player.findUniqueOrThrow({
    where: { id: playerId },
    include: { club: true, externalRankings: { orderBy: [{ system: "asc" }, { ageGroup: "asc" }] } },
  });
  const year = new Date().getUTCFullYear();
  const compAge = competitionAge(p.dateOfBirth, year);
  const eligible = (await prisma.rankingCategory.findMany({ where: { active: true, eventType: "SINGLES" } }))
    .filter((c) => isEligibleForCategory(p, c, year))
    .sort((a, b) => (a.minAge ?? 0) - (b.minAge ?? 0) || (a.maxAge ?? 999) - (b.maxAge ?? 999))
    .map((c) => c.name.replace(/ Singles$/, ""));
  const standings = await playerStandings(p.id, year);

  const info: [string, React.ReactNode][] = [
    ["Player code", <span key="c" className="code">{p.code}</span>],
    ["Date of birth", `${fmt(p.dateOfBirth)} (age ${ageOn(p.dateOfBirth)})`],
    [`Age group ${year}`, `${effectiveAgeGroupLabel(compAge)} (turns ${compAge} this year)`],
    [`Can enter in ${year}`, eligible.join(", ")],
    ["Club", p.club?.name],
    ["Village / town", [p.village, p.district].filter(Boolean).join(", ")],
    ["ID document", `${ID_TYPE_LABELS[p.idType]}: ${maskId(p.idNumber)}`],
    ["Phone", [p.phone, p.altPhone].filter(Boolean).join(", ")],
    ["Email", p.email],
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1>
          {p.firstName} {p.middleName} {p.lastName}
        </h1>
        {p.status !== "ACTIVE" && (
          <p className="alert mt-2">
            Your player file is {p.status.toLowerCase()}. You can&apos;t enter tournaments until BTA makes it active.
          </p>
        )}
      </div>

      <section>
        <h2>My ranking</h2>
        {standings.length === 0 ? (
          <p className="muted">No ranking points yet.</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {standings.map((s) => (
              <div key={s.code} className="stat">
                <div className="muted">{s.name}</div>
                <div className="text-2xl font-semibold">{s.rank ? `#${s.rank}` : "Unranked"}</div>
                <div className="muted">
                  {s.total} pts{s.rank ? ` · of ${s.of}` : ""}
                </div>
              </div>
            ))}
          </div>
        )}
        {p.externalRankings.length > 0 && (
          <p className="muted mt-3 text-sm">
            Other rankings:{" "}
            {p.externalRankings
              .map((r) => `${EXTERNAL_SYSTEM_LABELS[r.system]}${r.ageGroup ? ` ${r.ageGroup}` : ""} ${r.eventType === "SINGLES" ? "singles" : "doubles"} #${r.rank} (${fmt(r.asOf)})`)
              .join(" · ")}
          </p>
        )}
      </section>

      <section>
        <h2>Tournament history</h2>
        {standings.length === 0 ? (
          <p className="muted">No tournaments recorded yet.</p>
        ) : (
          standings.map((s) => (
            <div key={s.code} className="mb-6 overflow-x-auto">
              <h3>{s.name}</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>Tournament</th>
                    <th>Grade</th>
                    <th>Ended</th>
                    <th>Result</th>
                    <th className="text-right">Points</th>
                    <th>Counts</th>
                  </tr>
                </thead>
                <tbody>
                  {s.entries.map((e) => (
                    <tr key={e.id}>
                      <td>{e.tournament.name}</td>
                      <td>{e.tournament.grade}</td>
                      <td>{fmt(e.tournamentEndDate)}</td>
                      <td>{FINISH_LABELS[e.finish]}</td>
                      <td className="text-right">{e.points}</td>
                      <td>{countsReason(e)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}
      </section>

      <section>
        <h2>My details</h2>
        <dl className="details">
          {info.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v || "—"}</dd>
            </div>
          ))}
        </dl>
        <p className="muted mt-2 text-sm">Something wrong? Contact BTA to correct your player file.</p>
      </section>
    </div>
  );
}
