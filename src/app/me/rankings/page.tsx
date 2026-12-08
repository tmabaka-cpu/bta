import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePlayer } from "@/lib/session";
import { isEligibleForCategory } from "@/lib/age-groups";
import { getCategoryRanking } from "@/lib/rankings/queries";

// Ranking lists for the categories this player can play. Shows only what a
// published ranking list would: position, name, code, club and points.
export default async function PortalRankingsPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { playerId } = await requirePlayer();
  const { c } = await searchParams;
  const me = await prisma.player.findUniqueOrThrow({ where: { id: playerId } });
  const categories = (await prisma.rankingCategory.findMany({ where: { active: true }, orderBy: { name: "asc" } })).filter(
    (x) => isEligibleForCategory(me, x),
  );
  const current = categories.find((x) => x.code === c) ?? categories[0];
  const table = current ? await getCategoryRanking(current.code) : [];
  const ranked = table.filter((r) => r.rank);
  const players = await prisma.player.findMany({
    where: { id: { in: ranked.map((r) => r.playerId) } },
    select: { id: true, code: true, firstName: true, lastName: true, club: { select: { name: true } } },
  });
  const byId = new Map(players.map((p) => [p.id, p]));

  return (
    <div className="space-y-4">
      <h1>Rankings</h1>
      <p className="muted text-sm">Best 6 results in the last 52 weeks.</p>
      <div className="flex flex-wrap gap-2">
        {categories.map((x) => (
          <Link key={x.code} href={`/me/rankings?c=${x.code}`} className={x.code === current?.code ? "btn-primary" : "btn"}>
            {x.name}
          </Link>
        ))}
      </div>
      {current && (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="text-right">#</th>
                <th>Player</th>
                <th>Club</th>
                <th className="text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => {
                const p = byId.get(r.playerId);
                return (
                  <tr key={r.playerId} className={r.playerId === playerId ? "row-review font-semibold" : undefined}>
                    <td className="text-right">{r.rank}</td>
                    <td>
                      {p?.firstName} {p?.lastName} <span className="code text-xs">{p?.code}</span>
                    </td>
                    <td>{p?.club?.name ?? "—"}</td>
                    <td className="text-right">{r.totalPoints}</td>
                  </tr>
                );
              })}
              {ranked.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted py-6 text-center">
                    Nobody is ranked in this category yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
