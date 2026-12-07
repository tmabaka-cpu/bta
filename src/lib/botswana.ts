// Administrative districts of Botswana, including the town/city councils
// that are treated as separate districts in official statistics.
export const DISTRICTS = [
  "Central",
  "Chobe",
  "Francistown",
  "Gaborone",
  "Ghanzi",
  "Jwaneng",
  "Kgalagadi",
  "Kgatleng",
  "Kweneng",
  "Lobatse",
  "North-East",
  "North-West",
  "Orapa",
  "Selebi-Phikwe",
  "South-East",
  "Southern",
  "Sowa Town",
] as const;

export const ID_TYPE_LABELS = {
  OMANG: "Omang (National ID)",
  PASSPORT: "Passport",
  BIRTH_CERTIFICATE: "Birth certificate",
  OTHER: "Other",
} as const;

export const FINISH_LABELS = {
  WINNER: "Winner",
  RUNNER_UP: "Runner-up",
  SEMI_FINAL: "Semi-final",
  QUARTER_FINAL: "Quarter-final",
  ROUND_OF_16: "Round of 16",
  ROUND_OF_32: "Round of 32",
  ROUND_OF_64: "Round of 64",
  ROUND_OF_128: "Round of 128",
  QUALIFYING: "Lost in qualifying",
  ROUND_ROBIN: "Round robin stage",
  PARTICIPATION: "Participation",
} as const;

export function ageOn(dob: Date, on: Date = new Date()): number {
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  const m = on.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < dob.getUTCDate())) age--;
  return age;
}
