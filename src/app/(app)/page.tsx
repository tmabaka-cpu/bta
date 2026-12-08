import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { can } from "@/lib/roles";

export default async function Dashboard() {
  const user = await requireStaff();
  const [players, active, clubs, tournaments] = await Promise.all([
    prisma.player.count(),
    prisma.player.count({ where: { status: "ACTIVE" } }),
    prisma.club.count(),
    prisma.tournament.count(),
  ]);
  const recent = await prisma.player.findMany({ orderBy: { createdAt: "desc" }, take: 5 });

  return (
    <div className="space-y-8">
      <h1>Welcome, {user.name}</h1>
      <div className="flex flex-wrap gap-4">
        {[
          ["Registered players", players],
          ["Active players", active],
          ["Clubs", clubs],
          ["Tournaments", tournaments],
        ].map(([label, n]) => (
          <div key={label} className="stat">
            <div className="muted">{label}</div>
            <div className="text-2xl font-semibold">{n}</div>
          </div>
        ))}
      </div>
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2>Recently registered</h2>
          {can(user.role, "players:create") && (
            <Link href="/players/new" className="btn-primary">
              Register player
            </Link>
          )}
        </div>
        <ul className="space-y-1">
          {recent.map((p) => (
            <li key={p.id}>
              <Link href={`/players/${p.id}`} className="link">
                <span className="code">{p.code}</span> {p.firstName} {p.lastName}
              </Link>
            </li>
          ))}
          {recent.length === 0 && <li className="muted">No players yet.</li>}
        </ul>
      </section>
    </div>
  );
}
