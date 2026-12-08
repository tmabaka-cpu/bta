import type { Gender, ImportRow } from "./types";

/** Column headers we recognise, after lower-casing and removing spaces/punctuation. */
const HEADER_ALIASES: Record<keyof Omit<ImportRow, "rowNumber" | "parseIssues" | "raw">, string[]> = {
  code: ["code", "playercode", "btacode", "btano", "btanumber", "playerid", "playerno", "membershipno"],
  firstName: ["firstname", "firstnames", "givenname", "forename", "forenames"],
  lastName: ["lastname", "surname", "familyname"],
  fullName: ["fullname", "name", "player", "playername", "names", "fullnames"],
  idNumber: ["idnumber", "omang", "omangno", "omangnumber", "id", "idno", "nationalid", "passport", "passportno", "passportnumber", "identitydocument", "identityno", "birthcertificate", "birthcertificateno"],
  dateOfBirth: ["dateofbirth", "dob", "birthdate", "birthday"],
  gender: ["gender", "sex"],
  club: ["club", "clubname", "team"],
  seed: ["seed", "seeding", "seedno"],
  pair: ["pair", "pairno", "pairnumber", "pairid", "doublespair", "partnership"],
};

export const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

export function mapHeaders(headers: string[]): Map<string, keyof typeof HEADER_ALIASES> {
  const out = new Map<string, keyof typeof HEADER_ALIASES>();
  const taken = new Set<string>();
  for (const h of headers) {
    const k = headerKey(h);
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (!taken.has(field) && aliases.includes(k)) {
        out.set(h, field as keyof typeof HEADER_ALIASES);
        taken.add(field);
        break;
      }
    }
  }
  return out;
}

const str = (v: unknown): string | undefined => {
  if (v === null || v === undefined) return undefined;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s === "" ? undefined : s;
};

/** Excel stores dates as days since 1899-12-30. */
function fromExcelSerial(n: number): Date {
  return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
}

function utcDate(y: number, m: number, d: number): Date | undefined {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
  return dt;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Parse a date cell. Accepts real dates, Excel serial numbers, ISO
 * (2010-03-25), day-first (25/03/2010, 25-03-2010, 25.03.2010) and
 * "25 Mar 2010". Slash dates are read day-first, as written in Botswana.
 */
export function parseDate(v: unknown): Date | undefined {
  if (v instanceof Date) {
    return isNaN(v.getTime()) ? undefined : utcDate(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  if (typeof v === "number") return v > 0 && v < 100000 ? fromExcelSerial(v) : undefined;
  const s = str(v);
  if (!s) return undefined;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return utcDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += y > new Date().getUTCFullYear() % 100 ? 1900 : 2000;
    return utcDate(y, +m[2], +m[1]);
  }
  m = s.match(/^(\d{1,2})[\s-]([A-Za-z]+)[\s-,]+(\d{4})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) return utcDate(+m[3], mi + 1, +m[1]);
  }
  if (/^\d+(\.\d+)?$/.test(s)) return fromExcelSerial(Number(s));
  return undefined;
}

export function parseGender(v: unknown): Gender | undefined | "INVALID" {
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  if (["m", "male", "man", "boy", "boys", "men"].includes(s)) return "MALE";
  if (["f", "female", "woman", "girl", "girls", "women", "w"].includes(s)) return "FEMALE";
  return "INVALID";
}

/** Strip spaces and dashes; Omang numbers are often typed with spaces. */
export const normalizeId = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();

/** Turn spreadsheet records (header -> cell) into cleaned import rows. */
export function normalizeRows(records: Record<string, unknown>[], firstDataRow = 2): ImportRow[] {
  const headers = [...new Set(records.flatMap((r) => Object.keys(r)))];
  const map = mapHeaders(headers);
  const rows: ImportRow[] = [];
  records.forEach((rec, i) => {
    const row: ImportRow = { rowNumber: firstDataRow + i, parseIssues: [], raw: rec };
    let anyValue = false;
    for (const [header, field] of map) {
      const v = rec[header];
      if (str(v) === undefined && !(v instanceof Date)) continue;
      anyValue = true;
      switch (field) {
        case "dateOfBirth": {
          const d = parseDate(v);
          if (d) row.dateOfBirth = d;
          else
            row.parseIssues.push({
              code: "INVALID_DATE",
              severity: "WARNING",
              field: "dateOfBirth",
              importValue: String(v),
              message: `Date of birth "${String(v)}" is not a date we can read`,
            });
          break;
        }
        case "gender": {
          const g = parseGender(v);
          if (g === "INVALID")
            row.parseIssues.push({
              code: "INVALID_GENDER",
              severity: "WARNING",
              field: "gender",
              importValue: String(v),
              message: `Gender "${String(v)}" is not recognised`,
            });
          else row.gender = g;
          break;
        }
        case "seed": {
          const n = Number(str(v));
          if (Number.isInteger(n) && n > 0) row.seed = n;
          else
            row.parseIssues.push({
              code: "INVALID_SEED",
              severity: "ERROR",
              field: "seed",
              importValue: String(v),
              message: `Seed "${String(v)}" must be a whole number from 1`,
            });
          break;
        }
        case "idNumber":
          row.idNumber = normalizeId(str(v)!);
          break;
        case "code":
          row.code = str(v)!.toUpperCase().replace(/\s/g, "");
          break;
        default:
          row[field] = str(v);
      }
    }
    if (anyValue) rows.push(row); // skip blank lines
  });
  return rows;
}

