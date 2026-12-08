import Link from "next/link";
import { signOut } from "@/auth";
import { prisma } from "@/lib/db";
import { requirePlayer } from "@/lib/session";

// Player portal. Every page here shows only the signed-in player's own file
// (requirePlayer's playerId), plus public ranking lists.
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePlayer();
  const p = await prisma.player.findUniqueOrThrow({ where: { id: user.playerId }, select: { code: true, firstName: true } });
  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/me" className="font-semibold text-[var(--brand)]">
            BTA Player
          </Link>
          <nav className="flex gap-4 text-sm">
            <Link href="/me">My file</Link>
            <Link href="/me/tournaments">Tournaments</Link>
            <Link href="/me/rankings">Rankings</Link>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span>
              {p.firstName} <span className="code">{p.code}</span>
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
      <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
    </div>
  );
}
