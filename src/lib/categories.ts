import type { AgeGroupKind, EventType, Gender, WheelchairDivision } from "@prisma/client";
import { JUNIOR_AGE_LIMITS, genderWord } from "./age-groups";

export type CategoryDef = {
  code: string;
  name: string;
  eventType: EventType;
  ageGroupKind: AgeGroupKind;
  gender: Gender | null;
  minAge: number | null;
  maxAge: number | null;
  wheelchairDivision: WheelchairDivision | null;
};

export const EVENT_WORD = { SINGLES: "Singles", DOUBLES: "Doubles" } as const;
const EVENT_LETTER = { SINGLES: "S", DOUBLES: "D" } as const;
const EVENTS: EventType[] = ["SINGLES", "DOUBLES"];

/**
 * Fixed BTA ranking categories, one ranking list each, in Singles and
 * Doubles: Boys/Girls U10-U18 (BS14, GD12, ...) and Men's/Women's Open
 * (MS, WD, ...). Veterans categories come from VeteransBand.
 * (Mixed doubles is not included yet.)
 */
export function standardCategories(): CategoryDef[] {
  const out: CategoryDef[] = [];
  for (const eventType of EVENTS) {
    const ev = EVENT_LETTER[eventType];
    for (const gender of ["MALE", "FEMALE"] as Gender[]) {
      for (const maxAge of JUNIOR_AGE_LIMITS) {
        out.push({
          code: `${gender === "MALE" ? "B" : "G"}${ev}${maxAge}`,
          name: `${genderWord("JUNIOR", gender)} U${maxAge} ${EVENT_WORD[eventType]}`,
          eventType,
          ageGroupKind: "JUNIOR",
          gender,
          minAge: null,
          maxAge,
          wheelchairDivision: null,
        });
      }
      out.push({
        code: `${gender === "MALE" ? "M" : "W"}${ev}`,
        name: `${genderWord("OPEN", gender)} Open ${EVENT_WORD[eventType]}`,
        eventType,
        ageGroupKind: "OPEN",
        gender,
        minAge: null,
        maxAge: null,
        wheelchairDivision: null,
      });
    }
  }
  return out.concat(wheelchairCategories());
}

/**
 * Wheelchair ranking categories (draft, to confirm): Men's and Women's
 * Wheelchair, Quad (mixed gender) and Junior Wheelchair U18 (Boys / Girls),
 * each in Singles and Doubles. Codes start with "WC".
 */
export function wheelchairCategories(): CategoryDef[] {
  const out: CategoryDef[] = [];
  for (const eventType of EVENTS) {
    const ev = EVENT_LETTER[eventType];
    const word = EVENT_WORD[eventType];
    for (const gender of ["MALE", "FEMALE"] as Gender[]) {
      out.push({
        code: `WC${gender === "MALE" ? "M" : "W"}${ev}`,
        name: `${genderWord("OPEN", gender)} Wheelchair ${word}`,
        eventType,
        ageGroupKind: "OPEN",
        gender,
        minAge: null,
        maxAge: null,
        wheelchairDivision: "OPEN",
      });
      out.push({
        code: `WC${gender === "MALE" ? "B" : "G"}${ev}18`,
        name: `${genderWord("JUNIOR", gender)} U18 Wheelchair ${word}`,
        eventType,
        ageGroupKind: "JUNIOR",
        gender,
        minAge: null,
        maxAge: 18,
        wheelchairDivision: "OPEN",
      });
    }
    out.push({
      code: `WCQ${ev}`,
      name: `Quad Wheelchair ${word}`,
      eventType,
      ageGroupKind: "OPEN",
      gender: null,
      minAge: null,
      maxAge: null,
      wheelchairDivision: "QUAD",
    });
  }
  return out;
}

export type BandLike = {
  id: string;
  name: string;
  minAge: number;
  maxAge: number | null;
  includeMen: boolean;
  includeWomen: boolean;
  active: boolean;
};

/**
 * The categories a veterans band should have. Codes are V<band-key><M|W><S|D>,
 * where band-key is fixed when the band is created (e.g. "V35MS").
 */
export function veteransCategoriesFor(band: BandLike, codeKey: string) {
  const out: (CategoryDef & { active: boolean; veteransBandId: string })[] = [];
  for (const eventType of EVENTS) {
    for (const gender of ["MALE", "FEMALE"] as Gender[]) {
      const included = gender === "MALE" ? band.includeMen : band.includeWomen;
      out.push({
        code: `V${codeKey}${gender === "MALE" ? "M" : "W"}${EVENT_LETTER[eventType]}`,
        name: `Veterans ${band.name} ${genderWord("VETERANS", gender)} ${EVENT_WORD[eventType]}`,
        eventType,
        ageGroupKind: "VETERANS",
        gender,
        minAge: band.minAge,
        maxAge: band.maxAge,
        wheelchairDivision: null,
        active: band.active && included,
        veteransBandId: band.id,
      });
    }
  }
  return out;
}
