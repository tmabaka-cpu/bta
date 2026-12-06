import * as XLSX from "xlsx";
import { normalizeRows } from "./normalize";
import type { ImportRow } from "./types";

/**
 * Read the first sheet of an uploaded .xlsx, .xls or .csv file into import
 * rows. Server-side only. Uses SheetJS; install it from the SheetJS CDN
 * (the copy on the npm registry is outdated):
 *   npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
 */
export function readPlayerList(data: ArrayBuffer | Uint8Array, sheetName?: string): ImportRow[] {
  const wb = XLSX.read(data, { type: "array", cellDates: true, dense: true });
  const name = sheetName ?? wb.SheetNames[0];
  const sheet = wb.Sheets[name];
  if (!sheet) throw new Error(`Sheet "${name}" not found`);
  // Find the header row: the first row with at least two non-empty cells,
  // so a title line above the table is skipped.
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, blankrows: true });
  const headerIdx = grid.findIndex((r) => (r ?? []).filter((c) => String(c ?? "").trim() !== "").length >= 2);
  if (headerIdx < 0) return [];
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    range: headerIdx,
    raw: true,
    defval: null,
    blankrows: true,
  });
  return normalizeRows(records, headerIdx + 2);
}

/** Blank template for tournament managers. Returns .xlsx bytes. */
export function playerListTemplate(): Uint8Array {
  const ws = XLSX.utils.aoa_to_sheet([
    ["BTA Code", "First Name", "Surname", "ID Number", "Date of Birth", "Gender", "Club", "Seed"],
    ["BTA00001", "Kagiso", "Molefe", "123456789", "2010-03-25", "M", "Gaborone Tennis Club", 1],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Players");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
}
