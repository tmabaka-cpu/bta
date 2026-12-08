"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { MAX_IMPORT_BYTES, readPlayerList } from "@/lib/import/parse";
import {
  addEntryByCode,
  applyImport,
  discardImport,
  generateDraw,
  previewImport,
  removeEntry,
  seedFromRankings,
  setDrawLocked,
  setSeeds,
  TournamentError,
} from "@/lib/tournaments/service";
import { approveRequest, rejectRequest } from "@/lib/tournaments/entry-requests";

const eventPath = (tournamentId: string, eventId: string) => `/tournaments/${tournamentId}/events/${eventId}`;

/** Send the user back with a message instead of an error page for expected problems. */
async function guarded(path: string, fn: () => Promise<string | { to: string } | void>): Promise<never> {
  let outcome: string | { to: string } | void;
  try {
    outcome = await fn();
  } catch (e) {
    if (e instanceof TournamentError || e instanceof z.ZodError) {
      const msg = e instanceof z.ZodError ? e.issues.map((i) => i.message).join(". ") : e.message;
      redirect(`${path}?error=${encodeURIComponent(msg)}`);
    }
    throw e;
  }
  revalidatePath(path);
  if (typeof outcome === "object") redirect(outcome.to);
  redirect(outcome ? `${path}?notice=${encodeURIComponent(outcome)}` : path);
}

const dateField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter dates as YYYY-MM-DD")
  .transform((s) => new Date(`${s}T00:00:00Z`));

const tournamentSchema = z
  .object({
    name: z.string().trim().min(3, "Name is required"),
    grade: z.enum(["A", "B", "C", "D"], { message: "Choose a grade" }),
    startDate: dateField,
    endDate: dateField,
    venue: z.string().trim().optional().transform((v) => v || null),
  })
  .refine((t) => t.endDate >= t.startDate, { message: "End date must be on or after the start date" });

export async function createTournamentAction(formData: FormData) {
  const user = await requirePermission("tournaments:manage");
  const parsed = tournamentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirect(`/tournaments/new?error=${encodeURIComponent(parsed.error.issues.map((i) => i.message).join(". "))}`);
  }
  const t = await prisma.tournament.create({ data: { ...parsed.data, createdById: user.id } });
  const categories = formData.getAll("categories").map(String);
  for (const code of categories) {
    await prisma.tournamentEvent.create({ data: { tournamentId: t.id, categoryCode: code } });
  }
  revalidatePath("/tournaments");
  redirect(`/tournaments/${t.id}`);
}

export async function addEventAction(tournamentId: string, formData: FormData) {
  await requirePermission("tournaments:manage");
  await guarded(`/tournaments/${tournamentId}`, async () => {
    const code = String(formData.get("categoryCode") ?? "");
    if (!code) throw new TournamentError("Choose a category");
    const exists = await prisma.tournamentEvent.findUnique({
      where: { tournamentId_categoryCode: { tournamentId, categoryCode: code } },
    });
    if (exists) throw new TournamentError("That category is already part of this tournament");
    await prisma.tournamentEvent.create({ data: { tournamentId, categoryCode: code } });
  });
}

export async function addEntryAction(tournamentId: string, eventId: string, formData: FormData) {
  await requirePermission("tournaments:manage");
  await guarded(eventPath(tournamentId, eventId), async () => {
    const code = String(formData.get("code") ?? "").trim();
    if (!code) throw new TournamentError("Enter a BTA player code");
    const seedRaw = String(formData.get("seed") ?? "").trim();
    const seed = seedRaw ? Number(seedRaw) : null;
    if (seed !== null && (!Number.isInteger(seed) || seed < 1)) throw new TournamentError("Seed must be a whole number from 1");
    try {
      const who = await addEntryByCode(eventId, code, seed, String(formData.get("partnerCode") ?? ""));
      return `${who} entered`;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") {
        throw new TournamentError("That player is already entered, or that seed is taken");
      }
      throw e;
    }
  });
}

export async function removeEntryAction(tournamentId: string, eventId: string, entryId: string) {
  await requirePermission("tournaments:manage");
  await guarded(eventPath(tournamentId, eventId), async () => {
    await removeEntry(entryId);
  });
}

export async function saveSeedsAction(tournamentId: string, eventId: string, formData: FormData) {
  await requirePermission("tournaments:manage");
  await guarded(eventPath(tournamentId, eventId), async () => {
    const seeds: Record<string, number | null> = {};
    for (const [k, v] of formData.entries()) {
      if (!k.startsWith("seed:")) continue;
      const s = String(v).trim();
      const n = s ? Number(s) : null;
      if (n !== null && (!Number.isInteger(n) || n < 1)) throw new TournamentError("Seeds must be whole numbers from 1");
      seeds[k.slice(5)] = n;
    }
    await setSeeds(eventId, seeds);
    return "Seeds saved";
  });
}

