import { describe, expect, it } from "vitest";
import { isEligibleForCategory } from "@/lib/age-groups";
import { standardCategories } from "@/lib/categories";
import { externalRankingProblem, externalRankingSchema, systemsFor } from "@/lib/external-rankings";

const cat = (code: string) => standardCategories().find((c) => c.code === code)!;
const base = { dateOfBirth: new Date("1994-02-17"), gender: "MALE" as const };
const wc = (division: "OPEN" | "QUAD", status: "PENDING" | "CONFIRMED" = "CONFIRMED") => ({
  ...base,
  wheelchair: true,
  wheelchairDivision: division,
  wheelchairStatus: status,
});

describe("wheelchair eligibility", () => {
  it("needs a confirmed wheelchair classification", () => {
    expect(isEligibleForCategory(base, cat("WCMS"), 2026)).toBe(false);
    expect(isEligibleForCategory(wc("OPEN", "PENDING"), cat("WCMS"), 2026)).toBe(false);
    expect(isEligibleForCategory(wc("OPEN"), cat("WCMS"), 2026)).toBe(true);
  });
  it("keeps Quad for Quad players; Quad players may also play Men's/Women's", () => {
    expect(isEligibleForCategory(wc("OPEN"), cat("WCQS"), 2026)).toBe(false);
    expect(isEligibleForCategory(wc("QUAD"), cat("WCQS"), 2026)).toBe(true);
    expect(isEligibleForCategory({ ...wc("QUAD"), gender: "FEMALE" }, cat("WCQD"), 2026)).toBe(true);
    expect(isEligibleForCategory(wc("QUAD"), cat("WCMS"), 2026)).toBe(true);
  });
  it("applies the U18 rule to junior wheelchair", () => {
    const junior = { ...wc("OPEN"), dateOfBirth: new Date("2009-05-01") }; // 17 in 2026
    expect(isEligibleForCategory(junior, cat("WCBS18"), 2026)).toBe(true);
    expect(isEligibleForCategory(junior, cat("WCBS18"), 2028)).toBe(false);
  });
  it("adds 10 wheelchair categories", () => {
    expect(standardCategories().filter((c) => c.wheelchairDivision)).toHaveLength(10);
  });
});

describe("external rankings", () => {
  it("requires a CAT age group and drops it for other systems", () => {
    expect(externalRankingSchema.safeParse({ system: "CAT", rank: "5", asOf: "2026-11-30" }).success).toBe(false);
    // CAT has no U18 ranking.
    expect(
      externalRankingSchema.safeParse({ system: "CAT", ageGroup: "U18", rank: "5", asOf: "2026-11-30" }).success,
    ).toBe(false);
    const ok = externalRankingSchema.parse({ system: "CAT", ageGroup: "U14", rank: "5", asOf: "2026-11-30" });
    expect(ok).toMatchObject({ ageGroup: "U14", eventType: "SINGLES", rank: 5, points: null });
    const atp = externalRankingSchema.parse({ system: "ATP", ageGroup: "U14", rank: "900", points: "12", asOf: "2026-11-30" });
    expect(atp).toMatchObject({ ageGroup: "", points: 12 });
  });
  it("limits ATP to men, WTA to women, ITF Wheelchair to wheelchair players", () => {
    const man = { gender: "MALE" as const, wheelchair: false };
    expect(externalRankingProblem({ system: "WTA" }, man)).toMatch(/female/);
    expect(externalRankingProblem({ system: "ATP" }, man)).toBeNull();
    expect(systemsFor(man)).toEqual(["CAT", "WORLD_TENNIS_JUNIOR", "ATP"]);
    expect(systemsFor({ gender: "FEMALE", wheelchair: true })).toEqual(["CAT", "WORLD_TENNIS_JUNIOR", "WTA", "ITF_WHEELCHAIR"]);
  });
});
