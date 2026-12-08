import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";

// Pages anyone can open without signing in.
const PUBLIC_PATHS = ["/login", "/activate", "/forgot-password", "/reset-password"];
// The player portal. Player accounts can open nothing else; staff can't open it.
const PORTAL = "/me";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

// Edge-safe config (no database access), shared by middleware and auth.ts.
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const path = request.nextUrl.pathname;
      const user = auth?.user;
      const home = user?.role === "PLAYER" ? PORTAL : "/";
      if (PUBLIC_PATHS.some((p) => under(path, p))) {
        // Signed-in users skip the login page; the email-link pages stay open.
        return user && under(path, "/login") ? Response.redirect(new URL(home, request.nextUrl)) : true;
      }
      if (!user) return false;
      const inPortal = under(path, PORTAL);
      if (user.role === "PLAYER" ? !inPortal : inPortal) {
        return Response.redirect(new URL(home, request.nextUrl));
      }
      return true;
    },
    jwt({ token, user }) {
      if (user) {
        const u = user as { id: string; role: Role; playerId?: string | null };
        token.id = u.id;
        token.role = u.role;
        token.playerId = u.playerId ?? null;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id as string;
      session.user.role = token.role as Role;
      session.user.playerId = (token.playerId as string | null | undefined) ?? null;
      return session;
    },
  },
} satisfies NextAuthConfig;
