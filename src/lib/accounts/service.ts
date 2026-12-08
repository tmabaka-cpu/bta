import bcrypt from "bcryptjs";
import type { AuthTokenType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { appUrl, sendEmail } from "@/lib/email/send";
import { inviteEmail, resetEmail } from "@/lib/email/templates";
import { hashToken, newRawToken, normalizeLoginId, passwordProblem, tokenExpiry, tokenState } from "./tokens";

export class AccountError extends Error {}

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** New one-time token; earlier unused tokens of the same type stop working. */
async function issueToken(userId: string, type: AuthTokenType): Promise<string> {
  const raw = newRawToken();
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.authToken.create({ data: { userId, type, tokenHash: hashToken(raw), expiresAt: tokenExpiry(type) } }),
  ]);
  return raw;
}

export type PlayerAccountState = "NONE" | "INVITED" | "ACTIVE" | "DISABLED";

export function accountState(u: { passwordHash: string | null; active: boolean } | null): PlayerAccountState {
  if (!u) return "NONE";
  if (!u.active) return "DISABLED";
  return u.passwordHash ? "ACTIVE" : "INVITED";
}

/**
 * Create (or re-send) the portal account for a player and email the
 * activation link. The account is linked to exactly one master file.
 */
export async function invitePlayer(playerId: string, email: string, invitedById: string) {
  const to = email.trim().toLowerCase();
  if (!emailRe.test(to)) throw new AccountError("Enter a valid email address");
  const player = await prisma.player.findUnique({ where: { id: playerId }, include: { account: true } });
  if (!player) throw new AccountError("Player not found");
  if (player.status !== "ACTIVE") throw new AccountError("Only active players can be invited");
  const taken = await prisma.user.findUnique({ where: { email: to } });
  if (taken && taken.id !== player.account?.id) {
    throw new AccountError(
      taken.playerId
        ? "This email is already used by another player's account. Each player needs their own email."
        : "This email belongs to a staff account",
    );
  }
  let account = player.account;
  if (account?.passwordHash && account.active) throw new AccountError("This player's account is already active");
  const name = `${player.firstName} ${player.lastName}`;
  account = account
    ? await prisma.user.update({ where: { id: account.id }, data: { email: to, name, active: true, invitedById } })
    : await prisma.user.create({
        data: { email: to, name, role: "PLAYER", playerId, passwordHash: null, invitedById },
      });
  const raw = await issueToken(account.id, "INVITE");
  await sendEmail(inviteEmail(to, player.firstName, player.code, appUrl(`/activate?token=${raw}`)));
  return account;
}

/**
 * Invite active players who have an email on their master file and no
 * account yet, up to `limit` (email providers cap sends per day).
 */
export async function inviteAllPlayers(invitedById: string, limit: number) {
  const players = await prisma.player.findMany({
    where: { status: "ACTIVE", account: null, email: { not: null } },
    orderBy: { code: "asc" },
  });
  const sent: string[] = [];
  const skipped: { code: string; reason: string }[] = [];
  for (const p of players) {
    if (sent.length >= limit) break;
    try {
      await invitePlayer(p.id, p.email!, invitedById);
      sent.push(p.code);
    } catch (e) {
      skipped.push({ code: p.code, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return { sent, skipped, remaining: players.length - sent.length - skipped.length };
}

/** Status of a link from an email, for the page that shows the password form. */
export async function checkToken(raw: string, type: AuthTokenType) {
  const t = await prisma.authToken.findUnique({ where: { tokenHash: hashToken(raw) }, include: { user: true } });
  if (!t || t.type !== type || !t.user.active) return { state: "invalid" as const };
  const state = tokenState(t);
  return state === "ok" ? { state, user: t.user } : { state };
}

/** Use an invite or reset link to set the password. Returns the account email. */
export async function setPasswordWithToken(raw: string, type: AuthTokenType, password: string) {
  const problem = passwordProblem(password);
  if (problem) throw new AccountError(problem);
  const checked = await checkToken(raw, type);
  if (checked.state !== "ok") {
    throw new AccountError(
      checked.state === "expired"
        ? "This link has expired. Ask for a new one."
        : "This link is not valid or was already used.",
    );
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: checked.user.id }, data: { passwordHash } }),
    // Using any link ends every open link for this account.
    prisma.authToken.updateMany({ where: { userId: checked.user.id, usedAt: null }, data: { usedAt: new Date() } }),
  ]);
  return checked.user.email;
}

/**
 * "Forgot password". Always behaves the same to the caller, so the form
 * can't be used to find out who has an account.
 */
export async function requestPasswordReset(loginId: string): Promise<void> {
  const id = normalizeLoginId(loginId);
  const user =
    "email" in id
      ? await prisma.user.findUnique({ where: { email: id.email } })
      : await prisma.user.findFirst({ where: { player: { code: id.code } } });
  if (!user || !user.active) return;
  if (!user.passwordHash) {
    // Never activated: send a fresh invite instead.
    if (user.playerId) await invitePlayer(user.playerId, user.email, user.invitedById ?? user.id).catch(() => {});
    return;
  }
  const raw = await issueToken(user.id, "PASSWORD_RESET");
  await sendEmail(resetEmail(user.email, user.name.split(" ")[0], appUrl(`/reset-password?token=${raw}`)));
}

/** Find the account for a sign-in: staff by email, players by email or BTA code. */
export async function findLoginUser(loginId: string) {
  const id = normalizeLoginId(loginId);
  return "email" in id
    ? prisma.user.findUnique({ where: { email: id.email } })
    : prisma.user.findFirst({ where: { role: "PLAYER", player: { code: id.code } } });
}