export async function uploadListAction(tournamentId: string, eventId: string, formData: FormData) {
  const user = await requirePermission("tournaments:manage");
  const file = formData.get("file");
  await guarded(eventPath(tournamentId, eventId), async () => {
    if (!(file instanceof File) || file.size === 0) throw new TournamentError("Choose a file to upload");
    if (file.size > MAX_IMPORT_BYTES) throw new TournamentError("The file is larger than 2 MB");
    let rows;
    try {
      rows = await readPlayerList(new Uint8Array(await file.arrayBuffer()), file.name);
    } catch (e) {
      throw new TournamentError(`Could not read the file: ${(e as Error).message}`);
    }
    const imp = await previewImport(eventId, file.name, rows, user.id);
    return { to: `${eventPath(tournamentId, eventId)}/imports/${imp.id}` };
  });
}

export async function applyImportAction(tournamentId: string, eventId: string, importId: string, formData: FormData) {
  await requirePermission("tournaments:manage");
  const rows = formData.getAll("accept").map(Number).filter(Number.isInteger);
  await guarded(eventPath(tournamentId, eventId), async () => {
    const { created: n, doubles } = await applyImport(importId, rows);
    const noun = doubles ? "pair" : "player";
    return `${n} ${noun}${n === 1 ? "" : "s"} entered from the import`;
  });
}

export async function discardImportAction(tournamentId: string, eventId: string, importId: string) {
  await requirePermission("tournaments:manage");
  await guarded(eventPath(tournamentId, eventId), async () => {
    await discardImport(importId);
    return "Import discarded";
  });
}

const drawSchema = z
  .object({
    format: z.enum(["KNOCKOUT", "ROUND_ROBIN", "MIXED"]),
    groupCount: z.coerce.number().int().min(1).max(16).optional(),
    qualifiersPerGroup: z.coerce.number().int().min(1).max(8).optional(),
  });

export async function generateDrawAction(tournamentId: string, eventId: string, formData: FormData) {
  await requirePermission("tournaments:manage");
  await guarded(eventPath(tournamentId, eventId), async () => {
    const raw = Object.fromEntries([...formData.entries()].filter(([, v]) => v !== ""));
    const settings = drawSchema.parse(raw);
    await generateDraw(eventId, settings);
    return "Draw made";
  });
}

export async function lockDrawAction(tournamentId: string, eventId: string, locked: boolean) {
  await requirePermission("tournaments:manage");
  await guarded(eventPath(tournamentId, eventId), async () => {
    await setDrawLocked(eventId, locked);
    return locked ? "Draw locked" : "Draw unlocked";
  });
}

export async function seedFromRankingsAction(tournamentId: string, eventId: string, formData: FormData) {
  await requirePermission("tournaments:manage");
  await guarded(eventPath(tournamentId, eventId), async () => {
    const raw = Object.fromEntries([...formData.entries()].filter(([, v]) => v !== ""));
    const settings = drawSchema.parse(raw);
    const n = await seedFromRankings(eventId, settings);
    return n ? `${n} seed${n === 1 ? "" : "s"} set from the current rankings` : "No entries are ranked yet, so nobody is seeded";
  });
}

// ---------- Online entries from the player portal ----------

const onlineEntriesSchema = z.object({
  onlineEntries: z.literal("on").optional().transform(Boolean),
  autoAcceptEntries: z.literal("on").optional().transform(Boolean),
  entryDeadline: z.union([z.literal(""), dateField]).transform((v) => (v === "" ? null : v)),
});

export async function setOnlineEntriesAction(tournamentId: string, formData: FormData) {
  await requirePermission("tournaments:manage");
  await guarded(`/tournaments/${tournamentId}`, async () => {
    const data = onlineEntriesSchema.parse(Object.fromEntries(formData));
    const t = await prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId } });
    if (data.entryDeadline && data.entryDeadline > t.startDate) {
      throw new TournamentError("The entry deadline must be on or before the start date");
    }
    await prisma.tournament.update({ where: { id: tournamentId }, data });
    return data.onlineEntries ? "Online entries are open" : "Online entries are closed";
  });
}

export async function approveRequestAction(tournamentId: string, requestId: string) {
  const me = await requirePermission("entries:review");
  await guarded(`/tournaments/${tournamentId}`, async () => `Entered ${await approveRequest(requestId, me.id)}`);
}

export async function rejectRequestAction(tournamentId: string, requestId: string, formData: FormData) {
  const me = await requirePermission("entries:review");
  await guarded(`/tournaments/${tournamentId}`, async () => {
    await rejectRequest(requestId, me.id, String(formData.get("reason") ?? ""));
    return "Request rejected; the player has been told";
  });
}
