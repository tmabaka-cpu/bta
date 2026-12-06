// Seeds staff accounts for each role, ranking categories, the draft points
// table and a few sample players. Safe to run more than once.
// Sample data is fictional, for trying the app only.
import { PrismaClient, type FinishRound, type TournamentGrade } from "@prisma/client";
import bcrypt from "bcryptjs";
import { nextPlayerCode } from "../src/lib/player-code";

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

  // ASSUMPTION: categories to confirm with BTA.
  const categories = [
    ["MS", "Men's Singles", "MALE", null],
    ["WS", "Women's Singles", "FEMALE", null],
    ["BS18", "Boys U18 Singles", "MALE", 18],
    ["GS18", "Girls U18 Singles", "FEMALE", 18],
    ["BS14", "Boys U14 Singles", "MALE", 14],
    ["GS14", "Girls U14 Singles", "FEMALE", 14],
  ] as const;
  for (const [code, name, gender, maxAge] of categories) {
    await prisma.rankingCategory.upsert({ where: { code }, update: {}, create: { code, name, gender, maxAge } });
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
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
