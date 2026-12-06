import { Prisma, type PlayerStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { nextPlayerCode } from "@/lib/player-code";
import type { PlayerInput } from "./validation";

export class PlayerConflictError extends Error {
  constructor(
    message: string,
    public field: string,
  ) {
    super(message);
  }
}

function toData(input: PlayerInput, clubId: string | null) {
  const { clubName: _clubName, ...rest } = input;
  void _clubName;
  return {
    ...rest,
    middleName: rest.middleName ?? null,
    placeOfBirth: rest.placeOfBirth ?? null,
    phone: rest.phone ?? null,
    altPhone: rest.altPhone ?? null,
    email: rest.email ?? null,
    emergencyContactName: rest.emergencyContactName ?? null,
    emergencyContactPhone: rest.emergencyContactPhone ?? null,
    village: rest.village ?? null,
    district: rest.district ?? null,
    notes: rest.notes ?? null,
    clubId,
  };
}

async function resolveClub(tx: Prisma.TransactionClient, name?: string): Promise<string | null> {
  if (!name) return null;
  const existing = await tx.club.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
  if (existing) return existing.id;
  return (await tx.club.create({ data: { name } })).id;
}

/** Players with the same names and date of birth, i.e. likely duplicates. */
export async function findPossibleDuplicates(input: PlayerInput, excludeId?: string) {
  return prisma.player.findMany({
    where: {
      id: excludeId ? { not: excludeId } : undefined,
      firstName: { equals: input.firstName, mode: "insensitive" },
      lastName: { equals: input.lastName, mode: "insensitive" },
      dateOfBirth: input.dateOfBirth,
    },
    select: { id: true, code: true, firstName: true, lastName: true },
  });
}

function rethrowUnique(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    throw new PlayerConflictError("A player with this ID document is already registered", "idNumber");
  }
  throw e;
}

export async function createPlayer(input: PlayerInput, userId: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const clubId = await resolveClub(tx, input.clubName);
      const code = await nextPlayerCode(tx);
      return tx.player.create({
        data: { ...toData(input, clubId), code, createdById: userId, updatedById: userId },
      });
    });
  } catch (e) {
    rethrowUnique(e);
  }
}

export async function updatePlayer(id: string, input: PlayerInput, userId: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const clubId = await resolveClub(tx, input.clubName);
      // The player code is never changed here.
      return tx.player.update({
        where: { id },
        data: { ...toData(input, clubId), updatedById: userId },
      });
    });
  } catch (e) {
    rethrowUnique(e);
  }
}

export async function setPlayerStatus(id: string, status: PlayerStatus, userId: string) {
  return prisma.player.update({ where: { id }, data: { status, updatedById: userId } });
}
