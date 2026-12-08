import { Prisma, type DrawFormat, type EntrySource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getCategoryRanking } from "@/lib/rankings/queries";
import {
  formatProblem,
  knockoutDrawSize,
  seedCount,
  generateKnockout,
  generateMixed,
  generateRoundRobin,
  type Draw,
  type Entrant,
} from "@/lib/draws";
import {
  matchImport,
  pairsOf,
  type CategoryRules,
  type ImportReport,
  type ImportRow,
  type MasterPlayer,
  type RowResult,
} from "@/lib/import";

export class TournamentError extends Error {}

/** A random 31-bit seed for the draw's lot, stored so the draw can be reproduced. */
export const newRandomSeed = () => Math.floor(Math.random() * 2 ** 31);

export async function loadEvent(eventId: string) {
  const event = await prisma.tournamentEvent.findUnique({
    where: { id: eventId },
    include: { tournament: true, category: true },
  });
  if (!event) throw new TournamentError("Event not found");
  return event;
}

function assertEntriesEditable(event: { drawLocked: boolean; draw: unknown }) {
  if (event.drawLocked) throw new TournamentError("The draw is locked because play has started");
}

/** Any change to entries throws away an unlocked draw, so it can't go stale. */
async function clearDraw(tx: Prisma.TransactionClient, eventId: string) {
  await tx.tournamentEvent.update({
    where: { id: eventId },
    data: { draw: Prisma.DbNull, drawGeneratedAt: null, drawRandomSeed: null },
  });
}

type CategoryRow = Prisma.RankingCategoryGetPayload<object>;

export const categoryRules = (c: CategoryRow): CategoryRules => ({
  code: c.code,
  name: c.name,
  gender: c.gender,
  minAge: c.minAge,
  maxAge: c.maxAge,
  doubles: c.eventType === "DOUBLES",
  wheelchairDivision: c.wheelchairDivision,
});

/** Ids of every player already in an event, as player or doubles partner. */
async function enteredPlayerIds(eventId: string): Promise<Set<string>> {
  const rows = await prisma.tournamentEntry.findMany({ where: { eventId }, select: { playerId: true, partnerId: true } });
  return new Set(rows.flatMap((r) => (r.partnerId ? [r.playerId, r.partnerId] : [r.playerId])));
}

const toMaster = (p: Prisma.PlayerGetPayload<{ include: { club: true } }>): MasterPlayer => ({
  id: p.id,
  code: p.code,
  firstName: p.firstName,
  middleName: p.middleName,
  lastName: p.lastName,
  gender: p.gender,
  dateOfBirth: p.dateOfBirth,
  idType: p.idType,
  idNumber: p.idNumber,
  clubName: p.club?.name ?? null,
  status: p.status,
  wheelchair: p.wheelchair,
  wheelchairDivision: p.wheelchairDivision,
  wheelchairStatus: p.wheelchairStatus,
});

/**
 * Check an uploaded list against the master files and store the result for
 * review. Nothing is entered until `applyImport` runs.
 */
export async function previewImport(eventId: string, fileName: string, rows: ImportRow[], userId: string) {
  const event = await loadEvent(eventId);
  assertEntriesEditable(event);
  if (rows.length === 0) throw new TournamentError("No player rows found in the file");

  // Narrow the master list to players the file can refer to.
  const codes = rows.flatMap((r) => (r.code ? [r.code] : []));
  const ids = rows.flatMap((r) => (r.idNumber ? [r.idNumber] : []));
  const needsNameSearch = rows.some((r) => !r.code && !r.idNumber) || codes.length < rows.length;
  const players = await prisma.player.findMany({
    where: needsNameSearch ? {} : { OR: [{ code: { in: codes } }, { idNumber: { in: ids } }] },
    include: { club: true },
  });
  const report = matchImport(rows, players.map(toMaster), categoryRules(event.category), {
    eligibilityDate: event.tournament.startDate,
    alreadyEntered: await enteredPlayerIds(eventId),
  });

  return prisma.playerImport.create({
    data: {
      eventId,
      fileName,
      uploadedById: userId,
      report: report as unknown as Prisma.InputJsonValue,
      totalRows: report.summary.total,
      okRows: report.summary.ok,
      reviewRows: report.summary.review,
      blockedRows: report.summary.blocked,
    },
  });
}

