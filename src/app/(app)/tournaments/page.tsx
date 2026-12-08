import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { fmtDate, STATUS_LABELS } from "./ui";

export default async function TournamentsPage() {
  const user = await requirePermission("tournaments:view");
  const tournaments = await prisma.tournament.findMany({
    orderBy: { startDate: "desc" },
    include: { events: { include: { _count: { select: { entries: true } } } } },
    take: 200,
  });

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1>Tournaments</h1>
        {can(user.role, "tournaments:manage") && (
          <Link href="/tournaments/new" className="btn-primary">
            New tournament
          </Link>
        )}
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Grade</th>
            <th>Dates</th>
            <th>Venue</th>
            <th>Events</th>
            <th>Entries</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {tournaments.map((t) => (
            <tr key={t.id}>
              <td>
                <Link href={`/tournaments/${t.id}`} className="link">
                  {t.name}
                </Link>
              </td>
              <td>{t.grade}</td>
              <td>
                {fmtDate(t.startDate)} to {fmtDate(t.endDate)}
              </td>
              <td>{t.venue ?? "—"}</td>
              <td>{t.events.length}</td>
              <td>{t.events.reduce((n, e) => n + e._count.entries, 0)}</td>
              <td>{STATUS_LABELS[t.status]}</td>
            </tr>
          ))}
          {tournaments.length === 0 && (
            <tr>
              <td colSpan={7} className="muted py-6 text-center">
                No tournaments yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
