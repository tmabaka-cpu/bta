import { createRng, shuffle } from "./random";
import type { Entrant, Group, Match, RoundRobinDraw, SetScore } from "./types";

export interface RoundRobinOptions {
  /** Number of groups. Default 1. Ignored when groupSize is given. */
  groupCount?: number;
  /** Target players per group; groups are then ceil(n / groupSize). */
  groupSize?: number;
  randomSeed?: number;
}

const GROUP_NAMES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Split entrants into groups. Seeds are spread by snake order (1 in A,
 * 2 in B, ..., then back), so the top seeds land in different groups.
 * Unseeded entrants are drawn by lot into the remaining places, keeping
 * group sizes within one of each other.
 */
export function splitIntoGroups(
  entrants: Entrant[],
  groupCount: number,
  randomSeed?: number,
): Entrant[][] {
  if (groupCount < 1) throw new Error("Need at least one group");
  if (entrants.length < groupCount * 2) {
    throw new Error(`${entrants.length} entrants is too few for ${groupCount} groups of at least 2`);
  }
  const rng = createRng(randomSeed ?? Date.now());
  const seeded = entrants
    .filter((e) => e.seed !== undefined)
    .sort((a, b) => (a.seed as number) - (b.seed as number));
  const unseeded = shuffle(
    entrants.filter((e) => e.seed === undefined),
    rng,
  );
  const ordered = [...seeded, ...unseeded];
  const groups: Entrant[][] = Array.from({ length: groupCount }, () => []);
  ordered.forEach((e, i) => {
    const lap = Math.floor(i / groupCount);
    const k = i % groupCount;
    groups[lap % 2 === 0 ? k : groupCount - 1 - k].push(e);
  });
  return groups;
}

/**
 * Every-player-meets-every-player schedule using the circle method, so no
 * one plays twice in a round. With an odd count one player sits out each round.
 */
export function roundRobinSchedule(ids: string[]): [string, string][][] {
  const players: (string | null)[] = [...ids];
  if (players.length % 2 === 1) players.push(null);
  const n = players.length;
  const rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = players[i];
      const b = players[n - 1 - i];
      if (a !== null && b !== null) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    // rotate all but the first
    players.splice(1, 0, players.pop() as string | null);
  }
  return rounds;
}

export function buildGroup(name: string, entrants: Entrant[], idPrefix = "RR"): Group {
  const groupId = `${idPrefix}-${name}`;
  const matches: Match[] = [];
  roundRobinSchedule(entrants.map((e) => e.id)).forEach((pairs, r) => {
    pairs.forEach(([a, b], p) => {
      matches.push({
        id: `${groupId}-R${r + 1}-M${p + 1}`,
        round: r + 1,
        position: p + 1,
        a: { kind: "ENTRANT", entrantId: a },
        b: { kind: "ENTRANT", entrantId: b },
        groupId,
        status: "PENDING",
      });
    });
  });
  return { id: groupId, name, entrantIds: entrants.map((e) => e.id), matches };
}

export function generateRoundRobin(
  entrants: Entrant[],
  options: RoundRobinOptions = {},
  idPrefix = "RR",
): RoundRobinDraw {
  if (entrants.length < 2) throw new Error("A round robin needs at least 2 entrants");
  const groupCount = options.groupSize
    ? Math.max(1, Math.ceil(entrants.length / options.groupSize))
    : (options.groupCount ?? 1);
  if (groupCount > GROUP_NAMES.length) throw new Error("Too many groups");
  const split = splitIntoGroups(entrants, groupCount, options.randomSeed);
  return {
    format: "ROUND_ROBIN",
    groups: split.map((g, i) => buildGroup(GROUP_NAMES[i], g, idPrefix)),
  };
}

export function recordGroupResult(
  group: Group,
  matchId: string,
  result: { winnerId: string; sets?: SetScore[]; status?: "COMPLETED" | "WALKOVER" | "RETIRED" | "DEFAULT" },
): Group {
  const copy: Group = structuredClone(group);
  const m = copy.matches.find((x) => x.id === matchId);
  if (!m) throw new Error(`No match ${matchId} in group ${group.name}`);
  const ids = [m.a, m.b].map((s) => (s.kind === "ENTRANT" ? s.entrantId : undefined));
  if (!ids.includes(result.winnerId)) throw new Error(`${result.winnerId} is not in match ${matchId}`);
  m.status = result.status ?? "COMPLETED";
  m.winnerId = result.winnerId;
  m.sets = m.status === "WALKOVER" ? undefined : result.sets;
  return copy;
}