/**
 * Enter the players from a checked import. OK rows are always entered,
 * REVIEW rows only when listed in `acceptedReviewRows`, BLOCKED rows never.
 * Seeds from the file are applied unless they clash with existing seeds.
 */
export async function applyImport(importId: string, acceptedReviewRows: number[]) {
  const imp = await prisma.playerImport.findUnique({ where: { id: importId }, include: { event: true } });
  if (!imp) throw new TournamentError("Import not found");
  if (imp.status !== "PENDING") throw new TournamentError("This import has already been applied or discarded");
  assertEntriesEditable(imp.event);
  const report = imp.report as unknown as ImportReport;
  const accepted = new Set(acceptedReviewRows);
  const enterable = (r: RowResult) =>
    !!r.player &&
    (r.status === "OK" || (r.status === "REVIEW" && accepted.has(r.row.rowNumber))) &&
    !r.flags.some((f) => f.code === "ALREADY_ENTERED");
  const doubles = report.category.doubles === true;
  // Each new entry: [player, partner or null, seed from the file]
  const toEnter: [string, string | null, number | undefined][] = doubles
    ? pairsOf(report.results)
        .filter((pair) => pair.every(enterable))
        .map(([a, b]) => [a.player!.id, b.player!.id, a.row.seed ?? b.row.seed])
    : report.results.filter(enterable).map((r) => [r.player!.id, null, r.row.seed]);

  return prisma.$transaction(async (tx) => {
    const usedSeeds = new Set(
      (await tx.tournamentEntry.findMany({ where: { eventId: imp.eventId, seed: { not: null } } })).map((e) => e.seed),
    );
    let created = 0;
    for (const [playerId, partnerId, fileSeed] of toEnter) {
      const seed = fileSeed && !usedSeeds.has(fileSeed) ? fileSeed : null;
      if (seed) usedSeeds.add(seed);
      const res = await tx.tournamentEntry.createMany({
        data: [{ eventId: imp.eventId, playerId, partnerId, seed, source: "IMPORT" }],
        skipDuplicates: true,
      });
      created += res.count;
    }
    await clearDraw(tx, imp.eventId);
    await tx.playerImport.update({
      where: { id: importId },
      data: { status: "APPLIED", appliedAt: new Date(), appliedRows: created },
    });
    return { created, doubles };
  });
}

export async function discardImport(importId: string) {
  await prisma.playerImport.updateMany({ where: { id: importId, status: "PENDING" }, data: { status: "DISCARDED" } });
}

/**
 * Add one player (singles) or one pair (doubles) by BTA code, with the same
 * checks as an import.
 */
export async function addEntryByCode(
  eventId: string,
  code: string,
  seed: number | null,
  partnerCode?: string,
  source: EntrySource = "MANUAL",
) {
  const event = await loadEvent(eventId);
  assertEntriesEditable(event);
  const [player, partner] = await checkEntryByCode(event, code, partnerCode);
  await prisma.$transaction(async (tx) => {
    await tx.tournamentEntry.create({
      data: { eventId, playerId: player.id, partnerId: partner?.id ?? null, seed, source },
    });
    await clearDraw(tx, eventId);
  });
  return [player, partner].filter(Boolean).map((p) => `${p!.code} ${p!.firstName} ${p!.lastName}`).join(" and ");
}

/**
 * The checks an import applies (exists, active, age, gender, wheelchair,
 * already entered), for one player or pair. Throws TournamentError with
 * every blocking problem; returns [player, partner?].
 */
