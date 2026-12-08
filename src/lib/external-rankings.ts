import { z } from "zod";
import type { ExternalRankingSystem, Gender } from "@prisma/client";

export const EXTERNAL_SYSTEM_LABELS: Record<ExternalRankingSystem, string> = {
  CAT: "CAT (Tennis Africa)",
  WORLD_TENNIS_JUNIOR: "World Tennis Junior (ITF)",
  ATP: "ATP",
  WTA: "WTA",
  ITF_WHEELCHAIR: "ITF Wheelchair",
};

// CAT junior ranking age groups (confirmed by Thabiso: CAT has no U18 list).
export const CAT_AGE_GROUPS = ["U12", "U14", "U16"] as const;

export const externalRankingSchema = z
  .object({
    system: z.enum(["CAT", "WORLD_TENNIS_JUNIOR", "ATP", "WTA", "ITF_WHEELCHAIR"]),
    ageGroup: z.string().trim().default(""),
    eventType: z.enum(["SINGLES", "DOUBLES"]).default("SINGLES"),
    rank: z.coerce.number().int().min(1, "Rank must be 1 or more"),
    points: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? Number(v) : null))
      .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Points must be a whole number"),
    asOf: z.coerce.date({ message: "Enter the date of the ranking list" }),
  })
  .superRefine((r, ctx) => {
    if (r.system === "CAT" && !(CAT_AGE_GROUPS as readonly string[]).includes(r.ageGroup)) {
      ctx.addIssue({ code: "custom", path: ["ageGroup"], message: "Choose the CAT age group" });
    }
  })
  .transform((r) => ({ ...r, ageGroup: r.system === "CAT" ? r.ageGroup : "" }));

export type ExternalRankingInput = z.infer<typeof externalRankingSchema>;

/** Player-dependent checks: ATP is for men, WTA for women, ITF Wheelchair for wheelchair players. */
export function externalRankingProblem(
  input: Pick<ExternalRankingInput, "system">,
  player: { gender: Gender; wheelchair: boolean },
): string | null {
  if (input.system === "ATP" && player.gender !== "MALE") return "ATP rankings are for male players";
  if (input.system === "WTA" && player.gender !== "FEMALE") return "WTA rankings are for female players";
  if (input.system === "ITF_WHEELCHAIR" && !player.wheelchair) return "Mark the player as a wheelchair player first";
  return null;
}

/** Systems that apply to this player, for the dropdown. */
export function systemsFor(player: { gender: Gender; wheelchair: boolean }): ExternalRankingSystem[] {
  return (Object.keys(EXTERNAL_SYSTEM_LABELS) as ExternalRankingSystem[]).filter(
    (s) => externalRankingProblem({ system: s }, player) === null,
  );
}
