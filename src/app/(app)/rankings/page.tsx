import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { getCategoryRanking } from "@/lib/rankings/queries";

const KIND_ORDER = { JUNIOR: 0, OPEN: 1, VETERANS: 2 } as const;

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; e?: string; d?: string }>;
}) {
  await requirePermission("rankings:view");
  const { c, e, d } = await searchParams;
  const all = await prisma.rankingCategory.findMany({ where: { active: true } });
  all.sort(
    (a, b) =>
      KIND_ORDER[a.ageGroupKind] - KIND_ORDER[b.ageGroupKind] ||
      (a.maxAge ?? 0) - (b.maxAge ?? 0) ||
      (a.gender ?? "").localeCompare(b.gender ?? ""),
  );
  const selected = all.find((x) => x.code === c);
  const eventType = selected?.eventType ?? (e === "DOUBLES" ? "DOUBLES" : "SINGLES");
  const wheelchair = selected ? selected.wheelchairDivision !== null : d === "wheelchair";
  const categories = all.filter(
    (x) => x.eventType === eventType && (x.wheelchairDivision !== null) === wheelchair,
  );
  // Default to the first category in this event that has any points.
  const withPoints = new Set(
    (
      await prisma.rankingPointEntry.findMany({
        where: {
          points: { gt: 0 },
          category: { eventType, wheelchairDivision: wheelchair ? { not: null } : null },
        },
        distinct: ["categoryCode"],
        select: { categoryCode: true },
      })
    ).map((x) => x.categoryCode),
  );
  const current = selected ?? categories.find((x) => withPoints.has(x.code)) ?? categories[0];
  const table = current ? await getCategoryRanking(current.code) : [];
  const players = await prisma.player.findMany({
    where: { id: { in: table.map((r) => r.playerId) } },
    include: { club: true },
  });
  const byId = new Map(players.map((p) => [p.id, p]));

  return (
    <div>
      <h1>Rankings</h1>
      <p className="muted mb-4">Best 6 results in the last 52 weeks. Junior points stop counting once a player outgrows the age group on 1 January.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {([false, true] as const).map((wc) => (
          <Link
            key={String(wc)}
            href={`/rankings?e=${eventType}${wc ? "&d=wheelchair" : ""}`}
            className={wc === wheelchair ? "btn-primary" : "btn"}
          >
            {wc ? "Wheelchair" : "Standing"}
          </Link>
        ))}
        <span className="mx-2 border-l border-[var(--line)]" />
        {(["SINGLES", "DOUBLES"] as const).map((ev) => (
          <Link
            key={ev}
            href={`/rankings?e=${ev}${wheelchair ? "&d=wheelchair" : ""}`}
            className={ev === eventType ? "btn-primary" : "btn"}
          >
            {ev === "SINGLES" ? "Singles" : "Doubles"}
          </Link>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {categories.map((cat) => (
          <Link
            key={cat.code}
            href={`/rankings?c=${cat.code}`}
            className={cat.code === current?.code ? "btn-primary text-sm" : "btn text-sm"}
          >
            {cat.name}
          </Link>
        ))}
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Rank</th>
            <th>Player</th>
            <th>Club</th>
            <th className="text-right">Points</th>
            <th className="text-right">Tournaments counted</th>
          </tr>
        </thead>
        <tbody>
          {table.map((r) => {
            const p = byId.get(r.playerId);
            return (
              <tr key={r.playerId}>
                <td>{r.rank}</td>
                <td>
                  <Link href={`/players/${r.playerId}`} className="link">
                    <span className="code">{p?.code}</span> {p?.firstName} {p?.lastName}
                  </Link>
                </td>
                <td>{p?.club?.name ?? "—"}</td>
                <td className="text-right">{r.totalPoints}</td>
                <td className="text-right">{r.countedTournaments}</td>
              </tr>
            );
          })}
          {table.length === 0 && (
            <tr>
              <td colSpan={5} className="muted py-6 text-center">
                No ranking points in this category yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
