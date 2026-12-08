import { createRng, shuffle } from "./random";
import type { Entrant, KnockoutDraw, Match, SetScore, Slot } from "./types";

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/**
 * Standard bracket order: element i is the seeding rank that sits on line i
 * (0-based, top to bottom). For 8: [1,8,5,4,3,6,7,2]. Seed 1 is on the top
 * line and seed 2 on the bottom line. Rank r always meets rank size+1-r in
 * round one, so seeds 1 and 2 can only meet in the final.
 */
export function bracketOrder(size: number): number[] {
  if (size < 1 || (size & (size - 1)) !== 0) {
    throw new Error(`Bracket size must be a power of two, got ${size}`);
  }
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((r, i) => (i % 2 === 0 ? [r, n + 1 - r] : [n + 1 - r, r]));
  }
  return order;
}

/** Round (1-based) in which bracket lines i and j could meet. */
export function meetingRound(i: number, j: number): number {
  let x = i ^ j;
  let round = 0;
  while (x > 0) {
    round++;
    x >>= 1;
  }
  return round;
}

/**
 * Seed groups drawn by lot among themselves, following the usual practice:
 * seed 1 and 2 are fixed, 3–4 are drawn into their two positions, 5–8 into
 * theirs, 9–16, 17–32.
 */
function seedBand(seed: number): number {
  if (seed <= 2) return seed;
  let lo = 3;
  let hi = 4;
  while (seed > hi) {
    lo = hi + 1;
    hi = hi * 2;
  }
  return lo;
}

export interface KnockoutOptions {
  /** Random seed for reproducible draws. Store it with the draw. */
  randomSeed?: number;
  /**
   * Whether seeds 3–4, 5–8, ... are drawn by lot within their band
   * (default true). When false, seeds sit in strict bracket-order positions.
   */
  drawSeedBands?: boolean;
  /** Prefix for match ids, e.g. "KO". */
  idPrefix?: string;
  /**
   * Main draw size (a power of two). Default: the next power of two.
   * With more entrants than this, a qualifying round is added: unseeded
   * entrants are drawn by lot to play off for the remaining places.
   * BTA sizes come from rules.ts (knockoutDrawSize).
   */
  drawSize?: number;
}

function validateEntrants(entrants: Entrant[]): void {
  const ids = new Set<string>();
  for (const e of entrants) {
    if (ids.has(e.id)) throw new Error(`Duplicate entrant ${e.id}`);
    ids.add(e.id);
  }
  const seeds = entrants
    .filter((e) => e.seed !== undefined)
    .map((e) => e.seed as number)
    .sort((a, b) => a - b);
  seeds.forEach((s, i) => {
    if (s !== i + 1) {
      throw new Error(
        `Seeds must run 1..${seeds.length} without gaps or repeats (found ${seeds.join(", ")})`,
      );
    }
  });
}

/**
 * Generate a single-elimination draw. Byes go to the top seeds, unseeded
 * entrants are placed by lot. If there are more entrants than the draw
 * size, unseeded entrants drawn by lot play a qualifying round (round 0)
 * whose winners take the remaining main-draw places.
 */
