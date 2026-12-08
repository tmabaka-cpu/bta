import Link from "next/link";
import { signOut } from "@/auth";
import { requireStaff } from "@/lib/session";
import { can, ROLE_LABELS } from "@/lib/roles";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
          <Link href="/" className="font-semibold text-[var(--brand)]">
            BTA Rankings
          </Link>
          <nav className="flex gap-4 text-sm">
            <Link href="/players">Players</Link>
            <Link href="/tournaments">Tournaments</Link>
            <Link href="/rankings">Rankings</Link>
            {can(user.role, "settings:edit") && <Link href="/settings">Age groups</Link>}
            {can(user.role, "accounts:invite") && <Link href="/accounts">Player accounts</Link>}
            {can(user.role, "users:manage") && <Link href="/users">Staff accounts</Link>}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span>
              {user.name} <span className="muted">· {ROLE_LABELS[user.role]}</span>
            </span>
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/login" });
              }}
            >
              <button className="btn">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
