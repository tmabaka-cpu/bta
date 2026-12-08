import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { accountState } from "@/lib/accounts/service";
import { Flash, fmtDate } from "../tournaments/ui";
import { inviteAllAction } from "./actions";

const STATE_LABEL = { NONE: "No account", INVITED: "Invited", ACTIVE: "Active", DISABLED: "Disabled" } as const;
const STATE_BADGE = { NONE: "inactive", INVITED: "inactive", ACTIVE: "active", DISABLED: "suspended" } as const;

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  await requirePermission("accounts:invite");
  const sp = await searchParams;
  const [accounts, readyToInvite, noEmail] = await Promise.all([
    prisma.user.findMany({
      where: { role: "PLAYER" },
      include: { player: { select: { id: true, code: true } }, invitedBy: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.player.count({ where: { status: "ACTIVE", account: null, email: { not: null } } }),
    prisma.player.count({ where: { status: "ACTIVE", account: null, email: null } }),
  ]);
  const counts = { INVITED: 0, ACTIVE: 0, DISABLED: 0 };
  for (const a of accounts) counts[accountState(a) as keyof typeof counts]++;

  return (
    <div className="space-y-6">
      <div>
        <h1>Player accounts</h1>
        <p className="muted">
          Players sign in to see their own player file, history and rankings, and to enter tournaments. Each account is
          linked to one player file. To invite one player, open their file.
        </p>
      </div>
      <Flash error={sp.error} notice={sp.notice} />
      <div className="flex flex-wrap gap-4">
        {[
          ["Active", counts.ACTIVE],
          ["Invited, not yet activated", counts.INVITED],
          ["Disabled", counts.DISABLED],
          ["Active players with an email, not invited", readyToInvite],
          ["Active players with no email", noEmail],
        ].map(([label, n]) => (
          <div key={label} className="stat">
            <div className="muted">{label}</div>
            <div className="text-2xl font-semibold">{n}</div>
          </div>
        ))}
      </div>

      {readyToInvite > 0 && (
        <form action={inviteAllAction} className="card space-y-2">
          <h2>Invite players in bulk</h2>
          <p className="muted text-sm">
            Sends an invitation to active players who have an email on their file and no account yet, in player code order.
            Email services cap sends per day (Resend&apos;s free plan allows 100), so send in batches.
          </p>
          <div className="filters">
            <label className="flex items-center gap-2">
              Send up to
              <input name="limit" type="number" min={1} max={500} defaultValue={Math.min(readyToInvite, 90)} className="w-24" />
              invitations
            </label>
            <button className="btn-primary">Send invitations</button>
          </div>
        </form>
      )}

      <table className="table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Email</th>
            <th>Status</th>
            <th>Invited by</th>
            <th>Last sign-in</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => {
            const st = accountState(a);
            return (
              <tr key={a.id}>
                <td className="code">{a.player?.code}</td>
                <td>
                  {a.player ? (
                    <Link href={`/players/${a.player.id}#account`} className="link">
                      {a.name}
                    </Link>
                  ) : (
                    a.name
                  )}
                </td>
                <td>{a.email}</td>
                <td>
                  <span className={`badge badge-${STATE_BADGE[st]}`}>{STATE_LABEL[st]}</span>
                </td>
                <td>{a.invitedBy?.name ?? "—"}</td>
                <td>{a.lastLoginAt ? fmtDate(a.lastLoginAt) : "Never"}</td>
              </tr>
            );
          })}
          {accounts.length === 0 && (
            <tr>
              <td colSpan={6} className="muted py-6 text-center">
                No player accounts yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
