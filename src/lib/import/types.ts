/**
 * Types for importing a tournament category's player list (Excel/CSV) and
 * checking each row against the player master files.
 *
 * The master-player shape mirrors the Prisma Player model (see
 * prisma/schema.prisma) but is kept as a plain interface so the matching
 * logic stays independent of the database layer.
 */

export type Gender = "MALE" | "FEMALE";
export type IdType = "OMANG" | "PASSPORT" | "BIRTH_CERTIFICATE" | "OTHER";
export type PlayerStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";

export interface MasterPlayer {
  id: string;
  code: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  gender: Gender;
  dateOfBirth: Date;
  idType: IdType;
  idNumber: string;
  clubName?: string | null;
  status: PlayerStatus;
  wheelchair?: boolean;
  wheelchairDivision?: "OPEN" | "QUAD" | null;
  wheelchairStatus?: "PENDING" | "CONFIRMED" | null;
}

/** Category eligibility, mirrors RankingCategory. */
export interface CategoryRules {
  code: string;
  name: string;
  gender?: Gender | null;
  /** e.g. 14 for "Under 14": player must not turn 15 before the cut-off. */
  maxAge?: number | null;
  /** e.g. 35 for veterans "35+". */
  minAge?: number | null;
  /** Wheelchair events: OPEN (Men's/Women's/Junior) or QUAD. Null = standing. */
  wheelchairDivision?: "OPEN" | "QUAD" | null;
  /** Doubles: each row needs a pair value and pairs are checked together. */
  doubles?: boolean;
}

/** One row of the uploaded file after header mapping and cleaning. */
export interface ImportRow {
  /** Row number as the user sees it in the spreadsheet (header is row 1). */
  rowNumber: number;
  code?: string;
  firstName?: string;
  lastName?: string;
  /** Used when the file has a single name column. */
  fullName?: string;
  idNumber?: string;
  dateOfBirth?: Date;
  gender?: Gender;
  club?: string;
  seed?: number;
  /** Doubles: rows with the same pair value are partners. */
  pair?: string;
  /** Problems found while reading the row itself (bad date, unknown gender...). */
  parseIssues: Flag[];
  /** The raw cells, for display. */
  raw: Record<string, unknown>;
}

export type FlagCode =
  | "MISSING_IDENTIFIER"
  | "INVALID_DATE"
  | "INVALID_GENDER"
  | "INVALID_SEED"
  | "CODE_NOT_FOUND"
  | "NOT_IN_MASTER"
  | "CODE_ID_CONFLICT"
  | "NAME_MISMATCH"
  | "DOB_MISMATCH"
  | "GENDER_MISMATCH"
  | "ID_MISMATCH"
  | "CLUB_MISMATCH"
  | "MATCHED_BY_NAME_ONLY"
  | "PLAYER_INACTIVE"
  | "PLAYER_SUSPENDED"
  | "DUPLICATE_IN_FILE"
  | "ALREADY_ENTERED"
  | "WRONG_GENDER_FOR_CATEGORY"
  | "OVER_AGE_FOR_CATEGORY"
  | "UNDER_AGE_FOR_CATEGORY"
  | "NOT_WHEELCHAIR_ELIGIBLE"
  | "PAIR_MISSING"
  | "PAIR_INCOMPLETE"
  | "PAIR_TOO_LARGE"
  | "PARTNER_BLOCKED"
  | "PAIR_SEED_CONFLICT";

/**
 * ERROR: the row cannot be entered until someone fixes it.
 * WARNING: the row can be entered, but a person should look at it
 * (usually the master file or the import file has a typo).
 */
export type Severity = "ERROR" | "WARNING";

export interface Flag {
  code: FlagCode;
  severity: Severity;
  message: string;
  field?: string;
  importValue?: string;
  systemValue?: string;
}

export type MatchedBy = "CODE" | "ID_NUMBER" | "NAME_AND_DOB" | "NAME";

export interface RowResult {
  row: ImportRow;
  /** Matched master player, if any. */
  player?: MasterPlayer;
  matchedBy?: MatchedBy;
  /** Possible players when no match was found, best first. */
  suggestions: { player: MasterPlayer; score: number }[];
  flags: Flag[];
  status: "OK" | "REVIEW" | "BLOCKED";
}

export interface ImportReport {
  category: CategoryRules;
  results: RowResult[];
  summary: { total: number; ok: number; review: number; blocked: number };
}
