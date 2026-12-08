"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { AccountError, inviteAllPlayers, invitePlayer } from "@/lib/accounts/service";

const back = (path: string, key: "error" | "notice", msg: string): never =>
  redirect(`${path}?${key}=${encodeURIComponent(msg)}#account`);

export async function invitePlayerAction(playerId: string, formData: FormData) {
  const me = await requirePermission("accounts:invite");
  const path = `/players/${playerId}`;
  let to: string;
  try {
    to = (await invitePlayer(playerId, String(formData.get("email") ?? ""), me.id)).email;
  } catch (e) {
    if (e instanceof AccountError) back(path, "error", e.message);
    throw e;
  }
  revalidatePath(path);
  back(path, "notice", `Invitation sent to ${to}`);
}

export async function setPlayerAccountActiveAction(playerId: string, active: boolean) {
  await requirePermission("accounts:invite");
  await prisma.user.updateMany({ where: { playerId, role: "PLAYER" }, data: { active } });
  revalidatePath(`/players/${playerId}`);
  revalidatePath("/accounts");
  back(`/players/${playerId}`, "notice", active ? "Account enabled" : "Account disabled: the player can no longer sign in");
}

export async function inviteAllAction(formData: FormData) {
  const me = await requirePermission("accounts:invite");
  const limit = Math.min(Math.max(Number(formData.get("limit")) || 0, 1), 500);
  const r = await inviteAllPlayers(me.id, limit);
  revalidatePath("/accounts");
  const parts = [`${r.sent.length} invitation${r.sent.length === 1 ? "" : "s"} sent`];
  if (r.skipped.length) parts.push(`${r.skipped.length} skipped (${r.skipped.slice(0, 5).map((s) => `${s.code}: ${s.reason}`).join("; ")}${r.skipped.length > 5 ? "; …" : ""})`);
  if (r.remaining > 0) parts.push(`${r.remaining} still to invite`);
  redirect(`/accounts?notice=${encodeURIComponent(parts.join(". "))}`);
}
