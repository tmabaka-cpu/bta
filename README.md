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

## Tournaments, entries and draws

- **Tournaments**: name, grade, dates, venue, status. Each category played
  is an *event* with its own entry list and draw.
- **Entries**: add players one at a time by BTA code, or import a list.
  Seeds are set on the entries table. Changing entries or seeds clears an
  unlocked draw so it never goes stale.
- **Player list import** (`src/lib/import`): Excel (.xlsx) or CSV, first
  sheet, up to 1,000 rows. A template is at `/api/tournaments/template`.
  Columns are recognised by common header names (BTA Code, First Name,
  Surname, Omang / ID Number, Date of Birth, Gender, Club, Seed). Each row is
  matched to the master files by BTA code, then ID number, then name plus
  date of birth, and given a status:
  - *Ready*: matches exactly, entered.
  - *Check*: matched, but name, date of birth, gender, ID or club differs,
    or matched by name only; entered only if ticked.
  - *Blocked*: not in the master files, unknown code, code and ID belong to
    different players, listed twice, suspended, wrong gender for the
    category, or outside the age limits.
  Every upload is kept with its results for audit.
- **Age eligibility**: the age a player reaches on their birthday in the
  tournament's calendar year. Juniors may play up (an older age group) but
  not down. A category's `minAge` (e.g. veterans) is also checked.
- **Draws** (`src/lib/draws`, pure functions with tests):
  - *Knockout*: bracket rounded up to a power of two; seed 1 at the top,
    seed 2 at the bottom; seeds 3–4, 5–8 drawn by lot within their band;
    byes to the top seeds; unseeded players by lot.
  - *Round robin*: seeds spread across groups in snake order, everyone
    plays everyone (circle method). Standings: wins, then head-to-head for
    two level, sets % then games % for three or more.
  - *Mixed*: round robin groups, then a knockout. Group winners are placed
    as seeds (A1 top, B1 bottom), byes go to group winners, and runners-up
    are placed to avoid their own group winner until as late as possible.
  - The lot number (random seed) is stored, so a draw can be reproduced.
    Lock a draw when play starts.