export interface Standing {
  entrantId: string;
  played: number;
  won: number;
  lost: number;
  setsWon: number;
  setsLost: number;
  gamesWon: number;
  gamesLost: number;
  /** 1-based finishing position in the group. */
  position: number;
}

function ratio(won: number, lost: number): number {
  return won + lost === 0 ? 0 : won / (won + lost);
}

/**
 * Group standings. Order: matches won; for two players level, their
 * head-to-head result; for three or more level, percentage of sets won,
 * then percentage of games won, and if that leaves two level, head-to-head.
 * Anything still level keeps seeding/entry order.
 */
export function groupStandings(group: Group): Standing[] {
  const table = new Map<string, Standing>();
  for (const id of group.entrantIds) {
    table.set(id, {
      entrantId: id,
      played: 0,
      won: 0,
      lost: 0,
      setsWon: 0,
      setsLost: 0,
      gamesWon: 0,
      gamesLost: 0,
      position: 0,
    });
  }
  const finished = group.matches.filter(
    (m) => m.winnerId && m.status !== "PENDING" && m.a.kind === "ENTRANT" && m.b.kind === "ENTRANT",
  );
  for (const m of finished) {
    const a = table.get((m.a as { entrantId: string }).entrantId)!;
    const b = table.get((m.b as { entrantId: string }).entrantId)!;
    a.played++;
    b.played++;
    const [w, l] = m.winnerId === a.entrantId ? [a, b] : [b, a];
    w.won++;
    l.lost++;
    for (const s of m.sets ?? []) {
      a.gamesWon += s.a;
      a.gamesLost += s.b;
      b.gamesWon += s.b;
      b.gamesLost += s.a;
      if (s.a > s.b) {
        a.setsWon++;
        b.setsLost++;
      } else if (s.b > s.a) {
        b.setsWon++;
        a.setsLost++;
      }
    }
  }

  const beat = (x: string, y: string) =>
    finished.some(
      (m) =>
        m.winnerId === x &&
        ((m.a.kind === "ENTRANT" && m.a.entrantId === y) || (m.b.kind === "ENTRANT" && m.b.entrantId === y)),
    );

  const entryOrder = new Map(group.entrantIds.map((id, i) => [id, i]));
  const byEntry = (x: Standing, y: Standing) => entryOrder.get(x.entrantId)! - entryOrder.get(y.entrantId)!;

  const breakTie = (tied: Standing[]): Standing[] => {
    if (tied.length === 1) return tied;
    if (tied.length === 2) {
      const [x, y] = tied;
      if (beat(x.entrantId, y.entrantId)) return [x, y];
      if (beat(y.entrantId, x.entrantId)) return [y, x];
      return [...tied].sort(byEntry);
    }
    // 3 or more: sets %, then games %
    const keyed = [...tied].sort(
      (x, y) =>
        ratio(y.setsWon, y.setsLost) - ratio(x.setsWon, x.setsLost) ||
        ratio(y.gamesWon, y.gamesLost) - ratio(x.gamesWon, x.gamesLost),
    );
    const out: Standing[] = [];
    let i = 0;
    while (i < keyed.length) {
      let j = i + 1;
      const same = (s: Standing) =>
        ratio(s.setsWon, s.setsLost) === ratio(keyed[i].setsWon, keyed[i].setsLost) &&
        ratio(s.gamesWon, s.gamesLost) === ratio(keyed[i].gamesWon, keyed[i].gamesLost);
      while (j < keyed.length && same(keyed[j])) j++;
      const block = keyed.slice(i, j);
      out.push(...(block.length === 2 ? breakTie(block) : block.sort(byEntry)));
      i = j;
    }
    return out;
  };

  const all = [...table.values()].sort((x, y) => y.won - x.won || byEntry(x, y));
  const ordered: Standing[] = [];
  let i = 0;
  while (i < all.length) {
    let j = i + 1;
    while (j < all.length && all[j].won === all[i].won) j++;
    ordered.push(...breakTie(all.slice(i, j)));
    i = j;
  }
  ordered.forEach((s, k) => (s.position = k + 1));
  return ordered;
}

export function isGroupComplete(group: Group): boolean {
  return group.matches.every((m) => m.status !== "PENDING");
}
