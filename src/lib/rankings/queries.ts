import { prisma } from "@/lib/db";
import { isEligibleForCategory } from "@/lib/age-groups";
import { computeRanking, DEFAULT_RANKING_RULES, type RankingRules } from "./compute";

/** Current ranking table for one category. */
export async function getCategoryRanking(
  categoryCode: string,
  asOf: Date = new Date(),
  rules: RankingRules = DEFAULT_RANKING_RULES,
) {
  const category = await prisma.rankingCategory.findUnique({ where: { code: categoryCode } });
  if (!category) return [];
  const since = new Date(asOf.getTime() - rules.windowWeeks * 7 * 24 * 60 * 60 * 1000);
  const entries = await prisma.rankingPointEntry.findMany({
    where: { categoryCode, tournamentEndDate: { gte: since, lte: asOf } },
    select: {
      playerId: true,
      tournamentId: true,
      tournamentEndDate: true,
      points: true,
      player: {
        select: { dateOfBirth: true, gender: true, wheelchair: true, wheelchairDivision: true, wheelchairStatus: true },
      },
    },
  });
  const year = asOf.getUTCFullYear();
  return computeRanking(
    entries.map(({ player, ...e }) => ({
      ...e,
      // Not eligible this year (outgrown age group, or wheelchair status removed).
      agedOut: !isEligibleForCategory(player, category, year),
    })),
    asOf,
    rules,
  );
}
