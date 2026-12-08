/**
 * BTA draw rules (set by Thabiso, 2026-12-07):
 * - Knockout draw sizes: 9-16 entries use a 16 draw, 17-32 a 32 draw,
 *   33-64 a 64 draw, 65-128 a 128 draw. Above 128, a qualifying round
 *   brings the field down to 128.
 * - Seeds: draw size / 4 (16 draw: 4 seeds, 32: 8, 64: 16, 128: 32), in
 *   ranking order, best ranked = seed 1.
 * - 8 entries or fewer: round robin (one group) or mixed (more than one
 *   group), not knockout.
 * - Round robin and mixed are allowed only up to 16 entries.
 */
import type { DrawFormat } from "./types";

export const MIN_KNOCKOUT_ENTRIES = 9;
export const MAX_GROUP_FORMAT_ENTRIES = 16;
export const MAX_MAIN_DRAW = 128;
export const MIN_DRAW_SIZE = 16;

/** Formats allowed for this many entries. */
export function allowedFormats(entries: number): DrawFormat[] {
  const out: DrawFormat[] = [];
  if (entries >= MIN_KNOCKOUT_ENTRIES) out.push("KNOCKOUT");
  if (entries >= 2 && entries <= MAX_GROUP_FORMAT_ENTRIES) out.push("ROUND_ROBIN", "MIXED");
  return out;
}

/** Why a format can't be used, or null if it can. */
export function formatProblem(format: DrawFormat, entries: number): string | null {
  if (entries < 2) return "At least 2 entries are needed to make a draw";
  if (format === "KNOCKOUT" && entries < MIN_KNOCKOUT_ENTRIES) {
    return `Knockout needs at least ${MIN_KNOCKOUT_ENTRIES} entries. With ${entries}, use round robin (one group) or mixed (more than one group)`;
  }
  if (format !== "KNOCKOUT" && entries > MAX_GROUP_FORMAT_ENTRIES) {
    return `Round robin and mixed are allowed up to ${MAX_GROUP_FORMAT_ENTRIES} entries. With ${entries}, use knockout`;
  }
  return null;
}

/** Main knockout draw size for a number of entries (16, 32, 64 or 128). */
export function knockoutDrawSize(entries: number): number {
  let size = MIN_DRAW_SIZE;
  while (size < entries && size < MAX_MAIN_DRAW) size *= 2;
  return size;
}

/** Number of seeds for a knockout draw size: a quarter of the draw. */
export const seedsForDrawSize = (size: number) => Math.floor(size / 4);

/** Number of qualifying matches needed to bring the field down to 128. */
export const qualifyingMatches = (entries: number) => Math.max(0, entries - MAX_MAIN_DRAW);

/**
 * How many seeds a draw gets. Knockout: draw size / 4. Round robin and
 * mixed: one per group, so the top-ranked players start in different groups.
 */
export function seedCount(format: DrawFormat, entries: number, groupCount = 1): number {
  if (format === "KNOCKOUT") return Math.min(seedsForDrawSize(knockoutDrawSize(entries)), entries);
  return Math.min(groupCount, entries);
}