export function generateKnockout(
  entrants: Entrant[],
  options: KnockoutOptions = {},
): KnockoutDraw {
  if (entrants.length < 2) throw new Error("A knockout draw needs at least 2 entrants");
  validateEntrants(entrants);
  const size = options.drawSize ?? nextPowerOfTwo(entrants.length);
  bracketOrder(size); // validates power of two
  const seedCount = entrants.filter((e) => e.seed !== undefined).length;
  if (seedCount > size / 2) {
    throw new Error("Too many seeds: at most half the draw size can be seeded");
  }
  const qualifiers = Math.max(0, entrants.length - size);
  const unseededCount = entrants.length - seedCount;
  if (qualifiers * 2 > unseededCount) {
    throw new Error(`Not enough unseeded entrants to fill ${qualifiers} qualifying matches`);
  }
  if (size < entrants.length && qualifiers === 0) throw new Error("Draw size too small");
  const rng = createRng(options.randomSeed ?? Date.now());
  const prefix = options.idPrefix ?? "KO";
  const order = bracketOrder(size);
  const mainCount = entrants.length - qualifiers; // entrants + qualifier places in the main draw
  const byes = size - mainCount;

  // rank -> slot
  const byRank = new Map<number, Slot>();
  const seeded = entrants
    .filter((e) => e.seed !== undefined)
    .sort((a, b) => (a.seed as number) - (b.seed as number));
  let unseeded = shuffle(
    entrants.filter((e) => e.seed === undefined),
    rng,
  );

  // Qualifying round: the first 2q unseeded (already in random order) pair off.
  const qualifyingPairs: [Entrant, Entrant][] = [];
  for (let i = 0; i < qualifiers; i++) qualifyingPairs.push([unseeded[2 * i], unseeded[2 * i + 1]]);
  unseeded = unseeded.slice(qualifiers * 2);

  // Place seeds, drawing within bands.
  const drawBands = options.drawSeedBands ?? true;
  let i = 0;
  while (i < seeded.length) {
    const band = seedBand(seeded[i].seed as number);
    const members = seeded.filter((e) => seedBand(e.seed as number) === band);
    const ranks = members.map((e) => e.seed as number);
    const placed = drawBands ? shuffle(ranks, rng) : ranks;
    members.forEach((e, k) => byRank.set(placed[k], { kind: "ENTRANT", entrantId: e.id }));
    i += members.length;
  }

  // Byes go to seeds in seed order (not draw position), then to the
  // strongest remaining positions. A bye sits on the rank opposite.
  const rankOf = new Map<string, number>();
  for (const [r, s] of byRank) if (s.kind === "ENTRANT") rankOf.set(s.entrantId, r);
  const byeFor: number[] = seeded.map((e) => rankOf.get(e.id) as number);
  for (let r = 1; r <= size / 2; r++) if (!byRank.has(r)) byeFor.push(r);
  for (const r of byeFor.slice(0, byes)) byRank.set(size + 1 - r, { kind: "BYE" });

  // Unseeded entrants and qualifier places fill the rest by lot.
  const pool: Slot[] = shuffle(
    [
      ...unseeded.map((e): Slot => ({ kind: "ENTRANT", entrantId: e.id })),
      ...qualifyingPairs.map((_, k): Slot => ({ kind: "TBD", fromMatchId: `${prefix}-Q-M${k + 1}`, label: `Q${k + 1}` })),
    ],
    rng,
  );
  const freeRanks: number[] = [];
  for (let r = 1; r <= size; r++) if (!byRank.has(r)) freeRanks.push(r);
  freeRanks.forEach((r, k) => byRank.set(r, pool[k]));

  const lines = order.map((r) => byRank.get(r) as Slot);
  const draw = buildKnockoutFromLines(lines, prefix);
  if (qualifiers === 0) return draw;

  // Qualifying matches (round 0) feed the main-draw slot labelled Q1, Q2...
  const qualifying: Match[] = qualifyingPairs.map(([a, b], k) => {
    const id = `${prefix}-Q-M${k + 1}`;
    const target = draw.matches.find(
      (m) => m.round === 1 && [m.a, m.b].some((s) => s.kind === "TBD" && s.fromMatchId === id),
    )!;
    return {
      id,
      round: 0,
      position: k + 1,
      a: { kind: "ENTRANT", entrantId: a.id },
      b: { kind: "ENTRANT", entrantId: b.id },
      nextMatchId: target.id,
      nextSide: target.a.kind === "TBD" && target.a.fromMatchId === id ? "a" : "b",
      status: "PENDING",
    };
  });
  return { ...draw, matches: [...qualifying, ...draw.matches] };
}

/**
 * Build all rounds of a bracket from first-round lines and advance byes.
 * Exported for the mixed format, which creates lines from group positions.
 */
export function buildKnockoutFromLines(lines: Slot[], idPrefix = "KO"): KnockoutDraw {
  const size = lines.length;
  const rounds = Math.log2(size);
  const matches: Match[] = [];
  const id = (round: number, pos: number) => `${idPrefix}-R${round}-M${pos}`;

  for (let round = 1; round <= rounds; round++) {
    const count = size / 2 ** round;
    for (let pos = 1; pos <= count; pos++) {
      const isLast = round === rounds;
      const m: Match = {
        id: id(round, pos),
        round,
        position: pos,
        a:
          round === 1
            ? lines[(pos - 1) * 2]
            : { kind: "TBD", fromMatchId: id(round - 1, pos * 2 - 1) },
        b: round === 1 ? lines[(pos - 1) * 2 + 1] : { kind: "TBD", fromMatchId: id(round - 1, pos * 2) },
        status: "PENDING",
      };
      if (!isLast) {
        m.nextMatchId = id(round + 1, Math.ceil(pos / 2));
        m.nextSide = pos % 2 === 1 ? "a" : "b";
      }
      matches.push(m);
    }
  }

  const draw: KnockoutDraw = { format: "KNOCKOUT", size, rounds, matches };
  for (const m of matches.filter((m) => m.round === 1)) resolveByes(draw, m);
  return draw;
}

