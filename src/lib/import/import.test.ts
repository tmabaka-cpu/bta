import { describe, expect, it } from "vitest";
import writeExcelFile from "write-excel-file/node";
import { matchImport, normalizeRows, parseDate, type CategoryRules, type MasterPlayer, type MatchOptions } from "./index";
import { playerListTemplate, readPlayerList } from "./parse";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

const masters: MasterPlayer[] = [
  { id: "1", code: "BTA00001", firstName: "Kagiso", lastName: "Molefe", gender: "MALE", dateOfBirth: d("2012-03-25"), idType: "BIRTH_CERTIFICATE", idNumber: "BC12345", clubName: "Gaborone Tennis Club", status: "ACTIVE" },
  { id: "2", code: "BTA00002", firstName: "Neo", middleName: "Tumelo", lastName: "Kgosi", gender: "MALE", dateOfBirth: d("2012-07-01"), idType: "OMANG", idNumber: "456712345", clubName: "Francistown TC", status: "ACTIVE" },
  { id: "3", code: "BTA00003", firstName: "Lesego", lastName: "Seretse", gender: "FEMALE", dateOfBirth: d("2012-01-10"), idType: "OMANG", idNumber: "998877665", clubName: null, status: "ACTIVE" },
  { id: "4", code: "BTA00004", firstName: "Thato", lastName: "Mmusi", gender: "MALE", dateOfBirth: d("2008-05-05"), idType: "OMANG", idNumber: "111222333", clubName: "Maun TC", status: "SUSPENDED" },
];

const boysU14: CategoryRules = { code: "BU14", name: "Boys Under 14", gender: "MALE", maxAge: 14 };
const opts: MatchOptions = { eligibilityDate: d("2026-12-12") };

const run = (records: Record<string, unknown>[], cat = boysU14, o: MatchOptions = opts) =>
  matchImport(normalizeRows(records), masters, cat, o);

const codes = (r: ReturnType<typeof run>["results"][number]) => r.flags.map((f) => f.code);

describe("parseDate", () => {
  it("reads common formats day-first", () => {
    expect(parseDate("25/03/2012")?.toISOString().slice(0, 10)).toBe("2012-03-25");
    expect(parseDate("2012-03-25")?.toISOString().slice(0, 10)).toBe("2012-03-25");
    expect(parseDate("25 Mar 2012")?.toISOString().slice(0, 10)).toBe("2012-03-25");
    expect(parseDate(40993)?.toISOString().slice(0, 10)).toBe("2012-03-25");
    expect(parseDate("31/02/2012")).toBeUndefined();
  });
});

