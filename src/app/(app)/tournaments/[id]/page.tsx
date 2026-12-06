import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { addEventAction } from "../actions";
import { Flash, FORMAT_LABELS, fmtDate, STATUS_LABELS } from "../ui";

export default async function TournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const user = await requirePermission("tournaments:view");
  const { id } = await params;
  const sp = await searchParams;
  const t = await prisma.tournament.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      events: { include: { category: true, _count: { select: { entries: true } } }, orderBy: { category: { name: "asc" } } },
    },
  });
  if (!t) notFound();
  const manage = can(user.role, "tournaments:manage");
  const used = new Set(t.events.map((e) => e.categoryCode));
  const available = manage
    ? (await prisma.rankingCategory.findMany({ where: { active: true }, orderBy: { name: "asc" } })).filter(
        (c) => !used.has(c.code),
      )
    : [];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/tournaments" className="link text-sm">
          ← Tournaments
        </Link>
        <h1>{t.name}</h1>
        <p className="muted">
          Grade {t.grade} · {fmtDate(t.startDate)} to {fmtDate(t.endDate)}
          {t.venue && ` · ${t.venue}`} · {STATUS_LABELS[t.status]}
          {t.createdBy && ` · created by ${t.createdBy.name}`}
        </p>
      </div>
      <Flash error={sp.error} notice={sp.notice} />

      <section>
        <h2>Events</h2>
        <table className="table">
          <thead>
            <tr>
              <th>Category</th>
              <th>Entries</th>
              <th>Format</th>
              <th>Draw</th>
            </tr>
          </thead>
          <tbody>
            {t.events.map((e) => (
              <tr key={e.id}>
                <td>
                  <Link href={`/tournaments/${t.id}/events/${e.id}`} className="link">
                    {e.category.name}
                  </Link>
                </td>
                <td>{e._count.entries}</td>
                <td>{FORMAT_LABELS[e.format]}</td>
                <td>{e.draw ? (e.drawLocked ? "Made, locked" : "Made") : "Not yet"}</td>
              </tr>
            ))}
            {t.events.length === 0 && (
              <tr>
                <td colSpan={4} className="muted py-6 text-center">
                  No categories yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {manage && available.length > 0 && (
          <form action={addEventAction.bind(null, t.id)} className="filters mt-3">
            <select name="categoryCode" defaultValue="">
              <option value="" disabled>
                Add a category
              </option>
              {available.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            <button className="btn">Add</button>
          </form>
        )}
      </section>
    </div>
  );
}
