"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/session";
import { prisma } from "@/lib/db";
import { can } from "@/lib/roles";
import { playerSchema } from "@/lib/players/validation";
import { externalRankingProblem, externalRankingSchema } from "@/lib/external-rankings";
import {
  createPlayer,
  findPossibleDuplicates,
  PlayerConflictError,
  setPlayerStatus,
  updatePlayer,
} from "@/lib/players/service";

export type PlayerFormState = {
  errors?: Record<string, string>;
  duplicates?: { id: string; code: string; firstName: string; lastName: string }[];
  values?: Record<string, string>;
};

async function save(
  mode: "create" | "edit",
  id: string | undefined,
  formData: FormData,
): Promise<PlayerFormState> {
  const user = await requirePermission(mode === "create" ? "players:create" : "players:edit");
  const values = Object.fromEntries(
    [...formData.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;

  const parsed = playerSchema.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      errors[key] ??= issue.message;
    }
    return { errors, values };
  }

  // Only roles that can change player status may confirm a wheelchair
  // classification; anyone else saving leaves it as it was (new: pending).
  if (parsed.data.wheelchair && !can(user.role, "players:changeStatus")) {
    const current = id ? await prisma.player.findUnique({ where: { id }, select: { wheelchairStatus: true } }) : null;
    parsed.data.wheelchairStatus = current?.wheelchairStatus ?? "PENDING";
  }

  if (values.confirmDuplicate !== "yes") {
    const duplicates = await findPossibleDuplicates(parsed.data, id);
    if (duplicates.length > 0) return { duplicates, values };
  }

  let playerId: string;
  try {
    const player =
      mode === "create"
        ? await createPlayer(parsed.data, user.id)
        : await updatePlayer(id!, parsed.data, user.id);
    playerId = player.id;
  } catch (e) {
    if (e instanceof PlayerConflictError) return { errors: { [e.field]: e.message }, values };
    throw e;
  }
  revalidatePath("/players");
  redirect(`/players/${playerId}`);
}

export async function createPlayerAction(_prev: PlayerFormState, formData: FormData) {
  return save("create", undefined, formData);
}

export async function updatePlayerAction(id: string, _prev: PlayerFormState, formData: FormData) {
  return save("edit", id, formData);
}

export async function setStatusAction(id: string, formData: FormData) {
  const user = await requirePermission("players:changeStatus");
  const status = formData.get("status");
  if (status !== "ACTIVE" && status !== "INACTIVE" && status !== "SUSPENDED") return;
  await setPlayerStatus(id, status, user.id);
  revalidatePath(`/players/${id}`);
}

export async function saveExternalRankingAction(
  playerId: string,
  _prev: string | undefined,
  formData: FormData,
): Promise<string> {
  const user = await requirePermission("players:edit");
  const parsed = externalRankingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return parsed.error.issues[0].message;
  const player = await prisma.player.findUnique({ where: { id: playerId } });
  if (!player) return "Player not found";
  const problem = externalRankingProblem(parsed.data, player);
  if (problem) return problem;
  const { system, ageGroup, eventType, ...rest } = parsed.data;
  await prisma.externalRanking.upsert({
    where: { playerId_system_ageGroup_eventType: { playerId, system, ageGroup, eventType } },
    create: { playerId, system, ageGroup, eventType, ...rest, updatedById: user.id },
    update: { ...rest, updatedById: user.id },
  });
  revalidatePath(`/players/${playerId}`);
  return "ok";
}

export async function deleteExternalRankingAction(playerId: string, id: string) {
  await requirePermission("players:edit");
  await prisma.externalRanking.deleteMany({ where: { id, playerId } });
  revalidatePath(`/players/${playerId}`);
}