describe("matchImport", () => {
  it("matches a clean row by code", () => {
    const r = run([{ "BTA Code": "bta00001", "First Name": "Kagiso", Surname: "Molefe", DOB: "25/03/2012", Gender: "M" }]);
    expect(r.results[0].status).toBe("OK");
    expect(r.results[0].matchedBy).toBe("CODE");
  });

  it("matches by ID number with spaces, and by name + DOB in surname-first order", () => {
    const r = run([
      { "Omang No": "4567 12345", Name: "Neo Kgosi" },
      { Name: "Molefe Kagiso", "Date of Birth": "2012-03-25" },
    ]);
    expect(r.results[0].matchedBy).toBe("ID_NUMBER");
    expect(r.results[0].status).toBe("OK");
    expect(r.results[1].matchedBy).toBe("NAME_AND_DOB");
    expect(r.results[1].player?.code).toBe("BTA00001");
  });

  it("flags field differences against the master file", () => {
    const r = run([{ Code: "BTA00001", Name: "Kagiso Molefe", DOB: "26/03/2012", Club: "Lobatse TC" }]);
    expect(r.results[0].status).toBe("REVIEW");
    expect(codes(r.results[0])).toEqual(["DOB_MISMATCH", "CLUB_MISMATCH"]);
    expect(r.results[0].flags[0]).toMatchObject({ importValue: "2012-03-26", systemValue: "2012-03-25" });
  });

  it("ignores word order and a missing middle name, but flags any spelling difference", () => {
    const ok = run([{ Code: "BTA00002", Name: "KGOSI, Neo" }]);
    expect(codes(ok.results[0])).toEqual([]);
    const typo = run([{ Code: "BTA00002", Name: "Neo Kgosie" }]);
    expect(codes(typo.results[0])).toEqual(["NAME_MISMATCH"]);
    const bad = run([{ Code: "BTA00002", Name: "Mpho Dintwe" }]);
    expect(codes(bad.results[0])).toEqual(["NAME_MISMATCH"]);
  });

  it("blocks unknown players and suggests close names", () => {
    const r = run([{ Name: "Kagiso Molefi", DOB: "2013-01-01" }]);
    expect(r.results[0].status).toBe("BLOCKED");
    expect(codes(r.results[0])).toEqual(["NOT_IN_MASTER"]);
    expect(r.results[0].suggestions[0].player.code).toBe("BTA00001");
  });

  it("blocks a code that does not exist", () => {
    const r = run([{ Code: "BTA09999", Name: "Someone New" }]);
    expect(codes(r.results[0])).toEqual(["CODE_NOT_FOUND"]);
    expect(r.results[0].status).toBe("BLOCKED");
  });

  it("blocks when code and ID point at different players", () => {
    const r = run([{ Code: "BTA00001", "ID Number": "456712345" }]);
    expect(codes(r.results[0])).toContain("CODE_ID_CONFLICT");
  });

  it("checks category gender, age, status and duplicates", () => {
    const r = run([
      { Code: "BTA00003" }, // girl in boys event
      { Code: "BTA00004" }, // suspended and over age
      { Code: "BTA00001" },
      { Code: "BTA00001" },
    ]);
    expect(codes(r.results[0])).toEqual(["WRONG_GENDER_FOR_CATEGORY"]);
    expect(codes(r.results[1])).toEqual(["PLAYER_SUSPENDED", "OVER_AGE_FOR_CATEGORY"]);
    expect(r.results[2].status).toBe("OK");
    expect(codes(r.results[3])).toEqual(["DUPLICATE_IN_FILE"]);
    expect(r.summary).toEqual({ total: 4, ok: 1, review: 0, blocked: 3 });
  });

  it("uses age in the tournament year (turns 14 in 2026 is still U14)", () => {
    const r = run([{ Code: "BTA00001" }], boysU14, { eligibilityDate: d("2026-01-15") });
    expect(r.results[0].status).toBe("OK");
    const r2 = run([{ Code: "BTA00001" }], boysU14, { eligibilityDate: d("2027-01-15") });
    expect(codes(r2.results[0])).toEqual(["OVER_AGE_FOR_CATEGORY"]);
  });

  it("lets juniors and veterans enter Open", () => {
    const open: CategoryRules = { code: "MS", name: "Men's Singles", gender: "MALE" };
    expect(run([{ Code: "BTA00001" }], open).results[0].status).toBe("OK");
  });

  it("lets juniors play up in an older age group but not down", () => {
    const boysU18: CategoryRules = { code: "BS18", name: "Boys U18", gender: "MALE", maxAge: 18 };
    const boysU12: CategoryRules = { code: "BS12", name: "Boys U12", gender: "MALE", maxAge: 12 };
    expect(run([{ Code: "BTA00001" }], boysU18).results[0].status).toBe("OK");
    expect(codes(run([{ Code: "BTA00001" }], boysU12).results[0])).toEqual(["OVER_AGE_FOR_CATEGORY"]);
  });

  it("applies a veterans minimum age set on the category", () => {
    const vets: CategoryRules = { code: "MV35", name: "Men's Veterans 35+", gender: "MALE", minAge: 35 };
    expect(codes(run([{ Code: "BTA00004" }], vets).results[0])).toEqual(["PLAYER_SUSPENDED", "UNDER_AGE_FOR_CATEGORY"]);
  });

  it("flags repeated seeds and players already entered", () => {
    const r = run([{ Code: "BTA00001", Seed: 1 }, { Code: "BTA00002", Seed: "1" }], boysU14, {
      ...opts,
      alreadyEntered: new Set(["1"]),
    });
    expect(codes(r.results[0])).toEqual(["ALREADY_ENTERED"]);
    expect(codes(r.results[1])).toEqual(["INVALID_SEED"]);
  });
});

