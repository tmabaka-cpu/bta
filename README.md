# BTA Tournament and Ranking System

Tournament and player ranking management for the Botswana Tennis Association.

Phase 1 (this branch): staff login with four roles, player master files with
unique player codes, player history and current ranking.

## Stack

Next.js 15 (App Router, TypeScript), PostgreSQL with Prisma, Auth.js v5
(email + password), Tailwind CSS, Vitest.

## Run it locally

```bash
cp .env.example .env          # then set AUTH_SECRET (npx auth secret)
docker compose up -d          # Postgres on localhost:5432
npm install
npx prisma migrate dev        # create tables
npm run db:seed               # staff accounts, categories, points table, sample players
npm run dev                   # http://localhost:3000
```

Seeded staff accounts (password `ChangeMe123!` unless `SEED_PASSWORD` is set;
change them before any real use):

| Email | Role |
| --- | --- |
| admin@bta.local | Admin |
| tech@bta.local | Technical Manager |
| tm@bta.local | Tournament Manager |
| referee@bta.local | Referee |

Tests: `npm test`.

## What each role can do (assumed, to confirm with BTA)

| | Admin | Technical Manager | Tournament Manager | Referee |
| --- | --- | --- | --- | --- |
| View players and rankings | ✓ | ✓ | ✓ | ✓ |
| Register new players | ✓ | ✓ | ✓ | |
| Edit player master files | ✓ | ✓ | | |
| Change player status | ✓ | ✓ | | |
| Manage staff accounts | ✓ | | | |

Defined in `src/lib/roles.ts`.

## Player master file

- **Player code**: `BTA` + 5-digit sequence (`BTA00001`), assigned on save
  inside the same transaction, never edited, no gaps from failed saves.
- Names, gender, date and place of birth, nationality.
- ID document: Omang, passport, birth certificate or other, with number.
  One player per document (unique). Omang must be 9 digits.
- Phone, alternative phone, email, emergency contact / guardian.
- Current village/town and district (list of Botswana districts), club.
- Status: active, inactive, suspended. Created/updated by and when.
- Possible duplicates (same names and date of birth) are flagged before saving.

## Rankings

`RankingPointEntry` holds one row per player, tournament and category; it is
both the player's history and the source of the ranking. Current ranking per
category = best 6 results in the last 52 weeks; ties go to fewer counted
tournaments, then the best single result, else the rank is shared
(`src/lib/rankings/compute.ts`). The points table (`PointsRule`) is versioned
by `effectiveFrom`. Values are the draft table, pending BTA sign-off.

## Layout

- `prisma/schema.prisma`: data model. `prisma/seed.ts`: seed data.
- `src/auth.ts`, `src/auth.config.ts`, `src/middleware.ts`: login and route protection.
- `src/lib/`: roles, player codes, validation, ranking logic.
- `src/lib/draws/`, `src/lib/import/`: reserved for tournament draws and player import.
- `src/app/(app)/`: signed-in pages (players, rankings, staff accounts).
