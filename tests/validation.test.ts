import { describe, expect, it } from "vitest";
import { playerSchema } from "@/lib/players/validation";

const base = {
  firstName: "Kagiso",
  lastName: "Molefe",
  gender: "MALE",
  dateOfBirth: "2001-03-14",
  nationality: "Botswana",
  idType: "OMANG",
  idNumber: "123411111",
};

describe("player validation", () => {
  it("accepts a minimal valid player and blanks optional fields", () => {
    const r = playerSchema.safeParse({ ...base, middleName: "", phone: "" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.middleName).toBeUndefined();
      expect(r.data.dateOfBirth).toBeInstanceOf(Date);
    }
  });
  it("rejects an Omang that is not 9 digits", () => {
    const r = playerSchema.safeParse({ ...base, idNumber: "12345" });
    expect(r.success).toBe(false);
  });
  it("allows any passport format", () => {
    expect(playerSchema.safeParse({ ...base, idType: "PASSPORT", idNumber: "bn0012345" }).success).toBe(true);
  });
  it("rejects future dates of birth, bad emails and unknown districts", () => {
    expect(playerSchema.safeParse({ ...base, dateOfBirth: "2999-01-01" }).success).toBe(false);
    expect(playerSchema.safeParse({ ...base, email: "nope" }).success).toBe(false);
    expect(playerSchema.safeParse({ ...base, district: "Atlantis" }).success).toBe(false);
    expect(playerSchema.safeParse({ ...base, district: "Kweneng" }).success).toBe(true);
  });
  it("accepts Botswana phone formats", () => {
    expect(playerSchema.safeParse({ ...base, phone: "+267 71 234 567" }).success).toBe(true);
    expect(playerSchema.safeParse({ ...base, phone: "71234567" }).success).toBe(true);
    expect(playerSchema.safeParse({ ...base, phone: "abc" }).success).toBe(false);
  });
});
