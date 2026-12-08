import { competitionAge, effectiveAgeGroupLabel, isEligibleForCategory, wheelchairEligible } from "@/lib/age-groups";
import { normalizeId } from "./normalize";
import type {
  CategoryRules,
  Flag,
  ImportReport,
  ImportRow,
  MasterPlayer,
  MatchedBy,
  RowResult,
} from "./types";

/** Lower-case, strip accents and punctuation, split into name parts. */
export function nameTokens(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

const similarity = (a: string, b: string) =>
  a.length + b.length === 0 ? 1 : 1 - levenshtein(a, b) / Math.max(a.length, b.length);

const importedName = (r: ImportRow) =>
  nameTokens(r.fullName ?? [r.firstName, r.lastName].filter(Boolean).join(" "));

const masterName = (p: MasterPlayer) =>
  nameTokens([p.firstName, p.middleName, p.lastName].filter(Boolean).join(" "));

const displayName = (p: MasterPlayer) => [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ");

/**
 * How well an imported name matches a master-file name, from 0 to 1.
 * Word order does not matter (surname-first lists are common) and a
 * missing middle name is fine: each imported word is matched to its
 * closest master word.
 */
export function nameScore(imported: string[], master: string[]): number {
  if (!imported.length || !master.length) return 0;
  const left = [...master];
  let total = 0;
  for (const t of imported) {
    let best = 0;
    let bestIdx = -1;
    left.forEach((m, i) => {
      const s = similarity(t, m);
      if (s > best) {
        best = s;
        bestIdx = i;
      }
    });
    total += best;
    if (bestIdx >= 0) left.splice(bestIdx, 1);
  }
  // Penalise when the import has fewer words than first + last.
  const needed = Math.min(2, master.length);
  return total / Math.max(imported.length, needed);
}

/**
 * Exact name match, ignoring case, accents, punctuation and word order.
 * A missing middle name is fine, but every imported word must be in the
 * master name, and at least first name and surname must be given.
 */
export function sameName(imported: string[], master: string[]): boolean {
  const left = [...master];
  for (const t of imported) {
    const i = left.indexOf(t);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return imported.length >= Math.min(2, master.length);
}

const sameDay = (a: Date, b: Date) => a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
const fmt = (d: Date) => d.toISOString().slice(0, 10);


export interface MatchOptions {
  /**
   * Date used for age eligibility, normally the tournament start date.
   * Only its year matters: a player's age is the age they turn on their
   * birthday that year (BTA rule, see src/lib/age-groups.ts).
   */
  eligibilityDate: Date;
  /** Master player ids already entered in this category. */
  alreadyEntered?: Set<string>;
  /** Name score at or above which two names count as the same. Default 0.9. */
  nameThreshold?: number;
}

/**
 * Check each imported row against the master files:
 * 1. Find the player by BTA code, else ID number, else name + date of birth,
 *    else name alone (flagged for review).
 * 2. Compare the other fields and flag any difference.
 * 3. Check the player is allowed in the category (gender, age, status).
 */
export function matchImport(
  rows: ImportRow[],
  masters: MasterPlayer[],
  category: CategoryRules,
  options: MatchOptions,
): ImportReport {
  const threshold = options.nameThreshold ?? 0.9;
  const byCode = new Map(masters.map((p) => [p.code.toUpperCase(), p]));
  const byId = new Map(masters.map((p) => [normalizeId(p.idNumber), p]));
  const masterTokens = new Map(masters.map((p) => [p.id, masterName(p)]));
  const seenPlayer = new Map<string, number>();

  const results: RowResult[] = rows.map((row) => {
    const flags: Flag[] = [...row.parseIssues];
    const tokens = importedName(row);
    let player: MasterPlayer | undefined;
    let matchedBy: MatchedBy | undefined;

    if (!row.code && !row.idNumber && tokens.length === 0) {
      flags.push({
        code: "MISSING_IDENTIFIER",
        severity: "ERROR",
        message: "Row has no BTA code, ID number or name",
      });
      return finish({ row, flags, suggestions: [] });
    }

    const codePlayer = row.code ? byCode.get(row.code) : undefined;
    const idPlayer = row.idNumber ? byId.get(row.idNumber) : undefined;

    if (row.code && !codePlayer) {
      flags.push({
        code: "CODE_NOT_FOUND",
        severity: idPlayer ? "WARNING" : "ERROR",
        field: "code",
        importValue: row.code,
        message: `BTA code ${row.code} is not in the master files`,
      });
    }
    if (codePlayer && idPlayer && codePlayer.id !== idPlayer.id) {
      flags.push({
        code: "CODE_ID_CONFLICT",
        severity: "ERROR",
        field: "idNumber",
        importValue: `${row.code} / ${row.idNumber}`,
        systemValue: `${codePlayer.code} is ${displayName(codePlayer)}; ID ${row.idNumber} is ${idPlayer.code} ${displayName(idPlayer)}`,
        message: "The BTA code and the ID number belong to different players",
      });
    }

    if (codePlayer) {
      player = codePlayer;
      matchedBy = "CODE";
    } else if (idPlayer) {
      player = idPlayer;
      matchedBy = "ID_NUMBER";
    } else if (tokens.length) {
      const candidates = masters
        .map((p) => ({ p, score: nameScore(tokens, masterTokens.get(p.id)!) }))
        .filter((c) => c.score >= threshold);
      const withDob = row.dateOfBirth
        ? candidates.filter((c) => sameDay(c.p.dateOfBirth, row.dateOfBirth!))
        : [];
      if (withDob.length === 1) {
        player = withDob[0].p;
        matchedBy = "NAME_AND_DOB";
      } else if (!row.dateOfBirth && candidates.length === 1) {
        player = candidates[0].p;
        matchedBy = "NAME";
        flags.push({
          code: "MATCHED_BY_NAME_ONLY",
          severity: "WARNING",
          message: `Matched to ${player.code} by name only. Please confirm it is the same person`,
        });
      }
    }

    if (!player) {
      const suggestions = tokens.length
        ? masters
            .map((p) => ({ player: p, score: nameScore(tokens, masterTokens.get(p.id)!) }))
            .filter((s) => s.score >= 0.7)
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
        : [];
      if (!flags.some((f) => f.code === "CODE_NOT_FOUND" && f.severity === "ERROR")) {
        flags.push({
          code: "NOT_IN_MASTER",
          severity: "ERROR",
          message: suggestions.length
            ? "No exact match in the master files. Possible matches are listed"
            : "Player is not in the master files. Register them first",
        });
      }
      return finish({ row, flags, suggestions });
    }

    // Field-by-field comparison.
    if (tokens.length && matchedBy !== "NAME" && matchedBy !== "NAME_AND_DOB") {
      // Matched on code or ID, so any spelling difference is worth a look.
      if (!sameName(tokens, masterTokens.get(player.id)!)) {
        flags.push({
          code: "NAME_MISMATCH",
          severity: "WARNING",
          field: "name",
          importValue: row.fullName ?? [row.firstName, row.lastName].filter(Boolean).join(" "),
          systemValue: displayName(player),
          message: "Name differs from the master file",
        });
      }
    }
    if (row.dateOfBirth && !sameDay(row.dateOfBirth, player.dateOfBirth)) {
      flags.push({
        code: "DOB_MISMATCH",
        severity: "WARNING",
        field: "dateOfBirth",
        importValue: fmt(row.dateOfBirth),
        systemValue: fmt(player.dateOfBirth),
        message: "Date of birth differs from the master file",
      });
    }
    if (row.gender && row.gender !== player.gender) {
      flags.push({
        code: "GENDER_MISMATCH",
        severity: "WARNING",
        field: "gender",
        importValue: row.gender,
        systemValue: player.gender,
        message: "Gender differs from the master file",
      });
    }
    if (row.idNumber && matchedBy !== "ID_NUMBER" && normalizeId(player.idNumber) !== row.idNumber) {
      flags.push({
        code: "ID_MISMATCH",
        severity: "WARNING",
        field: "idNumber",
        importValue: row.idNumber,
        systemValue: player.idNumber,
        message: "ID number differs from the master file",
      });
    }
    if (row.club && nameScore(nameTokens(row.club), nameTokens(player.clubName ?? "")) < threshold) {
      flags.push({
        code: "CLUB_MISMATCH",
        severity: "WARNING",
        field: "club",
        importValue: row.club,
        systemValue: player.clubName ?? "(no club)",
        message: "Club differs from the master file",
      });
    }

    // Status and eligibility, always from master data.
    if (player.status === "SUSPENDED") {
      flags.push({ code: "PLAYER_SUSPENDED", severity: "ERROR", message: `${player.code} is suspended` });
    } else if (player.status === "INACTIVE") {
      flags.push({ code: "PLAYER_INACTIVE", severity: "WARNING", message: `${player.code} is marked inactive` });
    }
    if (category.wheelchairDivision && !wheelchairEligible(player, category.wheelchairDivision)) {
      flags.push({
        code: "NOT_WHEELCHAIR_ELIGIBLE",
        severity: "ERROR",
        message: !player.wheelchair
          ? `${category.name} is a wheelchair event and ${player.code} is not a wheelchair player`
          : player.wheelchairStatus !== "CONFIRMED"
            ? `${player.code}'s wheelchair classification has not been confirmed yet`
            : `${category.name} is for Quad players and ${player.code} is classified in the Open division`,
      });
    }
    if (category.gender && player.gender !== category.gender) {
      flags.push({
        code: "WRONG_GENDER_FOR_CATEGORY",
        severity: "ERROR",
        systemValue: player.gender,
        message: `${category.name} is for ${category.gender.toLowerCase()} players`,
      });
    }
    const year = options.eligibilityDate.getUTCFullYear();
    const age = competitionAge(player.dateOfBirth, year);
    if (category.maxAge != null && age > category.maxAge) {
      flags.push({
        code: "OVER_AGE_FOR_CATEGORY",
        severity: "ERROR",
        systemValue: fmt(player.dateOfBirth),
        message: `Turns ${age} in ${year} (age group ${effectiveAgeGroupLabel(age)}), too old for ${category.name}. Players can only play their own age group or an older one`,
      });
    }
    if (category.minAge != null && age < category.minAge) {
      flags.push({
        code: "UNDER_AGE_FOR_CATEGORY",
        severity: "ERROR",
        systemValue: fmt(player.dateOfBirth),
        message: `Turns ${age} in ${year}, under the ${category.name} minimum age of ${category.minAge}`,
      });
    }
    // Safety net: the shared rule in age-groups.ts must agree with the flags above.
    const shared = isEligibleForCategory(
      player,
      {
        ageGroupKind: "OPEN",
        gender: category.gender ?? null,
        minAge: category.minAge ?? null,
        maxAge: category.maxAge ?? null,
        wheelchairDivision: category.wheelchairDivision ?? null,
      },
      year,
    );
    if (!shared && !flags.some((f) => f.severity === "ERROR")) {
      flags.push({ code: "NOT_WHEELCHAIR_ELIGIBLE", severity: "ERROR", message: `${player.code} is not eligible for ${category.name}` });
    }
    if (options.alreadyEntered?.has(player.id)) {
      flags.push({
        code: "ALREADY_ENTERED",
        severity: "WARNING",
        message: `${player.code} is already entered in ${category.name}`,
      });
    }
    const firstRow = seenPlayer.get(player.id);
    if (firstRow !== undefined) {
      flags.push({
        code: "DUPLICATE_IN_FILE",
        severity: "ERROR",
        message: `${player.code} also appears on row ${firstRow}`,
      });
    } else {
      seenPlayer.set(player.id, row.rowNumber);
    }

    return finish({ row, player, matchedBy, flags, suggestions: [] });
  });

  // Duplicate seeds
  const seedRows = new Map<number, RowResult>();
  for (const r of results) {
    const s = r.row.seed;
    if (s === undefined) continue;
    const first = seedRows.get(s);
    const samePair = category.doubles && first && r.row.pair && first.row.pair?.trim().toUpperCase() === r.row.pair.trim().toUpperCase();
    if (first && !samePair) {
      r.flags.push({
        code: "INVALID_SEED",
        severity: "ERROR",
        field: "seed",
        importValue: String(s),
        message: `Seed ${s} is also given on row ${first.row.rowNumber}`,
      });
      r.status = "BLOCKED";
    } else if (!first) seedRows.set(s, r);
  }

  if (category.doubles) checkPairs(results);

  const summary = {
    total: results.length,
    ok: results.filter((r) => r.status === "OK").length,
    review: results.filter((r) => r.status === "REVIEW").length,
    blocked: results.filter((r) => r.status === "BLOCKED").length,
  };
  return { category, results, summary };
}

function finish(r: Omit<RowResult, "status">): RowResult {
  const status = r.flags.some((f) => f.severity === "ERROR")
    ? "BLOCKED"
    : r.flags.length
      ? "REVIEW"
      : "OK";
  return { ...r, status };
}

/**
 * Doubles: rows with the same "Pair" value are partners. A pair needs
 * exactly two players; if either is blocked, both are. Seeds belong to
 * the pair, so the two rows must not give different seeds.
 */
function checkPairs(results: RowResult[]): void {
  const byPair = new Map<string, RowResult[]>();
  for (const r of results) {
    const key = r.row.pair?.trim().toUpperCase();
    if (!key) {
      r.flags.push({ code: "PAIR_MISSING", severity: "ERROR", field: "pair", message: "Doubles row has no Pair value to show who the partner is" });
      continue;
    }
    byPair.set(key, [...(byPair.get(key) ?? []), r]);
  }
  for (const [key, rows] of byPair) {
    if (rows.length === 1) {
      rows[0].flags.push({ code: "PAIR_INCOMPLETE", severity: "ERROR", field: "pair", importValue: key, message: `Pair ${key} has only one player` });
    } else if (rows.length > 2) {
      for (const r of rows) {
        r.flags.push({
          code: "PAIR_TOO_LARGE",
          severity: "ERROR",
          field: "pair",
          importValue: key,
          message: `Pair ${key} is used on ${rows.length} rows (${rows.map((x) => x.row.rowNumber).join(", ")})`,
        });
      }
    } else {
      const [a, b] = rows;
      if (a.row.seed && b.row.seed && a.row.seed !== b.row.seed) {
        for (const r of rows) {
          r.flags.push({ code: "PAIR_SEED_CONFLICT", severity: "ERROR", field: "seed", message: `Pair ${key} has two different seeds` });
        }
      }
      for (const [r, partner] of [[a, b], [b, a]] as const) {
        if (partner.flags.some((f) => f.severity === "ERROR" && f.code !== "PARTNER_BLOCKED")) {
          r.flags.push({ code: "PARTNER_BLOCKED", severity: "ERROR", message: `Partner on row ${partner.row.rowNumber} is blocked` });
        }
      }
    }
  }
  for (const r of results) r.status = finish(r).status;
}

/** Rows of a doubles report grouped into pairs (only complete pairs of two). */
export function pairsOf(results: RowResult[]): RowResult[][] {
  const byPair = new Map<string, RowResult[]>();
  for (const r of results) {
    const key = r.row.pair?.trim().toUpperCase();
    if (key) byPair.set(key, [...(byPair.get(key) ?? []), r]);
  }
  return [...byPair.values()].filter((p) => p.length === 2);
}
