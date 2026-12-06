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
  | "settings:edit";

// Phase 1 permission matrix. ASSUMPTION, to confirm with BTA:
// - Admin: everything, including staff accounts.
// - Technical Manager (overseer): full control of player master files and
//   age group settings (veterans bands).
// - Tournament Manager: can view and register new players (e.g. at a
//   tournament), but not edit existing master files or change status.
// - Referee: read only.
const MATRIX: Record<Role, Permission[]> = {
  ADMIN: [
    "players:view",
    "players:create",
    "players:edit",
    "players:changeStatus",
    "users:manage",
    "rankings:view",
    "settings:edit",
  ],
  TECHNICAL_MANAGER: [
    "players:view",
    "players:create",
    "players:edit",
    "players:changeStatus",
    "rankings:view",
    "settings:edit",
  ],
  TOURNAMENT_MANAGER: ["players:view", "players:create", "rankings:view"],
  REFEREE: ["players:view", "rankings:view"],
};

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return MATRIX[role].includes(permission);
}
