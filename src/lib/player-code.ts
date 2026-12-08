import type { Prisma } from "@prisma/client";

export const PLAYER_CODE_PREFIX = "BTA";
export const PLAYER_CODE_DIGITS = 5;

export function formatPlayerCode(n: number): string {
  return PLAYER_CODE_PREFIX + String(n).padStart(PLAYER_CODE_DIGITS, "0");
}

export function isValidPlayerCode(code: string): boolean {
  return new RegExp(`^${PLAYER_CODE_PREFIX}\\d{${PLAYER_CODE_DIGITS},}$`).test(code);
}

/**
 * Atomically takes the next player code. Must run inside the same
 * transaction that creates the player, so a failed insert does not burn
 * a number (Postgres row lock on the counter serialises concurrent calls).
 */
export async function nextPlayerCode(tx: Prisma.TransactionClient): Promise<string> {
  const counter = await tx.counter.upsert({
    where: { name: "player_code" },
    create: { name: "player_code", value: 1 },
    update: { value: { increment: 1 } },
  });
  return formatPlayerCode(counter.value);
}