export async function checkEntryByCode(
  event: Awaited<ReturnType<typeof loadEvent>>,
  code: string,
  partnerCode?: string,
) {
  const eventId = event.id;
  const rules = categoryRules(event.category);
  const codes = [code, ...(rules.doubles ? [partnerCode ?? ""] : [])].map((c) => c.trim().toUpperCase());
  if (rules.doubles && !codes[1]) throw new TournamentError("Doubles needs the partner's BTA code too");
  if (codes[0] === codes[1]) throw new TournamentError("A player can't partner themselves");
  const players = await prisma.player.findMany({ where: { code: { in: codes } }, include: { club: true } });
  for (const c of codes) if (!players.some((p) => p.code === c)) throw new TournamentError(`No player with code ${c}`);
  const report = matchImport(
    codes.map((c, i) => ({ rowNumber: i + 1, code: c, pair: "1", parseIssues: [], raw: {} })),
    players.map(toMaster),
    rules,
    { eligibilityDate: event.tournament.startDate, alreadyEntered: await enteredPlayerIds(eventId) },
  );
  const blocking = report.results.flatMap((r) =>
    r.flags
      .filter((f) => (f.severity === "ERROR" && f.code !== "PARTNER_BLOCKED") || f.code === "ALREADY_ENTERED")
      .map((f) => (rules.doubles ? `${r.player?.code ?? r.row.code}: ${f.message}` : f.message)),
  );
  if (blocking.length) throw new TournamentError(blocking.join(". "));
  return codes.map((c) => players.find((p) => p.code === c)!) as [(typeof players)[number], (typeof players)[number]?];
}

export async function removeEntry(entryId: string) {
  const entry = await prisma.tournamentEntry.findUnique({ where: { id: entryId }, include: { event: true } });
  if (!entry) return;
  assertEntriesEditable(entry.event);
  await prisma.$transaction(async (tx) => {
    await tx.tournamentEntry.delete({ where: { id: entryId } });
    await clearDraw(tx, entry.eventId);
  });
}

/** Replace all seeds for an event at once: map of entryId -> seed or null. */
export async function setSeeds(eventId: string, seeds: Record<string, number | null>) {
  const event = await loadEvent(eventId);
  assertEntriesEditable(event);
  const values = Object.values(seeds).filter((s): s is number => s !== null);
  if (new Set(values).size !== values.length) throw new TournamentError("Each seed number can only be used once");
  await prisma.$transaction(async (tx) => {
    await tx.tournamentEntry.updateMany({ where: { eventId }, data: { seed: null } });
    for (const [id, seed] of Object.entries(seeds)) {
      if (seed !== null) await tx.tournamentEntry.update({ where: { id, eventId }, data: { seed } });
    }
    await clearDraw(tx, eventId);
  });
}

export interface DrawSettings {
  format: DrawFormat;
  groupCount?: number | null;
  qualifiersPerGroup?: number | null;
}

const groupsFor = (settings: DrawSettings) =>
  settings.format === "KNOCKOUT" ? 1 : settings.format === "ROUND_ROBIN" ? (settings.groupCount ?? 1) : (settings.groupCount ?? 2);

/**
 * Seed entries from the current ranking list of the event's category, as at
 * the tournament start date: best ranked = seed 1. Knockout seeds a quarter
 * of the draw size; round robin and mixed seed one per group. Doubles pairs
 * are ordered by the two partners' combined ranking points. Unranked
 * entries are never seeded. Returns how many seeds were set.
 */
export async function seedFromRankings(eventId: string, settings: DrawSettings) {
  const event = await loadEvent(eventId);
  assertEntriesEditable(event);
  const entries = await prisma.tournamentEntry.findMany({ where: { eventId }, orderBy: { createdAt: "asc" } });
  const ranking = await getCategoryRanking(event.categoryCode, event.tournament.startDate);
  const byPlayer = new Map(ranking.map((r) => [r.playerId, r]));
  const scored = entries
    .map((e) => {
      const rows = [e.playerId, e.partnerId].flatMap((id) => (id && byPlayer.get(id) ? [byPlayer.get(id)!] : []));
      return {
        entry: e,
        ranked: rows.length > 0,
        points: rows.reduce((sum, r) => sum + r.totalPoints, 0),
        bestRank: Math.min(...rows.map((r) => r.rank), Infinity),
      };
    })
    .filter((x) => x.ranked)
    .sort((a, b) => b.points - a.points || a.bestRank - b.bestRank);
  const count = Math.min(seedCount(settings.format, entries.length, groupsFor(settings)), scored.length);
  const seeds: Record<string, number | null> = Object.fromEntries(entries.map((e) => [e.id, null]));
  scored.slice(0, count).forEach((x, i) => (seeds[x.entry.id] = i + 1));
  await setSeeds(eventId, seeds);
  return count;
}

