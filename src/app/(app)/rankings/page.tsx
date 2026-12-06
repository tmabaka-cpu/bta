import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { getCategoryRanking } from "@/lib/rankings/queries";

export default async function RankingsPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requirePermission("rankings:view");
  const categories = await prisma.rankingCategory.findMany({ where: { active: true }, orderBy: { code: "asc" } });
  const { c } = await searchParams;
  const current = categories.find((x) => x.code === c) ?? categories[0];
  const table = current ? await getCategoryRanking(current.code) : [];
  const players = await prisma.player.findMany({
    where: { id: { in: table.map((r) => r.playerId) } },
    include: { club: true },
  });
  const byId = new Map(players.map((p) => [p.id, p]));

  return (
    <div>
      <h1>Rankings</h1>
      <p className="muted mb-4">Best 6 results in the last 52 weeks. Draft rules, pending BTA sign-off.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {categories.map((cat) => (
          <Link
            key={cat.code}
            href={`/rankings?c=${cat.code}`}
            className={cat.code === current?.code ? "btn-primary" : "btn"}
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
