-- CreateEnum
CREATE TYPE "WheelchairDivision" AS ENUM ('OPEN', 'QUAD');

-- CreateEnum
CREATE TYPE "WheelchairStatus" AS ENUM ('PENDING', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "ExternalRankingSystem" AS ENUM ('CAT', 'WORLD_TENNIS_JUNIOR', 'ATP', 'WTA', 'ITF_WHEELCHAIR');

-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "wheelchair" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "wheelchairDivision" "WheelchairDivision",
ADD COLUMN     "wheelchairStatus" "WheelchairStatus";

-- AlterTable
ALTER TABLE "RankingCategory" ADD COLUMN     "wheelchairDivision" "WheelchairDivision";

-- CreateTable
CREATE TABLE "ExternalRanking" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "system" "ExternalRankingSystem" NOT NULL,
    "ageGroup" TEXT NOT NULL DEFAULT '',
    "eventType" "EventType" NOT NULL DEFAULT 'SINGLES',
    "rank" INTEGER NOT NULL,
    "points" INTEGER,
    "asOf" DATE NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "ExternalRanking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExternalRanking_playerId_system_ageGroup_eventType_key" ON "ExternalRanking"("playerId", "system", "ageGroup", "eventType");

-- AddForeignKey
ALTER TABLE "ExternalRanking" ADD CONSTRAINT "ExternalRanking_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