/**
 * Build the draw from the current entries and seeds, replacing any
 * unlocked draw. Follows BTA's draw rules (src/lib/draws/rules.ts). If no
 * seeds have been set, seeds come from the current rankings first.
 */
export async function generateDraw(eventId: string, settings: DrawSettings, randomSeed = newRandomSeed()) {
  const event = await loadEvent(eventId);
  if (event.drawLocked) throw new TournamentError("The draw is locked because play has started");
  const count = await prisma.tournamentEntry.count({ where: { eventId } });
  const problem = formatProblem(settings.format, count);
  if (problem) throw new TournamentError(problem);
  if (settings.format === "MIXED" && groupsFor(settings) < 2) {
    throw new TournamentError("Mixed needs at least 2 groups. With one group, choose round robin");
  }
  const hasSeeds = (await prisma.tournamentEntry.count({ where: { eventId, seed: { not: null } } })) > 0;
  if (!hasSeeds) await seedFromRankings(eventId, settings);

  const entries = await prisma.tournamentEntry.findMany({
    where: { eventId },
    include: { player: true, partner: true },
    orderBy: [{ seed: "asc" }, { createdAt: "asc" }],
  });
  const seeds = entries.flatMap((e) => (e.seed ? [e.seed] : [])).sort((a, b) => a - b);
  seeds.forEach((s, i) => {
    if (s !== i + 1) throw new TournamentError(`Seeds must run from 1 to ${seeds.length} without gaps`);
  });
  const maxSeeds = seedCount(settings.format, entries.length, groupsFor(settings));
  if (seeds.length > maxSeeds) {
    throw new TournamentError(
      `This draw takes ${maxSeeds} seed${maxSeeds === 1 ? "" : "s"}, but ${seeds.length} are set. Clear the extra seeds or use "Seed from rankings"`,
    );
  }

  // Entrants are entries (a player, or a pair in doubles); the ranking
  // engine maps an entry back to its player(s).
  const entrants: Entrant[] = entries.map((e) => ({
    id: e.id,
    seed: e.seed ?? undefined,
    name: entryName(e),
  }));

  let draw: Draw;
  try {
    if (settings.format === "KNOCKOUT") {
      draw = generateKnockout(entrants, { randomSeed, drawSize: knockoutDrawSize(entrants.length) });
    } else if (settings.format === "ROUND_ROBIN") {
      draw = generateRoundRobin(entrants, { groupCount: groupsFor(settings), randomSeed });
    } else {
      draw = generateMixed(entrants, {
        groupCount: groupsFor(settings),
        qualifiersPerGroup: settings.qualifiersPerGroup ?? 2,
        randomSeed,
      });
    }
  } catch (e) {
    throw new TournamentError((e as Error).message);
  }

  await prisma.$transaction([
    prisma.tournamentEvent.update({
      where: { id: eventId },
      data: {
        format: settings.format,
        groupCount: settings.format === "KNOCKOUT" ? null : (settings.groupCount ?? null),
        qualifiersPerGroup: settings.format === "MIXED" ? (settings.qualifiersPerGroup ?? 2) : null,
        draw: draw as unknown as Prisma.InputJsonValue,
        drawRandomSeed: randomSeed,
        drawGeneratedAt: new Date(),
      },
    }),
    prisma.tournament.updateMany({
      where: { id: event.tournamentId, status: "DRAFT" },
      data: { status: "DRAWS_MADE" },
    }),
  ]);
  return draw;
}

export async function setDrawLocked(eventId: string, locked: boolean) {
  const event = await loadEvent(eventId);
  if (locked && !event.draw) throw new TournamentError("Make the draw before locking it");
  await prisma.tournamentEvent.update({ where: { id: eventId }, data: { drawLocked: locked } });
}

export function entryName(e: { player: { firstName: string; lastName: string }; partner?: { firstName: string; lastName: string } | null }) {
  const n = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;
  return e.partner ? `${n(e.player)} / ${n(e.partner)}` : n(e.player);
}
