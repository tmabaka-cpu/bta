import { Prisma, type DrawFormat } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  generateKnockout,
  generateMixed,
  generateRoundRobin,
  type Draw,
  type Entrant,
} from "@/lib/draws";
import { matchImport, type ImportReport, type ImportRow, type MasterPlayer } from "@/lib/import";

export class TournamentError extends Error {}

/** A random 31-bit seed for the draw's lot, stored so the draw can be reproduced. */
export const newRandomSeed = () => Math.floor(Math.random() * 2 ** 31);

async function loadEvent(eventId: string) {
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
  const entered = await prisma.tournamentEntry.findMany({ where: { eventId }, select: { playerId: true } });

  const report = matchImport(
    rows,
    players.map(toMaster),
    {
      code: event.category.code,
      name: event.category.name,
      gender: event.category.gender,
      maxAge: event.category.maxAge,
    },
    { eligibilityDate: event.tournament.startDate, alreadyEntered: new Set(entered.map((e) => e.playerId)) },
  );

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
  const toEnter = report.results.filter(
    (r) =>
      r.player &&
      (r.status === "OK" || (r.status === "REVIEW" && accepted.has(r.row.rowNumber))) &&
      !r.flags.some((f) => f.code === "ALREADY_ENTERED"),
  );

  return prisma.$transaction(async (tx) => {
    const usedSeeds = new Set(
      (await tx.tournamentEntry.findMany({ where: { eventId: imp.eventId, seed: { not: null } } })).map((e) => e.seed),
    );
    let created = 0;
    for (const r of toEnter) {
      const seed = r.row.seed && !usedSeeds.has(r.row.seed) ? r.row.seed : null;
      if (seed) usedSeeds.add(seed);
      const res = await tx.tournamentEntry.createMany({
        data: [{ eventId: imp.eventId, playerId: r.player!.id, seed, source: "IMPORT" }],
        skipDuplicates: true,
      });
      created += res.count;
    }
    await clearDraw(tx, imp.eventId);
    await tx.playerImport.update({
      where: { id: importId },
      data: { status: "APPLIED", appliedAt: new Date(), appliedRows: created },
    });
    return created;
  });
}

export async function discardImport(importId: string) {
  await prisma.playerImport.updateMany({ where: { id: importId, status: "PENDING" }, data: { status: "DISCARDED" } });
}

/** Add one player by BTA code, with the same eligibility checks as an import. */
export async function addEntryByCode(eventId: string, code: string, seed: number | null) {
  const event = await loadEvent(eventId);
  assertEntriesEditable(event);
  const player = await prisma.player.findUnique({ where: { code: code.trim().toUpperCase() }, include: { club: true } });
  if (!player) throw new TournamentError(`No player with code ${code}`);
  const report = matchImport(
    [{ rowNumber: 1, code: player.code, parseIssues: [], raw: {} }],
    [toMaster(player)],
    { code: event.category.code, name: event.category.name, gender: event.category.gender, maxAge: event.category.maxAge },
    { eligibilityDate: event.tournament.startDate },
  );
  const blocking = report.results[0].flags.filter((f) => f.severity === "ERROR");
  if (blocking.length) throw new TournamentError(blocking.map((f) => f.message).join(". "));
  await prisma.$transaction(async (tx) => {
    await tx.tournamentEntry.create({ data: { eventId, playerId: player.id, seed, source: "MANUAL" } });
    await clearDraw(tx, eventId);
  });
  return player;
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

/** Build the draw from the current entries and seeds, replacing any unlocked draw. */
export async function generateDraw(eventId: string, settings: DrawSettings, randomSeed = newRandomSeed()) {
  const event = await loadEvent(eventId);
  if (event.drawLocked) throw new TournamentError("The draw is locked because play has started");
  const entries = await prisma.tournamentEntry.findMany({
    where: { eventId },
    include: { player: true },
    orderBy: [{ seed: "asc" }, { createdAt: "asc" }],
  });
  if (entries.length < 2) throw new TournamentError("At least 2 entries are needed to make a draw");
  const seeds = entries.flatMap((e) => (e.seed ? [e.seed] : [])).sort((a, b) => a - b);
  seeds.forEach((s, i) => {
    if (s !== i + 1) throw new TournamentError(`Seeds must run from 1 to ${seeds.length} without gaps`);
  });

  const entrants: Entrant[] = entries.map((e) => ({
    id: e.playerId,
    seed: e.seed ?? undefined,
    name: `${e.player.firstName} ${e.player.lastName}`,
  }));

  let draw: Draw;
  try {
    if (settings.format === "KNOCKOUT") {
      draw = generateKnockout(entrants, { randomSeed });
    } else if (settings.format === "ROUND_ROBIN") {
      draw = generateRoundRobin(entrants, { groupCount: settings.groupCount ?? 1, randomSeed });
    } else {
      draw = generateMixed(entrants, {
        groupCount: settings.groupCount ?? 2,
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
