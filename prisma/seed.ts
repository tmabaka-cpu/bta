// Seeds staff accounts for each role, ranking categories, the draft points
// table and a few sample players. Safe to run more than once.
// Sample data is fictional, for trying the app only.
import { PrismaClient, type FinishRound, type TournamentGrade } from "@prisma/client";
import bcrypt from "bcryptjs";
import { nextPlayerCode } from "../src/lib/player-code";
import { standardCategories } from "../src/lib/categories";
import { saveBand } from "../src/lib/veterans";

const prisma = new PrismaClient();

async function main() {
  const password = process.env.SEED_PASSWORD ?? "ChangeMe123!";
  const hash = await bcrypt.hash(password, 12);
  const staff = [
    ["admin@bta.local", "System Admin", "ADMIN"],
    ["tech@bta.local", "Technical Manager", "TECHNICAL_MANAGER"],
    ["tm@bta.local", "Tournament Manager", "TOURNAMENT_MANAGER"],
    ["referee@bta.local", "Referee", "REFEREE"],
  ] as const;
  for (const [email, name, role] of staff) {
    await prisma.user.upsert({ where: { email }, update: {}, create: { email, name, role, passwordHash: hash } });
  }

  for (const c of standardCategories()) {
    await prisma.rankingCategory.upsert({ where: { code: c.code }, update: c, create: c });
  }
  // Categories from before the singles/doubles split that are no longer standard.
  const codes = standardCategories().map((c) => c.code);
  await prisma.rankingCategory.updateMany({
    where: { code: { notIn: codes }, veteransBandId: null },
    data: { active: false },
  });

  // ASSUMPTION: one starting band, 35+; the Technical Manager can change it
  // and add more on the Age groups page.
  if ((await prisma.veteransBand.count()) === 0) {
    await saveBand(null, { name: "35+", minAge: 35, maxAge: null, includeMen: true, includeWomen: true, active: true });
  }

  // Draft points table (pending BTA sign-off): [A, B, C].
  const table: Record<FinishRound, [number, number, number]> = {
    WINNER: [500, 250, 125],
    RUNNER_UP: [350, 175, 90],
    SEMI_FINAL: [220, 110, 55],
    QUARTER_FINAL: [130, 65, 35],
    ROUND_OF_16: [70, 35, 18],
    ROUND_OF_32: [35, 18, 9],
    ROUND_OF_64: [15, 8, 4],
    ROUND_OF_128: [8, 4, 2],
    QUALIFYING: [0, 0, 0], // history only
  };
  const effectiveFrom = new Date("2026-01-01");
  const grades: TournamentGrade[] = ["A", "B", "C"];
  for (const [finish, pts] of Object.entries(table) as [FinishRound, number[]][]) {
    for (const [i, grade] of grades.entries()) {
      await prisma.pointsRule.upsert({
        where: { effectiveFrom_grade_finish: { effectiveFrom, grade, finish } },
        update: {},
        create: { effectiveFrom, grade, finish, points: pts[i] },
      });
    }
  }

  if ((await prisma.player.count()) > 0) return;

  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@bta.local" } });
  const gab = await prisma.club.create({ data: { name: "Gaborone Tennis Club (sample)", town: "Gaborone", district: "Gaborone" } });
  const fran = await prisma.club.create({ data: { name: "Francistown Tennis Club (sample)", town: "Francistown", district: "Francistown" } });

  const samples = [
    ["Kagiso", "Molefe", "MALE", "2001-03-14", "123411111", gab.id, "Gaborone", "Gaborone"],
    ["Neo", "Sebina", "FEMALE", "2003-07-02", "223421112", gab.id, "Mogoditshane", "Kweneng"],
    ["Tumelo", "Kgosi", "MALE", "1998-11-20", "323411113", fran.id, "Francistown", "Francistown"],
    ["Lorato", "Dube", "FEMALE", "2005-01-09", "423421114", fran.id, "Tonota", "Central"],
    ["Thato", "Ramotswe", "MALE", "2012-04-30", "523411115", gab.id, "Tlokweng", "South-East"],
    ["Mpho", "Sello", "MALE", "1994-02-17", "623411116", gab.id, "Gaborone", "Gaborone"],
  ] as const;
  const ids: string[] = [];
  for (const [firstName, lastName, gender, dob, idNumber, clubId, village, district] of samples) {
    const p = await prisma.$transaction(async (tx) =>
      tx.player.create({
        data: {
          code: await nextPlayerCode(tx),
          firstName,
          lastName,
          gender,
          dateOfBirth: new Date(dob),
          idType: "OMANG",
          idNumber,
          clubId,
          village,
          district,
          createdById: admin.id,
          updatedById: admin.id,
        },
      }),
    );
    ids.push(p.id);
  }

  const t = await prisma.tournament.create({
    data: { name: "Sample Open (grade B)", grade: "B", startDate: new Date("2026-09-10"), endDate: new Date("2026-09-13"), venue: "Gaborone" },
  });
  const award = (playerId: string, categoryCode: string, finish: FinishRound) =>
    prisma.rankingPointEntry.create({
      data: {
        playerId,
        tournamentId: t.id,
        categoryCode,
        finish,
        tournamentEndDate: t.endDate,
        basePoints: table[finish][1],
        points: table[finish][1],
      },
    });
  await award(ids[0], "MS", "WINNER");
  await award(ids[2], "MS", "RUNNER_UP");
  await award(ids[1], "WS", "WINNER");
  await award(ids[3], "WS", "SEMI_FINAL");
  await award(ids[0], "MD", "WINNER"); // doubles: each partner gets the team's points
  await award(ids[2], "MD", "WINNER");
  await award(ids[4], "BS14", "WINNER"); // a 14-year-old: these points drop off on 1 January
  await award(ids[4], "BS16", "SEMI_FINAL"); // playing up an age group

  // A wheelchair player (Quad, confirmed) with points in Quad singles.
  await prisma.player.update({
    where: { id: ids[5] },
    data: { wheelchair: true, wheelchairDivision: "QUAD", wheelchairStatus: "CONFIRMED" },
  });
  await award(ids[5], "WCQS", "WINNER");

  // Rankings held outside BTA.
  await prisma.externalRanking.createMany({
    data: [
      { playerId: ids[4], system: "CAT", ageGroup: "U14", rank: 23, asOf: new Date("2026-11-30") },
      { playerId: ids[4], system: "CAT", ageGroup: "U16", rank: 61, asOf: new Date("2026-11-30") },
      { playerId: ids[1], system: "WORLD_TENNIS_JUNIOR", rank: 812, points: 45, asOf: new Date("2026-11-30") },
      { playerId: ids[2], system: "ATP", rank: 1450, points: 6, asOf: new Date("2026-11-30") },
    ],
  });

  // A grade D (non-ranking) event: kept in history, carries no points.
  const d = await prisma.tournament.create({
    data: { name: "Sample Club Night (grade D)", grade: "D", startDate: new Date("2026-10-03"), endDate: new Date("2026-10-03"), venue: "Gaborone" },
  });
  await prisma.rankingPointEntry.create({
    data: { playerId: ids[0], tournamentId: d.id, categoryCode: "MS", finish: "WINNER", tournamentEndDate: d.endDate, basePoints: 0, points: 0 },
  });
}

// A sample player portal login for the first sample player (dev only).
async function samplePlayerAccount() {
  const first = await prisma.player.findFirst({ orderBy: { code: "asc" } });
  if (!first || (await prisma.user.findUnique({ where: { email: "player@bta.local" } }))) return;
  const passwordHash = await bcrypt.hash(process.env.SEED_PASSWORD ?? "ChangeMe123!", 12);
  await prisma.user.create({
    data: { email: "player@bta.local", name: `${first.firstName} ${first.lastName}`, role: "PLAYER", playerId: first.id, passwordHash },
  });
}

main()
  .then(samplePlayerAccount)
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
