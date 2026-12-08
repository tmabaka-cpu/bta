// When players may request entry online. Pure, so it can be unit tested.

/** Today's date in Botswana (UTC+2, no daylight saving), as a UTC-midnight Date. */
export function botswanaToday(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

export type EntryWindowTournament = {
  onlineEntries: boolean;
  entryDeadline: Date | null;
  startDate: Date;
  status: string;
};

/**
 * Why online entries are closed, or null if open. Without a deadline,
 * entries close the day before the tournament starts.
 */
export function entriesClosedReason(t: EntryWindowTournament, today: Date = botswanaToday()): string | null {
  if (!t.onlineEntries) return "Online entries are not open for this tournament";
  if (t.status !== "DRAFT") return "Entries have closed: the draws are being made";
  const lastDay = t.entryDeadline ?? new Date(t.startDate.getTime() - 24 * 60 * 60 * 1000);
  if (today.getTime() > lastDay.getTime()) return "The entry deadline has passed";
  return null;
}

export function lastEntryDay(t: EntryWindowTournament): Date {
  return t.entryDeadline ?? new Date(t.startDate.getTime() - 24 * 60 * 60 * 1000);
}