function resolveByes(draw: KnockoutDraw, m: Match): void {
  const aBye = m.a.kind === "BYE";
  const bBye = m.b.kind === "BYE";
  if (!aBye && !bBye) return;
  m.status = "BYE";
  const other = aBye ? m.b : m.a;
  if (other.kind === "ENTRANT") {
    m.winnerId = other.entrantId;
    advance(draw, m, { kind: "ENTRANT", entrantId: other.entrantId });
  } else if (aBye && bBye) {
    advance(draw, m, { kind: "BYE" });
  } else if (other.kind === "TBD" && other.label) {
    // Mixed format: a labelled qualifier ("A1") with a bye shows in the next round already.
    advance(draw, m, { kind: "TBD", label: other.label });
  }
}

function advance(draw: KnockoutDraw, m: Match, slot: Slot): void {
  if (!m.nextMatchId || !m.nextSide) return;
  const next = draw.matches.find((x) => x.id === m.nextMatchId);
  if (!next) return;
  next[m.nextSide] = slot;
  resolveByes(draw, next);
}

export interface ResultInput {
  winnerId: string;
  sets?: SetScore[];
  status?: "COMPLETED" | "WALKOVER" | "RETIRED" | "DEFAULT";
}

/**
 * Record a knockout result and move the winner into the next round.
 * Returns a new draw object; the input is not mutated.
 */
export function recordKnockoutResult(
  draw: KnockoutDraw,
  matchId: string,
  result: ResultInput,
): KnockoutDraw {
  const copy: KnockoutDraw = structuredClone(draw);
  const m = copy.matches.find((x) => x.id === matchId);
  if (!m) throw new Error(`No match ${matchId}`);
  const players = [m.a, m.b]
    .filter((s): s is Extract<Slot, { kind: "ENTRANT" }> => s.kind === "ENTRANT")
    .map((s) => s.entrantId);
  if (players.length !== 2) throw new Error(`Match ${matchId} does not have two players yet`);
  if (!players.includes(result.winnerId)) {
    throw new Error(`${result.winnerId} is not playing in match ${matchId}`);
  }
  if (m.nextMatchId) {
    const next = copy.matches.find((x) => x.id === m.nextMatchId);
    if (next && next.status !== "PENDING" && next.status !== "BYE") {
      throw new Error(`Cannot change ${matchId}: the next match already has a result`);
    }
  }
  m.status = result.status ?? "COMPLETED";
  m.winnerId = result.winnerId;
  m.sets = m.status === "WALKOVER" ? undefined : result.sets;
  advance(copy, m, { kind: "ENTRANT", entrantId: result.winnerId });
  return copy;
}

/** Matches the Prisma FinishRound enum used by the ranking points table. */
export type Finish =
  | "WINNER"
  | "RUNNER_UP"
  | "SEMI_FINAL"
  | "QUARTER_FINAL"
  | "ROUND_OF_16"
  | "ROUND_OF_32"
  | "ROUND_OF_64"
  | "ROUND_OF_128"
  | "QUALIFYING";

const FINISH_BY_PLAYERS_LEFT: Record<number, Finish> = {
  2: "RUNNER_UP",
  4: "SEMI_FINAL",
  8: "QUARTER_FINAL",
  16: "ROUND_OF_16",
  32: "ROUND_OF_32",
  64: "ROUND_OF_64",
  128: "ROUND_OF_128",
};

/** The finish for losing in a given round of a bracket with `rounds` rounds. */
export function finishForLossInRound(round: number, rounds: number): Finish {
  const left = 2 ** (rounds - round + 1);
  return FINISH_BY_PLAYERS_LEFT[Math.min(left, 128)];
}

/**
 * How far each entrant got, for the ranking points engine. A player who
 * lost after a bye is credited with the round they lost in. Entrants
 * still in the draw are omitted. Losers of the qualifying round (round 0)
 * get QUALIFYING (0 points, history only).
 */
export function knockoutFinishes(draw: KnockoutDraw): Map<string, Finish> {
  const out = new Map<string, Finish>();
  for (const m of draw.matches) {
    if (m.status === "PENDING" || m.status === "BYE" || !m.winnerId) continue;
    for (const s of [m.a, m.b]) {
      if (s.kind === "ENTRANT" && s.entrantId !== m.winnerId) {
        out.set(s.entrantId, m.round === 0 ? "QUALIFYING" : finishForLossInRound(m.round, draw.rounds));
      }
    }
    if (m.round === draw.rounds) out.set(m.winnerId, "WINNER");
  }
  return out;
}
