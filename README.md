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
| Manage veterans bands | ✓ | ✓ | | |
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
- Wheelchair tennis: wheelchair player flag, division (Men's/Women's or
  Quad) and classification status (pending, or confirmed by the Technical
  Manager or Admin).
- Other rankings: CAT (Tennis Africa) by age group (U12, U14, U16; several allowed),
  World Tennis Junior (ITF), ATP (men), WTA (women), ITF Wheelchair; each with
  rank, optional points, list date, singles or doubles.
- Status: active, inactive, suspended. Created/updated by and when.
- Possible duplicates (same names and date of birth) are flagged before saving.

## Age groups and rankings

- Rankings are kept separately for **Singles** and **Doubles**, one list per
  category: Boys/Girls U10, U12, U14, U16, U18 (`BS14`, `GD12`, ...),
  Men's/Women's Open (`MS`, `WD`, ...) and Veterans bands (`V35MS`, ...).
- **Competition age** = the age a player turns on their birthday in the
  current calendar year (year minus birth year).
- A player may enter their own age group and any group above it; juniors and
  veterans may also enter Open.
- **Veterans bands** are managed by the Technical Manager on the Age groups
  page: any number of bands, each with a minimum and optional maximum age and
  the genders it covers. Each band gets Singles and Doubles rankings.
- On 1 January, points in a group the player has outgrown stop counting
  (they stay in the player's history, marked "aged out").
- **Wheelchair** rankings (draft): Men's / Women's Wheelchair, Quad (mixed
  gender) and Boys / Girls U18 Wheelchair, Singles and Doubles (`WCMS`,
  `WCQD`, `WCBS18`, ...). Only players with a confirmed wheelchair
  classification may enter; Quad players may also enter Men's / Women's.
- Tournament grades: **A**, **B**, **C** carry points; **D** is non-ranking
  (recorded in history, 0 points).
- Current ranking per category = best 6 results in the last 52 weeks; ties go
  to fewer counted tournaments, then the best single result, else shared rank
  (`src/lib/rankings/compute.ts`). Points table (`PointsRule`) is versioned
  by `effectiveFrom`; values are the draft table, pending BTA sign-off.
- Shared rules: `src/lib/age-groups.ts` (eligibility), `src/lib/categories.ts`.

## Layout

- `prisma/schema.prisma`: data model. `prisma/seed.ts`: seed data.
- `src/auth.ts`, `src/auth.config.ts`, `src/middleware.ts`: login and route protection.
- `src/lib/`: roles, player codes, validation, ranking logic.
- `src/lib/draws/`, `src/lib/import/`: reserved for tournament draws and player import.
- `src/app/(app)/`: signed-in pages (players, rankings, staff accounts).
