import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import type { ImportReport, RowResult } from "@/lib/import";
import { applyImportAction, discardImportAction } from "../../../../../actions";

const STATUS_TEXT: Record<RowResult["status"], string> = {
  OK: "Ready",
  REVIEW: "Check",
  BLOCKED: "Blocked",
};

function importedName(r: RowResult) {
  return r.row.fullName ?? ([r.row.firstName, r.row.lastName].filter(Boolean).join(" ") || "—");
}

export default async function ImportReviewPage({
  params,
}: {
  params: Promise<{ id: string; eventId: string; importId: string }>;
}) {
  const user = await requirePermission("tournaments:view");
  const { id, eventId, importId } = await params;
  const imp = await prisma.playerImport.findUnique({
    where: { id: importId },
    include: { event: { include: { category: true, tournament: true } }, uploadedBy: { select: { name: true } } },
  });
  if (!imp || imp.eventId !== eventId || imp.event.tournamentId !== id) notFound();
  const report = imp.report as unknown as ImportReport;
  const pending = imp.status === "PENDING" && can(user.role, "tournaments:manage") && !imp.event.drawLocked;
  const back = `/tournaments/${id}/events/${eventId}`;

  return (
    <div className="space-y-6">
      <div>
        <Link href={back} className="link text-sm">
          ← {imp.event.tournament.name}, {imp.event.category.name}
        </Link>
        <h1>Check player list</h1>
        <p className="muted">
          {imp.fileName} · uploaded by {imp.uploadedBy.name} · {imp.status.toLowerCase()}
        </p>
      </div>

      <div className="flex flex-wrap gap-4">
        {[
          ["Rows", report.summary.total],
          ["Ready", report.summary.ok],
          ["To check", report.summary.review],
          ["Blocked", report.summary.blocked],
        ].map(([label, n]) => (
          <div key={label} className="stat">
            <div className="muted">{label}</div>
            <div className="text-2xl font-semibold">{n}</div>
          </div>
        ))}
      </div>

      <p className="text-sm">
        <b>Ready</b> rows match the master file exactly and will be entered. <b>Check</b> rows matched a player but
        something differs; tick the ones to enter (in doubles, tick both partners). <b>Blocked</b> rows can&apos;t be entered until the file or the
        master file is fixed. Fix master file details from the player&apos;s page, then upload the list again.
      </p>

      <form action={applyImportAction.bind(null, id, eventId, importId)}>
        <table className="table">
          <thead>
            <tr>
              <th>Row</th>
              <th>Status</th>
              <th>In the file</th>
              <th>Master file</th>
              <th>Issues</th>
            </tr>
          </thead>
          <tbody>
            {report.results.map((r) => (
              <tr
                key={r.row.rowNumber}
                className={r.status === "BLOCKED" ? "row-blocked" : r.status === "REVIEW" ? "row-review" : ""}
              >
                <td>{r.row.rowNumber}</td>
                <td>
                  {r.status === "REVIEW" && pending ? (
                    <label className="flex items-center gap-1">
                      <input type="checkbox" name="accept" value={r.row.rowNumber} /> Enter
                    </label>
                  ) : (
                    STATUS_TEXT[r.status]
                  )}
                </td>
                <td>
                  {r.row.code && <span className="code">{r.row.code} </span>}
                  {importedName(r)}
                  {r.row.seed && <span className="muted"> · seed {r.row.seed}</span>}
                  {r.row.pair && <span className="muted"> · pair {r.row.pair}</span>}
                </td>
                <td>
                  {r.player ? (
                    <Link href={`/players/${r.player.id}`} className="link" target="_blank">
                      <span className="code">{r.player.code}</span> {r.player.firstName} {r.player.lastName}
                    </Link>
                  ) : r.suggestions.length ? (
                    <span className="text-sm">
                      Did you mean:{" "}
                      {r.suggestions.map((s, i) => (
                        <span key={s.player.id}>
                          {i > 0 && ", "}
                          <Link href={`/players/${s.player.id}`} className="link" target="_blank">
                            {s.player.code} {s.player.firstName} {s.player.lastName}
                          </Link>
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="muted">Not found</span>
                  )}
                </td>
                <td>
                  <ul className="text-sm">
                    {r.flags.map((f, i) => (
                      <li key={i} className={f.severity === "ERROR" ? "flag-error" : "flag-warning"}>
                        {f.message}
                        {f.importValue !== undefined && f.systemValue !== undefined && (
                          <span className="muted">
                            {" "}
                            (file: {f.importValue}; master: {f.systemValue})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {pending && (
          <div className="mt-4 flex gap-3">
            <button className="btn-primary">Enter ready and ticked players</button>
            <button formAction={discardImportAction.bind(null, id, eventId, importId)} className="btn">
              Discard this import
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
