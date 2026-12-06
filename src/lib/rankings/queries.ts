import { prisma } from "@/lib/db";
import { computeRanking, DEFAULT_RANKING_RULES, type RankingRules } from "./compute";

/** Current ranking table for one category. */
export async function getCategoryRanking(
  categoryCode: string,
  asOf: Date = new Date(),
  rules: RankingRules = DEFAULT_RANKING_RULES,
) {
  const since = new Date(asOf.getTime() - rules.windowWeeks * 7 * 24 * 60 * 60 * 1000);
  const entries = await prisma.rankingPointEntry.findMany({
    where: { categoryCode, tournamentEndDate: { gte: since, lte: asOf } },
    select: { playerId: true, tournamentId: true, tournamentEndDate: true, points: true },
  });
  return computeRanking(entries, asOf, rules);
}
