-- Singles/doubles rankings, age group kinds with min/max age, grade D
-- (non-ranking) and Technical-Manager-managed veterans bands.
-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('SINGLES', 'DOUBLES');

-- CreateEnum
CREATE TYPE "AgeGroupKind" AS ENUM ('JUNIOR', 'OPEN', 'VETERANS');

-- AlterEnum
ALTER TYPE "TournamentGrade" ADD VALUE 'D';

-- AlterTable
-- Existing categories were all singles; those with maxAge are junior.
ALTER TABLE "RankingCategory" ADD COLUMN "ageGroupKind" "AgeGroupKind",
ADD COLUMN "eventType" "EventType" NOT NULL DEFAULT 'SINGLES',
ADD COLUMN "minAge" INTEGER,
ADD COLUMN "veteransBandId" TEXT;
UPDATE "RankingCategory" SET "ageGroupKind" = CASE WHEN "maxAge" IS NULL THEN 'OPEN'::"AgeGroupKind" ELSE 'JUNIOR'::"AgeGroupKind" END;
ALTER TABLE "RankingCategory" ALTER COLUMN "ageGroupKind" SET NOT NULL,
ALTER COLUMN "eventType" DROP DEFAULT;

-- CreateTable
CREATE TABLE "VeteransBand" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minAge" INTEGER NOT NULL,
    "maxAge" INTEGER,
    "includeMen" BOOLEAN NOT NULL DEFAULT true,
    "includeWomen" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VeteransBand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VeteransBand_name_key" ON "VeteransBand"("name");

-- AddForeignKey
ALTER TABLE "RankingCategory" ADD CONSTRAINT "RankingCategory_veteransBandId_fkey" FOREIGN KEY ("veteransBandId") REFERENCES "VeteransBand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
