import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import type { Draw } from "@/lib/draws";
import {
  addEntryAction,
  generateDrawAction,
  lockDrawAction,
  removeEntryAction,
  saveSeedsAction,
  uploadListAction,
} from "../../../actions";
import { DrawView } from "../../../DrawView";
import { Flash, FORMAT_LABELS, fmtDate } from "../../../ui";

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; eventId: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const user = await requirePermission("tournaments:view");
  const { id, eventId } = await params;
  const sp = await searchParams;
  const event = await prisma.tournamentEvent.findUnique({
    where: { id: eventId },
    include: {
      tournament: true,
      category: true,
      entries: {
        include: { player: { include: { club: true } } },
        orderBy: [{ seed: { sort: "asc", nulls: "last" } }, { player: { lastName: "asc" } }],
      },
      imports: { orderBy: { uploadedAt: "desc" }, take: 10, include: { uploadedBy: { select: { name: true } } } },
    },
  });
  if (!event || event.tournamentId !== id) notFound();
  const manage = can(user.role, "tournaments:manage") && !event.drawLocked;
  const draw = event.draw as unknown as Draw | null;
  const names = new Map(
    event.entries.map((e) => [e.playerId, { label: `${e.player.firstName} ${e.player.lastName}`, seed: e.seed }]),
  );
  const bind = <A extends unknown[], R>(fn: (t: string, e: string, ...a: A) => R) => fn.bind(null, id, eventId);

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/tournaments/${id}`} className="link text-sm">
          ← {event.tournament.name}
        </Link>
        <h1>{event.category.name}</h1>
        <p className="muted">
          Grade {event.tournament.grade} · {fmtDate(event.tournament.startDate)} · {event.entries.length} entries
          {event.category.maxAge && ` · age limit ${event.category.maxAge} (age reached in ${event.tournament.startDate.getUTCFullYear()})`}
        </p>
      </div>
      <Flash error={sp.error} notice={sp.notice} />

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2>Entries</h2>
        </div>
        {manage && (
          <div className="mb-4 grid gap-4 md:grid-cols-2">
            <form action={bind(uploadListAction)} className="card space-y-2">
              <h3>Import a player list</h3>
              <p className="muted text-sm">
                Excel (.xlsx) or CSV. Each row is checked against the player master files before anyone is entered.{" "}
                <a href="/api/tournaments/template" className="link">
                  Download the template
                </a>
                .
              </p>
              <input type="file" name="file" accept=".xlsx,.csv" required />
              <div>
                <button className="btn-primary">Check list</button>
              </div>
            </form>
            <form action={bind(addEntryAction)} className="card space-y-2">
              <h3>Add one player</h3>
              <div className="flex flex-wrap gap-2">
                <input name="code" placeholder="BTA code, e.g. BTA00012" required />
                <input name="seed" placeholder="Seed" className="w-20" inputMode="numeric" />
                <button className="btn">Add</button>
              </div>
            </form>
          </div>
        )}

        <form action={bind(saveSeedsAction)}>
          <table className="table">
            <thead>
              <tr>
                <th>Seed</th>
                <th>Code</th>
                <th>Name</th>
                <th>Club</th>
                <th>Date of birth</th>
                <th>Source</th>
                {manage && <th />}
              </tr>
            </thead>
            <tbody>
              {event.entries.map((e) => (
                <tr key={e.id}>
                  <td>
                    {manage ? (
                      <input name={`seed:${e.id}`} defaultValue={e.seed ?? ""} className="w-16" inputMode="numeric" />
                    ) : (
                      (e.seed ?? "")
                    )}
                  </td>
                  <td>
                    <Link href={`/players/${e.playerId}`} className="link code">
                      {e.player.code}
                    </Link>
                  </td>
                  <td>
                    {e.player.lastName}, {e.player.firstName}
                  </td>
                  <td>{e.player.club?.name ?? "—"}</td>
                  <td>{fmtDate(e.player.dateOfBirth)}</td>
                  <td className="muted">{e.source === "IMPORT" ? "Import" : "Added"}</td>
                  {manage && (
                    <td>
                      <button formAction={removeEntryAction.bind(null, id, eventId, e.id)} className="link text-sm">
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {event.entries.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted py-6 text-center">
                    No entries yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {manage && event.entries.length > 0 && (
            <button className="btn mt-2">Save seeds</button>
          )}
        </form>

        {event.imports.length > 0 && (
          <details className="mt-4">
            <summary className="muted cursor-pointer text-sm">Import history</summary>
            <ul className="mt-2 space-y-1 text-sm">
              {event.imports.map((imp) => (
                <li key={imp.id}>
                  <Link href={`/tournaments/${id}/events/${eventId}/imports/${imp.id}`} className="link">
                    {imp.fileName}
                  </Link>{" "}
                  <span className="muted">
                    · {imp.uploadedAt.toLocaleString("en-GB", { timeZone: "Africa/Gaborone" })} by {imp.uploadedBy.name} ·{" "}
                    {imp.status.toLowerCase()} · {imp.totalRows} rows, {imp.blockedRows} blocked
                    {imp.appliedRows !== null && `, ${imp.appliedRows} entered`}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section>
        <h2>Draw</h2>
        {manage && (
          <form action={bind(generateDrawAction)} className="card mb-4 flex flex-wrap items-end gap-3">
            <label className="field">
              <span>Format</span>
              <select name="format" defaultValue={event.format}>
                {Object.entries(FORMAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Groups (round robin, mixed)</span>
              <input name="groupCount" type="number" min={1} max={16} defaultValue={event.groupCount ?? ""} className="w-24" />
            </label>
            <label className="field">
              <span>Qualifiers per group (mixed)</span>
              <input
                name="qualifiersPerGroup"
                type="number"
                min={1}
                max={8}
                defaultValue={event.qualifiersPerGroup ?? 2}
                className="w-24"
              />
            </label>
            <button className="btn-primary">{draw ? "Make the draw again" : "Make the draw"}</button>
          </form>
        )}
        {draw ? (
          <>
            <p className="muted mb-3 text-sm">
              {FORMAT_LABELS[event.format]} · made {event.drawGeneratedAt?.toLocaleString("en-GB", { timeZone: "Africa/Gaborone" })} · lot
              number {event.drawRandomSeed}
              {event.drawLocked && " · locked"}
            </p>
            <DrawView draw={draw} names={names} />
            {can(user.role, "tournaments:manage") && (
              <form action={lockDrawAction.bind(null, id, eventId, !event.drawLocked)} className="mt-3">
                <button className="btn">{event.drawLocked ? "Unlock draw" : "Lock draw (play has started)"}</button>
              </form>
            )}
          </>
        ) : (
          <p className="muted">No draw yet. Changing entries or seeds clears an unlocked draw.</p>
        )}
      </section>
    </div>
  );
}
