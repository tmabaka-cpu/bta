import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { addEventAction, approveRequestAction, rejectRequestAction, setOnlineEntriesAction } from "../actions";
import { entriesClosedReason, lastEntryDay } from "@/lib/tournaments/entry-window";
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
  const review = can(user.role, "entries:review");
  const requests = review
    ? await prisma.entryRequest.findMany({
        where: { status: "PENDING", event: { tournamentId: t.id } },
        include: { player: { include: { club: true } }, partner: true, event: { include: { category: true } } },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const closed = entriesClosedReason(t);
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

      <section className="card space-y-2">
        <h2>Online entries</h2>
        <p className="text-sm">
          {closed ?? `Open: players can enter from the player portal until ${fmtDate(lastEntryDay(t))}.`}
          {!closed && (t.autoAcceptEntries ? " Eligible entries are accepted automatically." : " Each request needs approval below.")}
        </p>
        {manage && (
          <form action={setOnlineEntriesAction.bind(null, t.id)} className="filters items-center text-sm">
            <label className="flex items-center gap-1">
              <input type="checkbox" name="onlineEntries" defaultChecked={t.onlineEntries} /> Take online entries
            </label>
            <label className="flex items-center gap-1">
              Last day
              <input type="date" name="entryDeadline" defaultValue={t.entryDeadline?.toISOString().slice(0, 10) ?? ""} />
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" name="autoAcceptEntries" defaultChecked={t.autoAcceptEntries} /> Accept eligible entries
              without approval
            </label>
            <button className="btn">Save</button>
          </form>
        )}
        {manage && <p className="muted text-xs">With no last day set, entries close the day before the tournament starts.</p>}
      </section>

      {review && requests.length > 0 && (
        <section>
          <h2>Entry requests waiting ({requests.length})</h2>
          <table className="table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Player</th>
                <th>Partner</th>
                <th>Note</th>
                <th>Requested</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>{r.event.category.name}</td>
                  <td>
                    <Link href={`/players/${r.playerId}`} className="link">
                      {r.player.firstName} {r.player.lastName}
                    </Link>{" "}
                    <span className="code text-xs">{r.player.code}</span>
                    {r.player.club && <div className="muted text-xs">{r.player.club.name}</div>}
                  </td>
                  <td>
                    {r.partner ? (
                      <>
                        {r.partner.firstName} {r.partner.lastName} <span className="code text-xs">{r.partner.code}</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-sm">{r.playerNote ?? ""}</td>
                  <td className="text-sm">{fmtDate(r.createdAt)}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <form action={approveRequestAction.bind(null, t.id, r.id)}>
                        <button className="btn-primary">Approve</button>
                      </form>
                      <form action={rejectRequestAction.bind(null, t.id, r.id)} className="flex gap-1">
                        <input name="reason" placeholder="Reason for the player" className="w-44" maxLength={500} />
                        <button className="btn">Reject</button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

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
