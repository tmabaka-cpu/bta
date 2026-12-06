"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/session";
import { saveBand, validateBand } from "@/lib/veterans";

export async function saveBandAction(id: string | null, _prev: string | undefined, formData: FormData) {
  await requirePermission("settings:edit");
  const maxRaw = String(formData.get("maxAge") ?? "").trim();
  const input = {
    name: String(formData.get("name") ?? "").trim(),
    minAge: Number(formData.get("minAge")),
    maxAge: maxRaw === "" ? null : Number(maxRaw),
    includeMen: formData.get("includeMen") === "on",
    includeWomen: formData.get("includeWomen") === "on",
    active: id === null ? true : formData.get("active") === "on",
  };
  const problem = validateBand(input);
  if (problem) return problem;
  try {
    await saveBand(id, input);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return "A band with this name already exists";
    }
    throw e;
  }
  revalidatePath("/settings");
  revalidatePath("/rankings");
  return "ok";
}
