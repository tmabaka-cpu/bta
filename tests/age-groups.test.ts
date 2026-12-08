import { describe, expect, it } from "vitest";
import { competitionAge, effectiveAgeGroupLabel, isEligibleForCategory } from "@/lib/age-groups";
import { standardCategories, veteransCategoriesFor } from "@/lib/categories";

const boy = (dob: string) => ({ dateOfBirth: new Date(dob), gender: "MALE" as const });
const cat = (code: string) => standardCategories().find((c) => c.code === code)!;

describe("competition age", () => {
  it("is the age turned on the birthday in the calendar year", () => {
    expect(competitionAge(new Date("2012-12-31"), 2026)).toBe(14);
    expect(competitionAge(new Date("2012-01-01"), 2026)).toBe(14);
    expect(competitionAge(new Date("2012-12-31"), 2027)).toBe(15);
  });
  it("gives the youngest even junior group", () => {
    expect(effectiveAgeGroupLabel(9)).toBe("U10");
    expect(effectiveAgeGroupLabel(13)).toBe("U14");
    expect(effectiveAgeGroupLabel(14)).toBe("U14");
    expect(effectiveAgeGroupLabel(15)).toBe("U16");
    expect(effectiveAgeGroupLabel(19)).toBe("Open");
  });
});

describe("eligibility", () => {
  const p = boy("2012-08-01"); // 14 in 2026, 15 in 2027
  it("allows own group and older groups, plus Open", () => {
    for (const code of ["BS14", "BS16", "BS18", "MS", "BD14", "MD"]) {
      expect(isEligibleForCategory(p, cat(code), 2026)).toBe(true);
    }
    expect(isEligibleForCategory(p, cat("BS12"), 2026)).toBe(false);
  });
  it("drops the outgrown group on 1 January", () => {
    expect(isEligibleForCategory(p, cat("BS14"), 2027)).toBe(false);
    expect(isEligibleForCategory(p, cat("BS16"), 2027)).toBe(true);
  });
  it("checks gender", () => {
    expect(isEligibleForCategory(p, cat("GS14"), 2026)).toBe(false);
  });
  it("applies veterans band ages, including closed bands", () => {
    const band = { id: "b", name: "35-44", minAge: 35, maxAge: 44, includeMen: true, includeWomen: false, active: true };
    const [vms] = veteransCategoriesFor(band, "35-44");
    expect(vms.code).toBe("V35-44MS");
    expect(vms.name).toBe("Veterans 35-44 Men's Singles");
    expect(isEligibleForCategory(boy("1990-01-01"), vms, 2026)).toBe(true); // 36
    expect(isEligibleForCategory(boy("1995-01-01"), vms, 2026)).toBe(false); // 31
    expect(isEligibleForCategory(boy("1980-01-01"), vms, 2026)).toBe(false); // 46
    const women = veteransCategoriesFor(band, "35-44").filter((c) => c.gender === "FEMALE");
    expect(women.every((c) => !c.active)).toBe(true);
  });
});

describe("standard categories", () => {
  it("has singles and doubles for every junior group and Open", () => {
    const codes = standardCategories().map((c) => c.code);
    expect(codes.filter((c) => !c.startsWith("WC"))).toHaveLength(24);
    expect(codes).toEqual(expect.arrayContaining(["BS10", "GD18", "MS", "WD"]));
    expect(cat("GD12").name).toBe("Girls U12 Doubles");
    expect(cat("WS").name).toBe("Women's Open Singles");
  });
});
