// Pure ranking calculation. Rules follow the draft BTA ranking design
// (pending sign-off), kept as parameters so they can change without code.

export type PointEntry = {
  playerId: string;
  tournamentId: string;
  tournamentEndDate: Date;
  points: number;
  // True when the player is no longer in this category's age group this
  // calendar year (e.g. turned 15 with U14 points). Kept in history only.
  agedOut?: boolean;
};

export type RankingRules = {
  bestN: number; // count only the best N results
  windowWeeks: number; // results older than this drop off
};

export const DEFAULT_RANKING_RULES: RankingRules = { bestN: 6, windowWeeks: 52 };

export type EntryWithFlag<E extends PointEntry> = E & {
  counted: boolean;
  expired: boolean;
  agedOut: boolean;
};

export type RankingRow = {
  playerId: string;
  rank: number; // shared rank on an unresolved tie
  totalPoints: number;
  countedTournaments: number;
  bestSingle: number;
};

function windowStart(asOf: Date, rules: RankingRules): Date {
  return new Date(asOf.getTime() - rules.windowWeeks * 7 * 24 * 60 * 60 * 1000);
}

/**
 * Marks each of one player's entries as counted / expired / aged out.
 * Zero-point entries (grade D, non-ranking) never count.
 */
export function flagPlayerEntries<E extends PointEntry>(
  entries: E[],
  asOf: Date = new Date(),
  rules: RankingRules = DEFAULT_RANKING_RULES,
): EntryWithFlag<E>[] {
  const start = windowStart(asOf, rules);
  const live = entries
    .filter(
      (e) =>
        e.points > 0 && !e.agedOut && e.tournamentEndDate >= start && e.tournamentEndDate <= asOf,
    )
    .sort((a, b) => b.points - a.points || +b.tournamentEndDate - +a.tournamentEndDate);
  const counted = new Set(live.slice(0, rules.bestN));
  return entries.map((e) => ({
    ...e,
    counted: counted.has(e),
    expired: e.tournamentEndDate < start,
    agedOut: !!e.agedOut,
  }));
}

/**
 * Ranking for one category. Ties: fewer counted tournaments ranks higher,
 * then higher single best result; otherwise the rank is shared.
 * (Head-to-head tie-break needs match data and is not applied yet.)
 */
export function computeRanking(
  entries: PointEntry[],
  asOf: Date = new Date(),
  rules: RankingRules = DEFAULT_RANKING_RULES,
): RankingRow[] {
  const byPlayer = new Map<string, PointEntry[]>();
  for (const e of entries) {
    const list = byPlayer.get(e.playerId) ?? [];
    list.push(e);
    byPlayer.set(e.playerId, list);
  }

  const rows: Omit<RankingRow, "rank">[] = [];
  for (const [playerId, list] of byPlayer) {
    const counted = flagPlayerEntries(list, asOf, rules).filter((e) => e.counted);
    if (counted.length === 0) continue;
    rows.push({
      playerId,
      totalPoints: counted.reduce((s, e) => s + e.points, 0),
      countedTournaments: counted.length,
      bestSingle: Math.max(...counted.map((e) => e.points)),
    });
  }

  const cmp = (a: Omit<RankingRow, "rank">, b: Omit<RankingRow, "rank">) =>
    b.totalPoints - a.totalPoints ||
    a.countedTournaments - b.countedTournaments ||
    b.bestSingle - a.bestSingle;

  rows.sort((a, b) => cmp(a, b) || a.playerId.localeCompare(b.playerId));

  const ranked: RankingRow[] = [];
  rows.forEach((row, i) => {
    const prev = ranked[i - 1];
    const rank = prev && cmp(rows[i - 1], row) === 0 ? prev.rank : i + 1;
    ranked.push({ ...row, rank });
  });
  return ranked;
}
