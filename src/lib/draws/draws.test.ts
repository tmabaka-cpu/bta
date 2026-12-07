import { describe, expect, it } from "vitest";
import {
  bracketOrder,
  fillKnockoutFromGroups,
  generateKnockout,
  generateMixed,
  generateRoundRobin,
  groupStandings,
  knockoutFinishes,
  knockoutLayout,
  allowedFormats,
  formatProblem,
  knockoutDrawSize,
  seedCount,
  seedsForDrawSize,
  mixedFinishes,
  roundRobinFinishes,
  recordGroupResult,
  recordKnockoutResult,
  roundRobinSchedule,
  type Entrant,
  type Group,
  type KnockoutDraw,
} from "./index";

const players = (n: number, seeds = 0): Entrant[] =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, seed: i < seeds ? i + 1 : undefined }));

const firstRoundIds = (d: KnockoutDraw) =>
  d.matches.filter((m) => m.round === 1).flatMap((m) => [m.a, m.b]);

describe("bracketOrder", () => {
  it("keeps 1 and 2 in opposite halves", () => {
    expect(bracketOrder(8)).toEqual([1, 8, 5, 4, 3, 6, 7, 2]);
  });
});

describe("knockout", () => {
  it("builds a full 8 draw with 7 matches", () => {
    const d = generateKnockout(players(8, 2), { randomSeed: 1 });
    expect(d.size).toBe(8);
    expect(d.matches).toHaveLength(7);
    const lines = firstRoundIds(d);
    expect(lines[0]).toEqual({ kind: "ENTRANT", entrantId: "P1" });
    expect(lines[7]).toEqual({ kind: "ENTRANT", entrantId: "P2" });
  });

  it("gives byes to the top seeds and advances them", () => {
    const d = generateKnockout(players(13, 4), { randomSeed: 7 });
    expect(d.size).toBe(16);
    const byeMatches = d.matches.filter((m) => m.round === 1 && m.status === "BYE");
    expect(byeMatches).toHaveLength(3);
    const byeWinners = byeMatches.map((m) => m.winnerId).sort();
    expect(byeWinners).toEqual(["P1", "P2", "P3"]);
    // every entrant appears exactly once
    const ids = firstRoundIds(d).flatMap((s) => (s.kind === "ENTRANT" ? [s.entrantId] : []));
    expect(new Set(ids).size).toBe(13);
    // P1 already in round 2
    const r2 = d.matches.filter((m) => m.round === 2).flatMap((m) => [m.a, m.b]);
    expect(r2).toContainEqual({ kind: "ENTRANT", entrantId: "P1" });
  });

  it("is reproducible from the random seed", () => {
    expect(generateKnockout(players(20, 4), { randomSeed: 42 })).toEqual(
      generateKnockout(players(20, 4), { randomSeed: 42 }),
    );
  });

  it("rejects seeds with gaps", () => {
    expect(() => generateKnockout([{ id: "a", seed: 1 }, { id: "b", seed: 3 }])).toThrow(/Seeds/);
  });

  const aOf = (d: KnockoutDraw, id: string) => {
    const s = d.matches.find((m) => m.id === id)!;
    return [(s.a as { entrantId: string }).entrantId, (s.b as { entrantId: string }).entrantId];
  };

  it("advances winners to the final and reports finishes", () => {
    let d = generateKnockout(players(4, 2), { randomSeed: 1 });
    const [p1, x] = aOf(d, "KO-R1-M1");
    const [y, p2] = aOf(d, "KO-R1-M2");
    expect([p1, p2]).toEqual(["P1", "P2"]);
    d = recordKnockoutResult(d, "KO-R1-M1", { winnerId: p1 });
    d = recordKnockoutResult(d, "KO-R1-M2", { winnerId: y });
    expect(aOf(d, "KO-R2-M1")).toEqual([p1, y]);
    d = recordKnockoutResult(d, "KO-R2-M1", { winnerId: y, sets: [{ a: 4, b: 6 }, { a: 3, b: 6 }] });
    const f = knockoutFinishes(d);
    expect(f.get(y)).toBe("WINNER");
    expect(f.get(p1)).toBe("RUNNER_UP");
    expect(f.get(x)).toBe("SEMI_FINAL");
    expect(f.get(p2)).toBe("SEMI_FINAL");
  });

  it("refuses to change a result once the next round is played", () => {
    let d = generateKnockout(players(4, 2), { randomSeed: 1 });
    const [, x] = aOf(d, "KO-R1-M1");
    d = recordKnockoutResult(d, "KO-R1-M1", { winnerId: "P1" });
    d = recordKnockoutResult(d, "KO-R1-M2", { winnerId: "P2" });
    d = recordKnockoutResult(d, "KO-R2-M1", { winnerId: "P2" });
    expect(() => recordKnockoutResult(d, "KO-R1-M1", { winnerId: x })).toThrow(/next match/);
  });

  it("rejects more seeds than half the draw", () => {
    expect(() => generateKnockout(players(4, 3))).toThrow(/Too many seeds/);
  });
});

