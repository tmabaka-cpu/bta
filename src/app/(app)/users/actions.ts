"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";

const userSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  role: z.enum(["ADMIN", "TECHNICAL_MANAGER", "TOURNAMENT_MANAGER", "REFEREE"]),
  password: z.string().min(10, "Use at least 10 characters"),
});

export async function createUserAction(_prev: string | undefined, formData: FormData) {
  await requirePermission("users:manage");
  const parsed = userSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return parsed.error.issues[0].message;
  const { password, ...rest } = parsed.data;
  try {
    await prisma.user.create({ data: { ...rest, passwordHash: await bcrypt.hash(password, 12) } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return "An account with this email already exists";
    }
    throw e;
  }
  revalidatePath("/users");
  return "ok";
}

export async function toggleActiveAction(id: string) {
  const me = await requirePermission("users:manage");
  if (id === me.id) return; // cannot lock yourself out
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || u.role === "PLAYER") return; // player accounts: /accounts
  await prisma.user.update({ where: { id }, data: { active: !u.active } });
  revalidatePath("/users");
}

export async function resetPasswordAction(id: string, formData: FormData) {
  await requirePermission("users:manage");
  const pw = String(formData.get("password") ?? "");
  if (pw.length < 10) return;
  await prisma.user.update({ where: { id, role: { not: "PLAYER" } }, data: { passwordHash: await bcrypt.hash(pw, 12) } });
  revalidatePath("/users");
}
