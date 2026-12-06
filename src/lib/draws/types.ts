/**
 * Core types for draw generation. These are framework-independent so the
 * draw engine can be unit-tested and reused by API routes and server actions.
 */

export type DrawFormat = "KNOCKOUT" | "ROUND_ROBIN" | "MIXED";

/** A player (or pair, for doubles) entered into one category of a tournament. */
export interface Entrant {
  /** Player master-file id or code. For doubles, a pair id. */
  id: string;
  /** 1 = top seed. Undefined for unseeded entrants. */
  seed?: number;
  /** Optional label for printing draws. */
  name?: string;
}

/** A slot in a match: an entrant, a bye, or "to be decided" (winner of an earlier match). */
export type Slot =
  | { kind: "ENTRANT"; entrantId: string }
  | { kind: "BYE" }
  | { kind: "TBD"; fromMatchId?: string; label?: string };

export interface SetScore {
  a: number;
  b: number;
  /** Tie-break points of the loser of the set, if one was played. */
  tieBreak?: number;
}

/**
 * WALKOVER, RETIRED and DEFAULT always carry an explicit winnerId chosen by
 * the referee; WALKOVER has no score.
 */
export type MatchStatus =
  | "PENDING"
  | "COMPLETED"
  | "WALKOVER"
  | "RETIRED" // winner chosen explicitly; the partial score is kept
  | "DEFAULT" // winner chosen explicitly (opponent defaulted, e.g. code violation)
  | "BYE";

export interface Match {
  id: string;
  /** For knockout: 1 = first round. For round robin: round of play within the group. */
  round: number;
  /** Position within the round, 1-based, top to bottom. */
  position: number;
  a: Slot;
  b: Slot;
  /** Knockout only: which match the winner moves into, and on which side. */
  nextMatchId?: string;
  nextSide?: "a" | "b";
  /** Round robin only. */
  groupId?: string;
  status: MatchStatus;
  winnerId?: string;
  sets?: SetScore[];
}

export interface KnockoutDraw {
  format: "KNOCKOUT";
  /** Bracket size, always a power of two. */
  size: number;
  rounds: number;
  matches: Match[];
}

export interface Group {
  id: string;
  /** "A", "B", ... */
  name: string;
  entrantIds: string[];
  matches: Match[];
}

export interface RoundRobinDraw {
  format: "ROUND_ROBIN";
  groups: Group[];
}

export interface MixedDraw {
  format: "MIXED";
  groups: Group[];
  /** How many from each group go into the knockout stage. */
  qualifiersPerGroup: number;
  /**
   * Knockout stage. Its slots start as TBD with labels such as "A1" (winner
   * of group A) and are filled by `fillKnockoutFromGroups` once groups finish.
   */
  knockout: KnockoutDraw;
}

export type Draw = KnockoutDraw | RoundRobinDraw | MixedDraw;