describe("round robin", () => {
  it("schedules everyone against everyone once, never twice in a round", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const rounds = roundRobinSchedule(ids);
    expect(rounds).toHaveLength(5);
    const pairs = rounds.flat().map((p) => [...p].sort().join("-"));
    expect(new Set(pairs).size).toBe(10);
    for (const r of rounds) {
      const seen = r.flat();
      expect(new Set(seen).size).toBe(seen.length);
    }
  });

  it("spreads seeds across groups and keeps sizes balanced", () => {
    const d = generateRoundRobin(players(14, 4), { groupCount: 4, randomSeed: 3 });
    expect(d.groups.map((g) => g.entrantIds.length).sort()).toEqual([3, 3, 4, 4]);
    expect(d.groups.map((g) => g.entrantIds[0])).toEqual(["P1", "P2", "P3", "P4"]);
  });

  it("ranks by wins, then head-to-head for two level", () => {
    let g: Group = generateRoundRobin(players(3), { randomSeed: 1 }).groups[0];
    const play = (x: string, y: string) =>
      g.matches.find(
        (m) =>
          m.a.kind === "ENTRANT" &&
          m.b.kind === "ENTRANT" &&
          [m.a.entrantId, m.b.entrantId].sort().join() === [x, y].sort().join(),
      )!.id;
    g = recordGroupResult(g, play("P1", "P2"), { winnerId: "P1" });
    g = recordGroupResult(g, play("P2", "P3"), { winnerId: "P2" });
    g = recordGroupResult(g, play("P1", "P3"), { winnerId: "P1" });
    expect(groupStandings(g).map((s) => s.entrantId)).toEqual(["P1", "P2", "P3"]);
  });

  it("separates a three-way tie on set percentage", () => {
    let g: Group = generateRoundRobin(players(3), { randomSeed: 1 }).groups[0];
    const id = (x: string, y: string) =>
      g.matches.find((m) => {
        const ids = [m.a, m.b].map((s) => (s.kind === "ENTRANT" ? s.entrantId : ""));
        return ids.includes(x) && ids.includes(y);
      })!;
    const res = (x: string, y: string, winner: string, setsWinner: number, setsLoser: number) => {
      const m = id(x, y);
      const aIsWinner = m.a.kind === "ENTRANT" && m.a.entrantId === winner;
      const sets = [] as { a: number; b: number }[];
      for (let i = 0; i < setsWinner; i++) sets.push(aIsWinner ? { a: 6, b: 2 } : { a: 2, b: 6 });
      for (let i = 0; i < setsLoser; i++) sets.push(aIsWinner ? { a: 2, b: 6 } : { a: 6, b: 2 });
      g = recordGroupResult(g, m.id, { winnerId: winner, sets });
    };
    res("P1", "P2", "P1", 2, 1); // P1 2-1
    res("P2", "P3", "P2", 2, 0); // P2 2-0
    res("P3", "P1", "P3", 2, 0); // P3 2-0
    // sets: P1 2-3 (.4), P2 3-2 (.6), P3 2-2 (.5)
    expect(groupStandings(g).map((s) => s.entrantId)).toEqual(["P2", "P3", "P1"]);
  });
});

