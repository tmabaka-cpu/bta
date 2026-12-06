import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { ageOn, FINISH_LABELS, ID_TYPE_LABELS } from "@/lib/botswana";
import { flagPlayerEntries } from "@/lib/rankings/compute";
import { getCategoryRanking } from "@/lib/rankings/queries";
import { setStatusAction } from "../actions";

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("players:view");
  const { id } = await params;
  const p = await prisma.player.findUnique({
    where: { id },
    include: {
      club: true,
      createdBy: { select: { name: true } },
      updatedBy: { select: { name: true } },
      rankingPoints: {
        include: { tournament: true, category: true },
        orderBy: { tournamentEndDate: "desc" },
      },
    },
  });
  if (!p) notFound();

  // Group history by category, flag what counts, and look up current rank.
  const categories = [...new Set(p.rankingPoints.map((e) => e.categoryCode))];
  const standings = await Promise.all(
    categories.map(async (code) => {
      const entries = flagPlayerEntries(p.rankingPoints.filter((e) => e.categoryCode === code));
      const table = await getCategoryRanking(code);
      const row = table.find((r) => r.playerId === p.id);
      return {
        code,
        name: entries[0].category.name,
        entries,
        rank: row?.rank,
        of: table.length,
        total: row?.totalPoints ?? 0,
      };
    }),
  );

  const info: [string, React.ReactNode][] = [
    ["Gender", p.gender === "MALE" ? "Male" : "Female"],
    ["Date of birth", `${fmt(p.dateOfBirth)} (age ${ageOn(p.dateOfBirth)})`],
    ["Place of birth", p.placeOfBirth],
    ["Nationality", p.nationality],
    ["ID document", `${ID_TYPE_LABELS[p.idType]}: ${p.idNumber}`],
    ["Phone", [p.phone, p.altPhone].filter(Boolean).join(", ")],
    ["Email", p.email],
    ["Emergency contact", [p.emergencyContactName, p.emergencyContactPhone].filter(Boolean).join(", ")],
    ["Village / town", p.village],
    ["District", p.district],
    ["Club", p.club?.name],
  ];

  return (
    <div className="max-w-5xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="code text-lg">{p.code}</p>
          <h1>
            {p.firstName} {p.middleName} {p.lastName}
          </h1>
          <span className={`badge badge-${p.status.toLowerCase()}`}>{p.status.toLowerCase()}</span>
        </div>
        <div className="flex gap-2">
          {can(user.role, "players:edit") && (
            <Link href={`/players/${p.id}/edit`} className="btn">
              Edit
            </Link>
          )}
          {can(user.role, "players:changeStatus") && (
            <form action={setStatusAction.bind(null, p.id)} className="flex gap-2">
              <select name="status" defaultValue={p.status}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
              <button className="btn">Set status</button>
            </form>
          )}
        </div>
      </div>

      <section>
        <h2>Current ranking</h2>
        {standings.length === 0 ? (
          <p className="muted">No ranking points yet.</p>
        ) : (
          <div className="flex flex-wrap gap-4">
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
      </section>

      <section>
        <h2>Player details</h2>
        <dl className="details">
          {info.map(([k, val]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{val || "—"}</dd>
            </div>
          ))}
        </dl>
        {p.notes && <p className="mt-3 whitespace-pre-wrap">{p.notes}</p>}
        <p className="muted mt-3 text-sm">
          Registered {fmt(p.createdAt)}
          {p.createdBy && ` by ${p.createdBy.name}`}. Last updated {fmt(p.updatedAt)}
          {p.updatedBy && ` by ${p.updatedBy.name}`}.
        </p>
      </section>

      <section>
        <h2>Tournament history</h2>
        {p.rankingPoints.length === 0 ? (
          <p className="muted">No tournaments recorded yet.</p>
        ) : (
          standings.map((s) => (
            <div key={s.code} className="mb-6">
              <h3>{s.name}</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>Tournament</th>
                    <th>Grade</th>
                    <th>Ended</th>
                    <th>Result</th>
                    <th className="text-right">Points</th>
                    <th>Counts toward ranking</th>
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
                      <td>{e.counted ? "Yes" : e.expired ? "No, older than 52 weeks" : "No, outside best 6"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
