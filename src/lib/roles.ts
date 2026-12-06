import type { Role } from "@prisma/client";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  TECHNICAL_MANAGER: "Technical Manager",
  TOURNAMENT_MANAGER: "Tournament Manager",
  REFEREE: "Referee",
};

export type Permission =
  | "players:view"
  | "players:create"
  | "players:edit"
  | "players:changeStatus"
  | "users:manage"
  | "rankings:view"
  | "tournaments:view"
  | "tournaments:manage"
  | "settings:edit";

// Phase 1 permission matrix. ASSUMPTION, to confirm with BTA:
// - Admin: everything, including staff accounts.
// - Technical Manager (overseer): full control of player master files and
//   age group settings (veterans bands).
// - Tournament Manager: can view and register new players (e.g. at a
//   tournament), but not edit existing master files or change status.
// - Referee: read only.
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
  ],
  TOURNAMENT_MANAGER: [
    "players:view",
    "players:create",
    "rankings:view",
    "tournaments:view",
    "tournaments:manage",
  ],
  REFEREE: ["players:view", "rankings:view", "tournaments:view"],
};

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return MATRIX[role].includes(permission);
}