describe("mixed", () => {
  it("crosses group winners and runners-up", () => {
    expect(knockoutLayout(["A", "B"], 2)).toEqual(["A1", "B2", "A2", "B1"]);
  });

  it("keeps same-group qualifiers apart in a 4-group draw", () => {
    const lines = knockoutLayout(["A", "B", "C", "D"], 2);
    expect(lines).toHaveLength(8);
    const half = (label: string) => (lines.indexOf(label) < 4 ? "top" : "bottom");
    for (const g of ["A", "B", "C", "D"]) expect(half(`${g}1`)).not.toBe(half(`${g}2`));
  });

  it("gives byes to group winners when qualifiers are not a power of two", () => {
    const lines = knockoutLayout(["A", "B", "C"], 2);
    expect(lines.filter((x) => x === null)).toHaveLength(2);
    // byes sit opposite A1 and B1
    expect(lines[lines.indexOf("A1") ^ 1]).toBeNull();
    expect(lines[lines.indexOf("B1") ^ 1]).toBeNull();
    const d = generateMixed(players(9), { groupCount: 3, randomSeed: 1 });
    const r2 = d.knockout.matches.filter((m) => m.round === 2).flatMap((m) => [m.a, m.b]);
    expect(r2.filter((s) => s.kind === "TBD" && s.label).map((s) => (s as { label: string }).label).sort()).toEqual(["A1", "B1"]);
  });

  it("fills the knockout from finished groups", () => {
    let d = generateMixed(players(8, 2), { groupCount: 2, qualifiersPerGroup: 2, randomSeed: 5 });
    d = {
      ...d,
      groups: d.groups.map((g) => {
        // lower entry index always wins
        let out = g;
        for (const m of g.matches) {
          const a = (m.a as { entrantId: string }).entrantId;
          const b = (m.b as { entrantId: string }).entrantId;
          const winner = g.entrantIds.indexOf(a) < g.entrantIds.indexOf(b) ? a : b;
          out = recordGroupResult(out, m.id, { winnerId: winner });
        }
        return out;
      }),
    };
    const filled = fillKnockoutFromGroups(d);
    const r1 = filled.knockout.matches.filter((m) => m.round === 1);
    const A = d.groups[0].entrantIds;
    const B = d.groups[1].entrantIds;
    expect(r1[0].a).toEqual({ kind: "ENTRANT", entrantId: A[0] });
    expect(r1[0].b).toEqual({ kind: "ENTRANT", entrantId: B[1] });
    expect(r1[1].a).toEqual({ kind: "ENTRANT", entrantId: A[1] });
    expect(r1[1].b).toEqual({ kind: "ENTRANT", entrantId: B[0] });
  });

  it("refuses to fill before groups finish", () => {
    const d = generateMixed(players(8), { groupCount: 2, randomSeed: 5 });
    expect(() => fillKnockoutFromGroups(d)).toThrow(/not finished/);
  });
});

const playGroup = (g: Group) => {
  // earlier entry always wins
  let out = g;
  for (const m of g.matches) {
    const a = (m.a as { entrantId: string }).entrantId;
    const b = (m.b as { entrantId: string }).entrantId;
    out = recordGroupResult(out, m.id, { winnerId: g.entrantIds.indexOf(a) < g.entrantIds.indexOf(b) ? a : b });
  }
  return out;
};

