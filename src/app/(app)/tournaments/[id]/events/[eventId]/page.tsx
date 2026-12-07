import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { allowedFormats, knockoutDrawSize, qualifyingMatches, seedsForDrawSize, type Draw } from "@/lib/draws";
import {
  addEntryAction,
  generateDrawAction,
  lockDrawAction,
  removeEntryAction,
  saveSeedsAction,
  seedFromRankingsAction,
  uploadListAction,
} from "../../../actions";
import { DrawView } from "../../../DrawView";
import { entryName } from "@/lib/tournaments/service";
import { competitionAge, effectiveAgeGroupLabel } from "@/lib/age-groups";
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
        include: { player: { include: { club: true } }, partner: { include: { club: true } } },
        orderBy: [{ seed: { sort: "asc", nulls: "last" } }, { player: { lastName: "asc" } }],
      },
      imports: { orderBy: { uploadedAt: "desc" }, take: 10, include: { uploadedBy: { select: { name: true } } } },
    },
  });
  if (!event || event.tournamentId !== id) notFound();
  const manage = can(user.role, "tournaments:manage") && !event.drawLocked;
  const draw = event.draw as unknown as Draw | null;
  const doubles = event.category.eventType === "DOUBLES";
  const names = new Map(event.entries.map((e) => [e.id, { label: entryName(e), seed: e.seed }]));
  const year = event.tournament.startDate.getUTCFullYear();
  const n = event.entries.length;
  const formats = allowedFormats(n);
  const defaultFormat = formats.includes(event.format) ? event.format : (formats[0] ?? event.format);
  const size = knockoutDrawSize(n);
  const ruleText =
    n < 2
      ? "At least 2 entries are needed for a draw."
      : [
          formats.includes("KNOCKOUT") &&
            `Knockout: ${size} draw, ${seedsForDrawSize(size)} seeds` +
              (qualifyingMatches(n) ? `, ${qualifyingMatches(n)} qualifying match${qualifyingMatches(n) === 1 ? "" : "es"} (unseeded players drawn by lot)` : n < size ? `, ${size - n} byes` : ""),
          formats.includes("ROUND_ROBIN") && "Round robin (one group) or mixed (two or more groups): one seed per group",
          !formats.includes("KNOCKOUT") && "Knockout needs at least 9 entries",
        ]
          .filter(Boolean)
          .join(". ") + ".";
  const bind = <A extends unknown[], R>(fn: (t: string, e: string, ...a: A) => R) => fn.bind(null, id, eventId);

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/tournaments/${id}`} className="link text-sm">
          ← {event.tournament.name}
        </Link>
        <h1>{event.category.name}</h1>
        <p className="muted">
          Grade {event.tournament.grade}
          {event.tournament.grade === "D" && " (no ranking points)"} · {fmtDate(event.tournament.startDate)} ·{" "}
          {event.entries.length} {doubles ? "pairs" : "entries"}
          {event.category.maxAge !== null && ` · players aged ${event.category.maxAge} or younger in ${year}`}
          {event.category.minAge !== null && ` · players aged ${event.category.minAge} or older in ${year}`}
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
                Excel (.xlsx) or CSV. Each row is checked against the player master files before anyone is entered.
                {doubles && " One row per player; give partners the same value in the Pair column."}{" "}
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
              <h3>{doubles ? "Add one pair" : "Add one player"}</h3>
              <div className="flex flex-wrap gap-2">
                <input name="code" placeholder="BTA code, e.g. BTA00012" required />
                {doubles && <input name="partnerCode" placeholder="Partner's BTA code" required />}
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
                <th>Date of birth (age group)</th>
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
                    {[e.player, e.partner].flatMap((p) =>
                      p
                        ? [
                            <div key={p.id}>
                              <Link href={`/players/${p.id}`} className="link code">
                                {p.code}
                              </Link>
                            </div>,
                          ]
                        : [],
                    )}
                  </td>
                  <td>
                    {[e.player, e.partner].flatMap((p) => (p ? [<div key={p.id}>{p.lastName}, {p.firstName}</div>] : []))}
                  </td>
                  <td>
                    {[e.player, e.partner].flatMap((p) => (p ? [<div key={p.id}>{p.club?.name ?? "—"}</div>] : []))}
                  </td>
                  <td>
                    {[e.player, e.partner].flatMap((p) =>
                      p
                        ? [
                            <div key={p.id}>
                              {fmtDate(p.dateOfBirth)}{" "}
                              <span className="muted">({effectiveAgeGroupLabel(competitionAge(p.dateOfBirth, year))})</span>
                            </div>,
                          ]
                        : [],
                    )}
                  </td>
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
        <p className="muted mb-2 text-sm">
          {n} {doubles ? "pairs" : "entries"}. {ruleText} Seeds follow the current {event.category.name} ranking; if no
          seeds are set when the draw is made, they are set from the rankings automatically.
        </p>
        {manage && (
          <form action={bind(generateDrawAction)} className="card mb-4 flex flex-wrap items-end gap-3">
            <label className="field">
              <span>Format</span>
              <select name="format" defaultValue={defaultFormat}>
                {formats.map((k) => (
                  <option key={k} value={k}>
                    {FORMAT_LABELS[k]}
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
            <button formAction={bind(seedFromRankingsAction)} className="btn">
              Seed from rankings
            </button>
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