describe("wheelchair events", () => {
  const wc = (over: Partial<MasterPlayer>): MasterPlayer[] =>
    masters.map((p) => (p.code === "BTA00001" ? { ...p, ...over } : p));
  const menWc: CategoryRules = { code: "WCMS", name: "Men's Wheelchair Singles", gender: "MALE", wheelchairDivision: "OPEN" };
  const quad: CategoryRules = { code: "WCQS", name: "Quad Singles", wheelchairDivision: "QUAD" };
  const check = (players: MasterPlayer[], cat: CategoryRules) =>
    matchImport(normalizeRows([{ Code: "BTA00001" }]), players, cat, opts).results[0].flags.map((f) => f.code);

  it("needs a confirmed wheelchair classification", () => {
    expect(check(masters, menWc)).toEqual(["NOT_WHEELCHAIR_ELIGIBLE"]);
    expect(check(wc({ wheelchair: true, wheelchairDivision: "OPEN", wheelchairStatus: "PENDING" }), menWc)).toEqual(["NOT_WHEELCHAIR_ELIGIBLE"]);
    expect(check(wc({ wheelchair: true, wheelchairDivision: "OPEN", wheelchairStatus: "CONFIRMED" }), menWc)).toEqual([]);
  });

  it("keeps Quad events for Quad players, who may also play Open wheelchair", () => {
    expect(check(wc({ wheelchair: true, wheelchairDivision: "OPEN", wheelchairStatus: "CONFIRMED" }), quad)).toEqual(["NOT_WHEELCHAIR_ELIGIBLE"]);
    expect(check(wc({ wheelchair: true, wheelchairDivision: "QUAD", wheelchairStatus: "CONFIRMED" }), quad)).toEqual([]);
    expect(check(wc({ wheelchair: true, wheelchairDivision: "QUAD", wheelchairStatus: "CONFIRMED" }), menWc)).toEqual([]);
  });
});

describe("doubles pairs", () => {
  const boysU14D: CategoryRules = { code: "BD14", name: "Boys U14 Doubles", gender: "MALE", maxAge: 14, doubles: true };

  it("pairs rows by the Pair column and shares the seed", () => {
    const r = run([
      { Code: "BTA00001", Pair: 1, Seed: 1 },
      { Code: "BTA00002", Pair: "1", Seed: 1 },
    ], boysU14D);
    expect(r.results.map((x) => x.status)).toEqual(["OK", "OK"]);
  });

  it("blocks a pair when one partner is blocked, and flags incomplete or missing pairs", () => {
    const r = run([
      { Code: "BTA00001", Pair: "A" },
      { Code: "BTA00003", Pair: "A" }, // girl
      { Code: "BTA00002", Pair: "B" },
      { Code: "BTA00002" },
    ], boysU14D);
    expect(codes(r.results[0])).toEqual(["PARTNER_BLOCKED"]);
    expect(codes(r.results[1])).toEqual(["WRONG_GENDER_FOR_CATEGORY"]);
    expect(codes(r.results[2])).toEqual(["PAIR_INCOMPLETE"]);
    expect(codes(r.results[3])).toContain("PAIR_MISSING");
  });
});

describe("readPlayerList", () => {
  it("reads an xlsx with a title row above the table", async () => {
    const bytes = await writeExcelFile([
      ["Boys U14 entries", null, null, null],
      [null, null, null, null],
      ["BTA Code", "Full Name", "DOB", "Gender"],
      ["BTA00001", "Kagiso Molefe", new Date(Date.UTC(2012, 2, 25)), "M"],
      [null, null, null, null],
      [null, "Neo Kgosi", "01/07/2012", "Male"],
    ], { dateFormat: "dd/mm/yyyy" }).toBuffer();
    const rows = await readPlayerList(bytes, "entries.xlsx");
    expect(rows.map((r) => r.rowNumber)).toEqual([4, 6]);
    expect(rows[0].dateOfBirth?.toISOString().slice(0, 10)).toBe("2012-03-25");
    const report = matchImport(rows, masters, boysU14, opts);
    expect(report.results.map((r) => r.player?.code)).toEqual(["BTA00001", "BTA00002"]);
  });

  it("reads CSV with quotes and semicolons, and the template", async () => {
    const csv = new TextEncoder().encode('Surname;First Name;Omang\r\n"Kgosi";Neo;456712345\r\n');
    expect((await readPlayerList(csv, "list.csv"))[0]).toMatchObject({ lastName: "Kgosi", firstName: "Neo", idNumber: "456712345" });
    const tpl = await readPlayerList(await playerListTemplate(), "template.xlsx");
    expect(tpl[0]).toMatchObject({ code: "BTA00001", seed: 1 });
    expect(tpl[0].dateOfBirth?.toISOString().slice(0, 10)).toBe("2012-03-25");
  });

  it("reads a file with only a BTA Code column", async () => {
    const rows = await readPlayerList(new TextEncoder().encode("BTA Code\nBTA00001\nBTA00002\n"), "codes.csv");
    expect(rows.map((r) => r.code)).toEqual(["BTA00001", "BTA00002"]);
  });

  it("rejects old .xls files with a clear message", async () => {
    await expect(readPlayerList(new Uint8Array([1]), "old.xls")).rejects.toThrow(/Save As/);
  });
});
