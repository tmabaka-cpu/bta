import { createHash, randomBytes } from "node:crypto";
import type { AuthTokenType } from "@prisma/client";

// One-time links sent by email (account invite, password reset). The raw
// token only ever exists in the email; the database keeps its SHA-256 hash,
// so a leaked database can't be used to take over accounts.

export const TOKEN_TTL_HOURS: Record<AuthTokenType, number> = {
  INVITE: 24 * 7, // a week to activate
  PASSWORD_RESET: 1,
};

export function newRawToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function tokenExpiry(type: AuthTokenType, from: Date = new Date()): Date {
  return new Date(from.getTime() + TOKEN_TTL_HOURS[type] * 60 * 60 * 1000);
}

export type TokenState = "ok" | "used" | "expired";

export function tokenState(t: { expiresAt: Date; usedAt: Date | null }, now: Date = new Date()): TokenState {
  if (t.usedAt) return "used";
  if (t.expiresAt.getTime() <= now.getTime()) return "expired";
  return "ok";
}

/** Password rule for every account. Kept simple for phones: length, not symbols. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return "Use at least 10 characters";
  if (pw.length > 200) return "That password is too long";
  if (/^(.)\1+$/.test(pw)) return "Don't use one character repeated";
  return null;
}

/** "BTA00042" style codes, typed any case, with or without spaces. */
export function normalizeLoginId(raw: string): { email: string } | { code: string } {
  const s = raw.trim();
  if (s.includes("@")) return { email: s.toLowerCase() };
  return { code: s.replace(/\s+/g, "").toUpperCase() };
}
