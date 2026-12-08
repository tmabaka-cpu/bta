import { prisma } from "@/lib/db";
import { flagPlayerEntries } from "@/lib/rankings/compute";
import { getCategoryRanking } from "@/lib/rankings/queries";
import { isEligibleForCategory } from "@/lib/age-groups";

/**
 * A player's history grouped by ranking category, with what counts toward
 * the ranking and their current rank. Used by the staff player page and the
 * player portal.
 */
export async function playerStandings(playerId: string, year: number = new Date().getUTCFullYear()) {
  const p = await prisma.player.findUniqueOrThrow({
    where: { id: playerId },
    include: {
      rankingPoints: { include: { tournament: true, category: true }, orderBy: { tournamentEndDate: "desc" } },
    },
  });
  const categories = [...new Set(p.rankingPoints.map((e) => e.categoryCode))].sort();
  return Promise.all(
    categories.map(async (code) => {
      const raw = p.rankingPoints.filter((e) => e.categoryCode === code);
      const agedOut = !isEligibleForCategory(p, raw[0].category, year);
      const entries = flagPlayerEntries(raw.map((e) => ({ ...e, agedOut })));
      const table = await getCategoryRanking(code);
      const row = table.find((r) => r.playerId === p.id);
      return {
        code,
        name: raw[0].category.name,
        eventType: raw[0].category.eventType,
        entries,
        rank: row?.rank,
        of: table.length,
        total: row?.totalPoints ?? 0,
      };
    }),
  );
}

export type Standing = Awaited<ReturnType<typeof playerStandings>>[number];

export function countsReason(e: { counted: boolean; expired: boolean; agedOut: boolean; points: number; finish: string }) {
  if (e.counted) return "Yes";
  if (e.finish === "QUALIFYING") return "No, qualifying only";
  if (e.points === 0) return "No, non-ranking event";
  if (e.agedOut) return "No, no longer in this age group or division";
  if (e.expired) return "No, older than 52 weeks";
  return "No, outside best 6";
}
