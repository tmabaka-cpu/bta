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
| player@bta.local | Player (sample player BTA00001; can also sign in with the code) |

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
| Invite / disable player accounts | ✓ | ✓ | | |
| Approve online entry requests | ✓ | ✓ | ✓ | |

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
- **Age eligibility** uses `src/lib/age-groups.ts`: age = the age a player
  turns on their birthday in the tournament's year. Players may enter their
  own age group or any older one; juniors and veterans may enter Open;
  veterans bands use the min/max ages set on /settings.
- **Doubles**: an entry is a pair (`TournamentEntry.partnerId`). In an
  import, put one player per row and give partners the same value in the
  Pair column; both partners are checked, and a pair is entered only if both
  rows are ready (or ticked). Draws treat each pair as one entrant.
- **Wheelchair events** (categories with a wheelchair division): only
  players with a confirmed wheelchair classification can enter; Quad events
  need a Quad player, and Quad players may also enter Men's/Women's
  wheelchair events (rule in `src/lib/age-groups.ts`).
- **Grade D** tournaments (no ranking points) are created and drawn the same way.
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
  - BTA rules (`src/lib/draws/rules.ts`): knockout from 9 entries, with a
    16, 32, 64 or 128 draw; above 128 a qualifying round of unseeded players
    drawn by lot. Round robin / mixed only up to 16 entries; 8 or fewer must
    use them. Seeds: a quarter of the knockout draw size, or one per group,
    in current-ranking order ("Seed from rankings", or automatic when no
    seeds are set). Doubles pairs rank by combined points.
  - The lot number (random seed) is stored, so a draw can be reproduced.
    Lock a draw when play starts.

## Player accounts (player portal)

- A player account is linked to exactly one player master file. Players sign in with their email or BTA code and only reach `/me`: their own file (ID number partly hidden), history, current ranking, other rankings, ranking lists for their categories (name, code, club, points only) and online entries. Staff can't open `/me` and players can't open staff pages (`src/auth.config.ts`); portal pages always read the player from the session, never from the URL (`requirePlayer` in `src/lib/session.ts`).
- Accounts are created by invitation: Admin or Technical Manager opens a player file and sends an invite (or bulk-invites from **Player accounts**). The email link (7 days) lets the player set a password. "Forgot password" sends a 1-hour reset link and answers the same whether or not the account exists. Tokens are stored hashed (`src/lib/accounts`).
- Emails go through Resend's HTTP API when `RESEND_API_KEY` is set; otherwise they are printed to the server log. Set `APP_URL` so links point at the right host.
- Online entries: on a tournament page, turn on **Take online entries**, optionally set a last day (default: the day before the start) and whether eligible entries are accepted without approval. Requests get the same checks as staff entries and imports (age group, gender, wheelchair, status, already entered). Doubles requests name the partner's BTA code. A Tournament Manager approves (creates the entry, source ONLINE) or rejects with a reason; the player is emailed either way and sees the result under **Tournaments**. Players can withdraw a request before it is decided. Code: `src/lib/tournaments/entry-requests.ts`.