describe("finishes for ranking points", () => {
  it("maps round robin positions to stages", () => {
    const g = playGroup(generateRoundRobin(players(5), { randomSeed: 2 }).groups[0]);
    const f = roundRobinFinishes([g]);
    expect(g.entrantIds.map((id) => f.get(id)!.finish)).toEqual([
      "WINNER",
      "RUNNER_UP",
      "SEMI_FINAL",
      "SEMI_FINAL",
      "QUARTER_FINAL",
    ]);
    expect(f.get(g.entrantIds[0])).toMatchObject({ groupPosition: 1, groupWins: 4 });
  });

  it("gives group exits in a mixed draw the round before the knockout", () => {
    let d = generateMixed(players(12, 4), { groupCount: 4, qualifiersPerGroup: 2, randomSeed: 9 });
    d = { ...d, groups: d.groups.map(playGroup) };
    d = fillKnockoutFromGroups(d);
    const f = mixedFinishes(d);
    const third = d.groups[0].entrantIds[2];
    expect(f.get(third)).toMatchObject({ finish: "ROUND_OF_16", groupPosition: 3, groupWins: 0 });
    // qualifiers have no finish until they lose in the knockout
    expect(f.has(d.groups[0].entrantIds[0])).toBe(false);
  });
});

describe("BTA draw rules", () => {
  it("picks draw sizes 16/32/64/128 and a quarter of the draw as seeds", () => {
    expect([9, 16, 17, 32, 33, 64, 65, 128, 129, 200].map(knockoutDrawSize)).toEqual([
      16, 16, 32, 32, 64, 64, 128, 128, 128, 128,
    ]);
    expect([16, 32, 64, 128].map(seedsForDrawSize)).toEqual([4, 8, 16, 32]);
    expect(seedCount("KNOCKOUT", 20)).toBe(8);
    expect(seedCount("MIXED", 12, 3)).toBe(3);
  });

  it("allows knockout from 9 entries and groups up to 16", () => {
    expect(allowedFormats(8)).toEqual(["ROUND_ROBIN", "MIXED"]);
    expect(allowedFormats(12)).toEqual(["KNOCKOUT", "ROUND_ROBIN", "MIXED"]);
    expect(allowedFormats(17)).toEqual(["KNOCKOUT"]);
    expect(formatProblem("KNOCKOUT", 8)).toMatch(/at least 9/);
    expect(formatProblem("ROUND_ROBIN", 17)).toMatch(/up to 16/);
  });

  it("uses a 16 draw with byes for 9 entries", () => {
    const d = generateKnockout(players(9, 4), { drawSize: knockoutDrawSize(9), randomSeed: 1 });
    expect(d.size).toBe(16);
    expect(d.matches.filter((m) => m.round === 1 && m.status === "BYE")).toHaveLength(7);
  });

  it("adds a qualifying round above 128, never for seeds", () => {
    const d = generateKnockout(players(131, 32), { drawSize: knockoutDrawSize(131), randomSeed: 4 });
    expect(d.size).toBe(128);
    const q = d.matches.filter((m) => m.round === 0);
    expect(q).toHaveLength(3);
    const qPlayers = q.flatMap((m) => [m.a, m.b]).map((s) => (s as { entrantId: string }).entrantId);
    expect(qPlayers.every((id) => Number(id.slice(1)) > 32)).toBe(true);
    // every entrant appears once: 125 directly in round 1, 6 in qualifying
    const r1 = d.matches.filter((m) => m.round === 1).flatMap((m) => [m.a, m.b]);
    expect(r1.filter((s) => s.kind === "ENTRANT")).toHaveLength(125);
    expect(r1.filter((s) => s.kind === "TBD")).toHaveLength(3);
    // the qualifier winner moves into round 1
    const after = recordKnockoutResult(d, q[0].id, { winnerId: qPlayers[0] });
    const target = after.matches.find((m) => m.id === q[0].nextMatchId)!;
    expect(target[q[0].nextSide!]).toEqual({ kind: "ENTRANT", entrantId: qPlayers[0] });
    expect(knockoutFinishes(after).get(qPlayers[1])).toBe("QUALIFYING");
  });
});
