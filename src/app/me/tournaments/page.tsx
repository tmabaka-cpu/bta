import type { EntryRequestStatus } from "@prisma/client";
import { requirePlayer } from "@/lib/session";
import { openTournamentsFor, requestsFor } from "@/lib/tournaments/entry-requests";
import { Flash, fmtDate } from "@/app/(app)/tournaments/ui";
import { requestEntryAction, withdrawRequestAction } from "../actions";

const STATUS: Record<EntryRequestStatus, string> = {
  PENDING: "Waiting for approval",
  APPROVED: "Accepted",
  REJECTED: "Not accepted",
  WITHDRAWN: "Withdrawn",
};

export default async function MyTournamentsPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  const { playerId } = await requirePlayer();
  const sp = await searchParams;
  const [open, mine] = await Promise.all([openTournamentsFor(playerId), requestsFor(playerId)]);

  return (
    <div className="space-y-8">
      <h1>Tournaments</h1>
      <Flash error={sp.error} notice={sp.notice} />

      <section>
        <h2>Open for entries</h2>
        {open.length === 0 && <p className="muted">No tournaments are taking online entries for your age group right now.</p>}
        <div className="space-y-4">
          {open.map((t) => (
            <div key={t.id} className="card space-y-3">
              <div>
                <h3 className="mb-0">{t.name}</h3>
                <p className="muted text-sm">
                  Grade {t.grade === "D" ? "D (non-ranking)" : t.grade} · {fmtDate(t.startDate)} to {fmtDate(t.endDate)}
                  {t.venue && ` · ${t.venue}`} · Enter by {fmtDate(t.lastEntryDay)}
                  {!t.autoAcceptEntries && " · Entries are approved by the Tournament Manager"}
                </p>
              </div>
              <ul className="space-y-2">
                {t.events.map((e) => {
                  const r = e.request;
                  const doubles = e.category.eventType === "DOUBLES";
                  return (
                    <li key={e.id} className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-2">
                      <span className="min-w-48 font-medium">{e.category.name}</span>
                      {e.entered ? (
                        <span className="badge badge-active">Entered</span>
                      ) : r?.status === "PENDING" ? (
                        <>
                          <span className="badge badge-inactive">Waiting for approval</span>
                          {r.partner && (
                            <span className="muted text-sm">
                              with {r.playerId === playerId ? `${r.partner.firstName} ${r.partner.lastName}` : `${r.player.firstName} ${r.player.lastName}`}
                            </span>
                          )}
                          <form action={withdrawRequestAction.bind(null, r.id)}>
                            <button className="link text-sm">Withdraw</button>
                          </form>
                        </>
                      ) : (
                        <form action={requestEntryAction.bind(null, e.id)} className="flex flex-wrap items-center gap-2">
                          {doubles && (
                            <input name="partnerCode" required placeholder="Partner's code, e.g. BTA00042" className="w-56" />
                          )}
                          <input name="note" placeholder="Note (optional)" className="w-48" maxLength={500} />
                          <button className="btn-primary">{t.autoAcceptEntries ? "Enter" : "Request entry"}</button>
                          {r?.status === "REJECTED" && (
                            <span className="flag-error text-sm">Last request not accepted{r.staffNote ? `: ${r.staffNote}` : ""}</span>
                          )}
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>My requests</h2>
        {mine.length === 0 ? (
          <p className="muted">You haven&apos;t requested any entries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Tournament</th>
                  <th>Event</th>
                  <th>Partner</th>
                  <th>Requested</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {mine.map((r) => {
                  const other = r.playerId === playerId ? r.partner : r.player;
                  return (
                    <tr key={r.id}>
                      <td>{r.event.tournament.name}</td>
                      <td>{r.event.category.name}</td>
                      <td>{other ? `${other.firstName} ${other.lastName}` : "—"}</td>
                      <td>{fmtDate(r.createdAt)}</td>
                      <td>
                        {STATUS[r.status]}
                        {r.status === "REJECTED" && r.staffNote && <span className="muted">: {r.staffNote}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
