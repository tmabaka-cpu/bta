import { describe, expect, it } from "vitest";
import { computeRanking, flagPlayerEntries, type PointEntry } from "@/lib/rankings/compute";

const asOf = new Date("2026-12-01");
const e = (playerId: string, t: string, date: string, points: number): PointEntry => ({
  playerId,
  tournamentId: t,
  tournamentEndDate: new Date(date),
  points,
});

describe("rankings", () => {
  it("counts only the best 6 within 52 weeks", () => {
    const entries = [
      ...[10, 20, 30, 40, 50, 60, 70].map((p, i) => e("a", `t${i}`, "2026-06-01", p)),
      e("a", "old", "2025-11-01", 999),
    ];
    const flagged = flagPlayerEntries(entries, asOf);
    expect(flagged.filter((x) => x.counted).map((x) => x.points).sort((x, y) => x - y)).toEqual([20, 30, 40, 50, 60, 70]);
    expect(flagged.find((x) => x.tournamentId === "old")!.expired).toBe(true);
    expect(computeRanking(entries, asOf)[0].totalPoints).toBe(270);
  });

  it("breaks ties on fewer tournaments, then best single result, else shares rank", () => {
    const rows = computeRanking(
      [
        e("a", "1", "2026-06-01", 100),
        e("a", "2", "2026-07-01", 100),
        e("b", "1", "2026-06-01", 200), // same total, fewer tournaments
        e("c", "1", "2026-06-01", 150),
        e("c", "2", "2026-07-01", 50), // same total and count as a, better single
        e("d", "1", "2026-06-01", 10),
        e("f", "1", "2026-06-01", 10), // identical to d
      ],
      asOf,
    );
    expect(rows.map((r) => [r.playerId, r.rank])).toEqual([
      ["b", 1],
      ["c", 2],
      ["a", 3],
      ["d", 4],
      ["f", 4],
    ]);
  });

  it("ignores future-dated results", () => {
    expect(computeRanking([e("a", "1", "2027-01-01", 100)], asOf)).toEqual([]);
  });
});

describe("ranking exclusions", () => {
  it("never counts zero-point (grade D) or aged-out entries", () => {
    const entries: PointEntry[] = [
      e("a", "d", "2026-06-01", 0),
      { ...e("b", "1", "2026-06-01", 100), agedOut: true },
      e("c", "1", "2026-06-01", 50),
    ];
    expect(computeRanking(entries, asOf).map((r) => r.playerId)).toEqual(["c"]);
    const [flag] = flagPlayerEntries([{ ...e("b", "1", "2026-06-01", 100), agedOut: true }], asOf);
    expect(flag).toMatchObject({ counted: false, agedOut: true });
  });
});

describe("qualifying losers", () => {
  it("are not counted as tournaments played in tie-breaks", () => {
    // a and b both have 100 counted points from one event; a also lost in qualifying (0 points).
    const rows = computeRanking(
      [e("a", "1", "2026-06-01", 100), e("a", "q", "2026-07-01", 0), e("b", "1", "2026-06-01", 100)],
      asOf,
    );
    expect(rows.map((r) => [r.playerId, r.rank, r.countedTournaments])).toEqual([
      ["a", 1, 1],
      ["b", 1, 1],
    ]);
  });
});
