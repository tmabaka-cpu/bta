import {
  bracketOrder,
  buildKnockoutFromLines,
  finishForLossInRound,
  knockoutFinishes,
  meetingRound,
  nextPowerOfTwo,
  type Finish,
} from "./knockout";
import { generateRoundRobin, groupStandings, isGroupComplete, type RoundRobinOptions } from "./roundRobin";
import type { Entrant, Group, KnockoutDraw, MixedDraw, Slot } from "./types";

export interface MixedOptions extends RoundRobinOptions {
  /** How many players from each group go through to the knockout. Default 2. */
  qualifiersPerGroup?: number;
}

/** Label used in the knockout before groups finish: "A1" = winner of group A. */
export const qualifierLabel = (groupName: string, place: number) => `${groupName}${place}`;

/**
 * Lay out group qualifiers on knockout lines. Group winners take the top
 * ranks in group order (A1 = rank 1, B1 = rank 2, ...), so A1 and B1 can
 * only meet in the final. Byes go to group winners first. Each lower
 * qualifier is placed where it would meet players from its own group as
 * late as possible.
 */
export function knockoutLayout(groupNames: string[], qualifiersPerGroup: number): (string | null)[] {
  const q = groupNames.length * qualifiersPerGroup;
  if (q < 2) throw new Error("The knockout stage needs at least 2 qualifiers");
  const size = nextPowerOfTwo(q);
  const order = bracketOrder(size);
  const lineOfRank = new Map(order.map((rank, line) => [rank, line]));
  const lines: (string | null | undefined)[] = new Array(size).fill(undefined);
  const groupOf: (string | undefined)[] = new Array(size).fill(undefined);

  // Winners on top ranks; byes on the ranks opposite them.
  groupNames.forEach((g, i) => {
    const line = lineOfRank.get(i + 1)!;
    lines[line] = qualifierLabel(g, 1);
    groupOf[line] = g;
  });
  for (let r = size; r > q; r--) lines[lineOfRank.get(r)!] = null;

  for (let place = 2; place <= qualifiersPerGroup; place++) {
    // Place lower qualifiers of later groups first so they get matched against earlier winners,
    // mirroring the usual A1 v B2, B1 v A2 pattern.
    for (const g of groupNames) {
      let best = -1;
      let bestScore = -1;
      for (let line = 0; line < size; line++) {
        if (lines[line] !== undefined) continue;
        let score = Infinity;
        for (let other = 0; other < size; other++) {
          if (groupOf[other] === g) score = Math.min(score, meetingRound(line, other));
        }
        // Prefer lines that meet own group latest; then the line with the highest rank number
        // (weakest seed position), so lower qualifiers face higher-placed ones.
        const rankHere = order[line];
        const composite = score * 1000 + rankHere;
        if (composite > bestScore) {
          bestScore = composite;
          best = line;
        }
      }
      lines[best] = qualifierLabel(g, place);
      groupOf[best] = g;
    }
  }
  return lines.map((x) => (x === undefined ? null : x));
}

export function generateMixed(entrants: Entrant[], options: MixedOptions = {}): MixedDraw {
  const qualifiersPerGroup = options.qualifiersPerGroup ?? 2;
  const rr = generateRoundRobin(entrants, options, "MX");
  for (const g of rr.groups) {
    if (g.entrantIds.length < qualifiersPerGroup) {
      throw new Error(`Group ${g.name} has fewer players than qualifiers per group`);
    }
  }
  const layout = knockoutLayout(
    rr.groups.map((g) => g.name),
    qualifiersPerGroup,
  );
  const lines: Slot[] = layout.map((label) => (label === null ? { kind: "BYE" } : { kind: "TBD", label }));
  const knockout = buildKnockoutFromLines(lines, "MX-KO");
  return { format: "MIXED", groups: rr.groups, qualifiersPerGroup, knockout };
}

/**
 * Once every group is finished, put the qualifiers into the knockout slots
 * labelled "A1", "B2", etc. Byes are then advanced automatically.
 */
export function fillKnockoutFromGroups(draw: MixedDraw): MixedDraw {
  const unfinished = draw.groups.filter((g) => !isGroupComplete(g));
  if (unfinished.length) {
    throw new Error(`Groups not finished: ${unfinished.map((g) => g.name).join(", ")}`);
  }
  const placeOf = new Map<string, string>();
  for (const g of draw.groups as Group[]) {
    for (const s of groupStandings(g)) placeOf.set(qualifierLabel(g.name, s.position), s.entrantId);
  }
  const firstRound = draw.knockout.matches.filter((m) => m.round === 1);
  const lines: Slot[] = firstRound.flatMap((m) => [m.a, m.b]);
  const filled: Slot[] = lines.map((s) => {
    if (s.kind === "TBD" && s.label) {
      const id = placeOf.get(s.label);
      if (!id) throw new Error(`No player for ${s.label}`);
      return { kind: "ENTRANT", entrantId: id };
    }
    // Byes advanced earlier have been carried into round 2; rebuild from lines.
    return s.kind === "ENTRANT" ? s : { kind: "BYE" };
  });
  const knockout: KnockoutDraw = buildKnockoutFromLines(filled, "MX-KO");
  return { ...structuredClone(draw), knockout };
}

export interface FinishRecord {
  finish: Finish;
  /** Round robin and mixed: final position in the group. */
  groupPosition?: number;
  /** Matches won in the group stage (for the per-group-win bonus). */
  groupWins?: number;
}

const POSITION_FINISH: Finish[] = ["WINNER", "RUNNER_UP", "SEMI_FINAL", "SEMI_FINAL", "QUARTER_FINAL", "QUARTER_FINAL", "QUARTER_FINAL", "QUARTER_FINAL"];

/**
 * Round robin finishes: with one group, 1st = WINNER, 2nd = RUNNER_UP,
 * 3rd-4th = SEMI_FINAL, 5th-8th = QUARTER_FINAL, lower = ROUND_OF_16.
 * With several groups (no knockout), overall places are counted across
 * groups: all group winners share the best finish available to them, etc.
 * Only call once every group is finished.
 */
export function roundRobinFinishes(groups: Group[]): Map<string, FinishRecord> {
  const out = new Map<string, FinishRecord>();
  const n = groups.length;
  for (const g of groups) {
    for (const s of groupStandings(g)) {
      // Overall place band for this group position: positions 1..n share places 1..n, and so on.
      const bestOverallPlace = (s.position - 1) * n + 1;
      const finish = n === 1 ? (POSITION_FINISH[s.position - 1] ?? "ROUND_OF_16") : (POSITION_FINISH[bestOverallPlace - 1] ?? "ROUND_OF_16");
      out.set(s.entrantId, { finish, groupPosition: s.position, groupWins: s.won });
    }
  }
  return out;
}

/**
 * Mixed format finishes: knockout players get their knockout finish;
 * players who went out in the groups get the round before the knockout's
 * first round (e.g. ROUND_OF_16 when the knockout starts at the
 * quarter-finals). Everyone also gets their group position and group wins.
 */
export function mixedFinishes(draw: MixedDraw): Map<string, FinishRecord> {
  const out = new Map<string, FinishRecord>();
  const ko = knockoutFinishes(draw.knockout);
  const groupExit = finishForLossInRound(0, draw.knockout.rounds);
  for (const g of draw.groups) {
    for (const s of groupStandings(g)) {
      const qualified = s.position <= draw.qualifiersPerGroup;
      const finish = qualified ? ko.get(s.entrantId) : groupExit;
      if (finish) out.set(s.entrantId, { finish, groupPosition: s.position, groupWins: s.won });
    }
  }
  return out;
}
