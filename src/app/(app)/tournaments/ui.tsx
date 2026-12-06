import type { DrawFormat, TournamentStatus } from "@prisma/client";

export const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const STATUS_LABELS: Record<TournamentStatus, string> = {
  DRAFT: "Setting up",
  DRAWS_MADE: "Draws made",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const FORMAT_LABELS: Record<DrawFormat, string> = {
  KNOCKOUT: "Knockout",
  ROUND_ROBIN: "Round robin",
  MIXED: "Mixed (round robin, then knockout)",
};

/** Error or success message passed back in the URL by the server actions. */
export function Flash({ error, notice }: { error?: string; notice?: string }) {
  if (error) return <p className="alert mb-4 error">{error}</p>;
  if (notice) return <p className="notice mb-4">{notice}</p>;
  return null;
}
