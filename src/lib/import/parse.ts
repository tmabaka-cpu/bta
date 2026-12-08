import { readSheet } from "read-excel-file/node";
import writeExcelFile from "write-excel-file/node";
import { parseCsv } from "./csv";
import { mapHeaders, normalizeRows } from "./normalize";
import type { ImportRow } from "./types";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 1000;

type Cell = string | number | boolean | Date | null | undefined;

/** Turn a grid into header -> value records, skipping any title lines above the table. */
export function gridToRows(grid: Cell[][]): ImportRow[] {
  const filled = (r: Cell[] | undefined) => (r ?? []).filter((c) => c !== null && c !== undefined && String(c).trim() !== "").length;
  // Header row: the first row with a column name we recognise (so a single
  // "BTA Code" column works), else the first row with two or more cells.
  const recognised = (r: Cell[] | undefined) =>
    mapHeaders((r ?? []).filter((c) => c !== null && c !== undefined).map(String)).size > 0;
  let headerIdx = grid.slice(0, 20).findIndex(recognised);
  if (headerIdx < 0) headerIdx = grid.findIndex((r) => filled(r) >= 2);
  if (headerIdx < 0) return [];
  const headers = grid[headerIdx].map((h, i) => (h === null || h === undefined || String(h).trim() === "" ? `Column ${i + 1}` : String(h).trim()));
  const body = grid.slice(headerIdx + 1);
  if (body.length > MAX_IMPORT_ROWS) throw new Error(`The file has more than ${MAX_IMPORT_ROWS} rows`);
  const records = body.map((r) => Object.fromEntries(headers.map((h, i) => [h, r?.[i] ?? null])));
  // Spreadsheet row numbers are 1-based: header is row headerIdx + 1.
  return normalizeRows(records, headerIdx + 2);
}

/**
 * Read an uploaded player list (.xlsx or .csv). Server-side only.
 * Reads the first sheet of a workbook. Old .xls files must be saved as .xlsx or CSV first.
 */
export async function readPlayerList(data: Uint8Array, fileName: string): Promise<ImportRow[]> {
  if (data.byteLength > MAX_IMPORT_BYTES) throw new Error("The file is larger than 2 MB");
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    return gridToRows(parseCsv(new TextDecoder("utf-8").decode(data)));
  }
  if (lower.endsWith(".xls")) {
    throw new Error("Old .xls files are not supported. In Excel, use Save As and choose .xlsx or CSV");
  }
  if (!lower.endsWith(".xlsx")) throw new Error("Upload an Excel (.xlsx) or CSV file");
  const grid = (await readSheet(Buffer.from(data), { worker: false })) as Cell[][];
  return gridToRows(grid);
}

export const TEMPLATE_HEADERS = ["BTA Code", "First Name", "Surname", "ID Number", "Date of Birth", "Gender", "Club", "Seed", "Pair"];

/**
 * Blank template for tournament managers, as .xlsx bytes. "Pair" is only
 * used for doubles: give both partners the same pair value (e.g. 1, 2, 3).
 */
export async function playerListTemplate(): Promise<Buffer> {
  const data = [
    TEMPLATE_HEADERS,
    ["BTA00001", "Kagiso", "Molefe", "123456789", new Date(Date.UTC(2012, 2, 25)), "M", "Gaborone Tennis Club", 1, null],
  ];
  return writeExcelFile(data, {
    sheet: "Players",
    dateFormat: "yyyy-mm-dd",
    columns: TEMPLATE_HEADERS.map(() => ({ width: 18 })),
  }).toBuffer();
}
