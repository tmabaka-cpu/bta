import { prisma } from "@/lib/db";
import { veteransCategoriesFor } from "@/lib/categories";

export type BandInput = {
  name: string;
  minAge: number;
  maxAge: number | null;
  includeMen: boolean;
  includeWomen: boolean;
  active: boolean;
};

export function validateBand(b: BandInput): string | null {
  if (!b.name.trim()) return "Give the band a name, e.g. 35+";
  if (!Number.isInteger(b.minAge) || b.minAge < 19 || b.minAge > 99) return "Minimum age must be 19 to 99";
  if (b.maxAge !== null && (!Number.isInteger(b.maxAge) || b.maxAge < b.minAge || b.maxAge > 120)) {
    return "Maximum age must be blank or at least the minimum age";
  }
  if (!b.includeMen && !b.includeWomen) return "Include at least Men or Women";
  return null;
}

/**
 * Creates or updates a band and keeps its Singles/Doubles categories in step
 * (ages, names, active flags). Category codes stay fixed so history is kept.
 */
export async function saveBand(id: string | null, input: BandInput) {
  return prisma.$transaction(async (tx) => {
    const band = id
      ? await tx.veteransBand.update({ where: { id }, data: input })
      : await tx.veteransBand.create({ data: input });
    const existing = await tx.rankingCategory.findFirst({ where: { veteransBandId: band.id } });
    // Code key: taken from the first category if any, else from the band's
    // ages when created (35+ -> "35", 35-44 -> "35-44"), made unique.
    let key = existing?.code.replace(/^V/, "").replace(/[MW][SD]$/, "");
    if (!key) {
      const base = `${band.minAge}${band.maxAge ? `-${band.maxAge}` : ""}`;
      key = base;
      for (let i = 2; await tx.rankingCategory.findFirst({ where: { code: { startsWith: `V${key}` } } }); i++) {
        key = `${base}_${i}`;
      }
    }
    for (const c of veteransCategoriesFor(band, key)) {
      await tx.rankingCategory.upsert({ where: { code: c.code }, create: c, update: c });
    }
    return band;
  });
}
