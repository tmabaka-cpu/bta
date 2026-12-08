import { z } from "zod";
import { DISTRICTS } from "@/lib/botswana";

const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

// Botswana phone numbers: 7 or 8 digits, optional +267 / 267 prefix.
const phone = optional.refine(
  (v) => v === undefined || /^(\+?267)?\s?[0-9][0-9 ]{6,9}$/.test(v),
  "Enter a valid phone number, e.g. +267 71 234 567",
);

export const playerSchema = z
  .object({
    firstName: z.string().trim().min(1, "First name is required"),
    middleName: optional,
    lastName: z.string().trim().min(1, "Surname is required"),
    gender: z.enum(["MALE", "FEMALE"], { message: "Choose a gender" }),
    dateOfBirth: z.coerce
      .date({ message: "Enter a valid date of birth" })
      .refine((d) => d <= new Date(), "Date of birth cannot be in the future")
      .refine((d) => d.getUTCFullYear() >= 1920, "Check the year of birth"),
    placeOfBirth: optional,
    nationality: z.string().trim().min(1).default("Botswana"),
    idType: z.enum(["OMANG", "PASSPORT", "BIRTH_CERTIFICATE", "OTHER"]),
    idNumber: z.string().trim().min(1, "ID number is required").transform((v) => v.toUpperCase()),
    phone,
    altPhone: phone,
    email: optional.refine(
      (v) => v === undefined || z.string().email().safeParse(v).success,
      "Enter a valid email address",
    ),
    emergencyContactName: optional,
    emergencyContactPhone: phone,
    village: optional,
    district: optional.refine(
      (v) => v === undefined || (DISTRICTS as readonly string[]).includes(v),
      "Choose a district from the list",
    ),
    clubName: optional,
    notes: optional,
    wheelchair: z
      .string()
      .optional()
      .transform((v) => v === "on" || v === "true"),
    wheelchairDivision: z
      .enum(["OPEN", "QUAD", ""])
      .optional()
      .transform((v) => (v ? v : null)),
    wheelchairStatus: z
      .enum(["PENDING", "CONFIRMED", ""])
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .transform((p) =>
    p.wheelchair
      ? { ...p, wheelchairStatus: p.wheelchairStatus ?? ("PENDING" as const) }
      : { ...p, wheelchairDivision: null, wheelchairStatus: null },
  )
  .superRefine((p, ctx) => {
    if (p.wheelchair && !p.wheelchairDivision) {
      ctx.addIssue({ code: "custom", path: ["wheelchairDivision"], message: "Choose the wheelchair division" });
    }
    // ASSUMPTION: Omang numbers are 9 digits. Confirm with BTA before
    // adding stricter checks (e.g. the gender digit).
    if (p.idType === "OMANG" && !/^\d{9}$/.test(p.idNumber)) {
      ctx.addIssue({ code: "custom", path: ["idNumber"], message: "An Omang number has 9 digits" });
    }
  });

export type PlayerInput = z.infer<typeof playerSchema>;
