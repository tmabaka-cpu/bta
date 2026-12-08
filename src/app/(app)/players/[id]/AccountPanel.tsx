import { accountState } from "@/lib/accounts/service";
import { invitePlayerAction, setPlayerAccountActiveAction } from "../../accounts/actions";

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function AccountPanel({
  playerId,
  playerEmail,
  playerActive,
  account,
}: {
  playerId: string;
  playerEmail: string | null;
  playerActive: boolean;
  account: {
    email: string;
    active: boolean;
    passwordHash: string | null;
    lastLoginAt: Date | null;
    createdAt: Date;
    invitedBy: { name: string } | null;
  } | null;
}) {
  const state = accountState(account);
  const inviteForm = (label: string) => (
    <form action={invitePlayerAction.bind(null, playerId)} className="filters mt-2">
      <input
        name="email"
        type="email"
        required
        defaultValue={account?.email ?? playerEmail ?? ""}
        placeholder="Email for the account"
      />
      <button className="btn-primary">{label}</button>
    </form>
  );

  return (
    <div className="card text-sm">
      {state === "NONE" && (
        <>
          <p>
            No account yet. Inviting emails the player a link to set a password (valid 7 days). They can then sign in with
            that email or their player code.
          </p>
          {playerActive ? inviteForm("Send invitation") : <p className="muted mt-2">Only active players can be invited.</p>}
        </>
      )}
      {state === "INVITED" && account && (
        <>
          <p>
            Invited {fmt(account.createdAt)}
            {account.invitedBy && ` by ${account.invitedBy.name}`} to <b>{account.email}</b>, not activated yet.
          </p>
          {inviteForm("Send a new invitation")}
        </>
      )}
      {state === "ACTIVE" && account && (
        <p>
          Active, signs in as <b>{account.email}</b>. Last sign-in:{" "}
          {account.lastLoginAt ? fmt(account.lastLoginAt) : "never"}. If they forget their password they can reset it
          from the sign-in page.
        </p>
      )}
      {state === "DISABLED" && account && <p>Disabled. {account.email} can&apos;t sign in.</p>}
      {state !== "NONE" && (
        <form action={setPlayerAccountActiveAction.bind(null, playerId, state === "DISABLED")} className="mt-3">
          <button className="btn">{state === "DISABLED" ? "Enable account" : "Disable account"}</button>
        </form>
      )}
    </div>
  );
}
