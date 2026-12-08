import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { can, type Permission } from "@/lib/roles";
import { prisma } from "@/lib/db";

export async function requireUser() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  return session.user;
}

/** Staff pages. Player accounts are sent to their portal. */
export async function requireStaff() {
  const user = await requireUser();
  if (user.role === "PLAYER") redirect("/me");
  return user;
}

export async function requirePermission(permission: Permission) {
  const user = await requireStaff();
  if (!can(user.role, permission)) redirect("/forbidden");
  return user;
}

/**
 * Player portal pages. Re-reads the account so a disabled account or an
 * unlinked player file stops working at once, not when the session ends.
 * Every portal query must use the returned playerId, never one from the URL.
 */
export async function requirePlayer() {
  const user = await requireUser();
  if (user.role !== "PLAYER") redirect("/");
  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { active: true, playerId: true } });
  if (!account?.active || !account.playerId) redirect("/login?error=disabled");
  return { ...user, playerId: account.playerId };
}
