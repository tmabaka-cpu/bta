// Age group rules (confirmed by Thabiso, 2026-12-06):
// - Competition age = the age a player turns on their birthday in the
//   current calendar year, i.e. year - birth year. It changes on 1 January.
// - Junior groups are even-numbered: U10, U12, U14, U16, U18 (Boys / Girls).
//   A player is in a group while their competition age is <= its number.
// - Over 18: Open (Men / Women), plus Veterans bands that the Technical
//   Manager defines (any min age, optional max age).
// - A player may enter their own (effective) group and any group above it in
//   the same tournament. Juniors may also enter Open.
// - When a new year moves a player out of a group, their points in that
//   group stop counting (they stay in history, marked as aged out).

import type { AgeGroupKind, Gender, WheelchairDivision, WheelchairStatus } from "@prisma/client";

export const JUNIOR_AGE_LIMITS = [10, 12, 14, 16, 18] as const;

/** Age on the player's birthday in the given calendar year. */
export function competitionAge(dateOfBirth: Date, year: number = new Date().getUTCFullYear()): number {
  return year - dateOfBirth.getUTCFullYear();
}

/** The youngest junior group ("U14") for this age, or "Open" if over 18. */
export function effectiveAgeGroupLabel(age: number): string {
  const limit = JUNIOR_AGE_LIMITS.find((l) => age <= l);
  return limit ? `U${limit}` : "Open";
}

export type CategoryAgeRule = {
  ageGroupKind: AgeGroupKind;
  gender: Gender | null;
  minAge: number | null;
  maxAge: number | null;
  wheelchairDivision?: WheelchairDivision | null;
};

export type EligibilityPlayer = {
  dateOfBirth: Date;
  gender: Gender;
  wheelchair?: boolean;
  wheelchairDivision?: WheelchairDivision | null;
  wheelchairStatus?: WheelchairStatus | null;
};

/**
 * Whether a player can enter a wheelchair category. ASSUMPTIONS (draft, to
 * confirm): classification must be CONFIRMED by the Technical Manager; Quad
 * players may also enter Men's / Women's wheelchair events, not the reverse.
 */
export function wheelchairEligible(player: EligibilityPlayer, division: WheelchairDivision): boolean {
  if (!player.wheelchair || player.wheelchairStatus !== "CONFIRMED") return false;
  return division === "OPEN" || player.wheelchairDivision === "QUAD";
}

/** Whether a player can enter / be ranked in a category in a given year. */
export function isEligibleForCategory(
  player: EligibilityPlayer,
  category: CategoryAgeRule,
  year: number = new Date().getUTCFullYear(),
): boolean {
  if (category.wheelchairDivision && !wheelchairEligible(player, category.wheelchairDivision)) return false;
  if (category.gender && category.gender !== player.gender) return false;
  const age = competitionAge(player.dateOfBirth, year);
  if (category.minAge !== null && age < category.minAge) return false;
  if (category.maxAge !== null && age > category.maxAge) return false;
  return true;
}

export function genderWord(kind: AgeGroupKind, gender: Gender | null): string {
  if (!gender) return "";
  if (kind === "JUNIOR") return gender === "MALE" ? "Boys" : "Girls";
  return gender === "MALE" ? "Men's" : "Women's";
}
