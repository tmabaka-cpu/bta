import type { Role } from "@prisma/client";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  TECHNICAL_MANAGER: "Technical Manager",
  TOURNAMENT_MANAGER: "Tournament Manager",
  REFEREE: "Referee",
  PLAYER: "Player",
};

export const STAFF_ROLES = ["ADMIN", "TECHNICAL_MANAGER", "TOURNAMENT_MANAGER", "REFEREE"] as const;

export type Permission =
  | "players:view"
  | "players:create"
  | "players:edit"
  | "players:changeStatus"
  | "users:manage"
  | "rankings:view"
  | "tournaments:view"
  | "tournaments:manage"
  | "settings:edit"
  | "accounts:invite" // create / disable player portal accounts
  | "entries:review"; // approve or reject players' online entry requests

// Phase 1 permission matrix. ASSUMPTION, to confirm with BTA:
// - Admin: everything, including staff accounts.
// - Technical Manager (overseer): full control of player master files and
//   age group settings (veterans bands).
// - Tournament Manager: can view and register new players (e.g. at a
//   tournament), but not edit existing master files or change status.
// - Referee: read only.
// - Player portal accounts: Admin and Technical Manager invite and disable
//   them. Online entry requests: whoever manages tournaments reviews them.
// - PLAYER: no staff permissions at all; the portal (/me) checks its own
//   access and only ever shows the signed-in player's own file.
// - Tournaments (create, events, entries, imports, draws): Admin, Technical
//   Manager and Tournament Manager. Referees can view.
const MATRIX: Record<Role, Permission[]> = {
  ADMIN: [
    "players:view",
    "players:create",
    "players:edit",
    "players:changeStatus",
    "users:manage",
    "rankings:view",
    "tournaments:view",
    "tournaments:manage",
    "settings:edit",
    "accounts:invite",
    "entries:review",
  ],
  TECHNICAL_MANAGER: [
    "players:view",
    "players:create",
    "players:edit",
    "players:changeStatus",
    "rankings:view",
    "tournaments:view",
    "tournaments:manage",
    "settings:edit",
    "accounts:invite",
    "entries:review",
  ],
  TOURNAMENT_MANAGER: [
    "players:view",
    "players:create",
    "rankings:view",
    "tournaments:view",
    "tournaments:manage",
    "entries:review",
  ],
  REFEREE: ["players:view", "rankings:view", "tournaments:view"],
  PLAYER: [],
};

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return MATRIX[role].includes(permission);
}
