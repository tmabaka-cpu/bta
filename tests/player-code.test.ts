import { describe, expect, it } from "vitest";
import { formatPlayerCode, isValidPlayerCode } from "@/lib/player-code";

describe("player codes", () => {
  it("formats zero-padded codes", () => {
    expect(formatPlayerCode(1)).toBe("BTA00001");
    expect(formatPlayerCode(12345)).toBe("BTA12345");
    expect(formatPlayerCode(123456)).toBe("BTA123456");
  });
  it("validates codes", () => {
    expect(isValidPlayerCode("BTA00042")).toBe(true);
    expect(isValidPlayerCode("BTA42")).toBe(false);
    expect(isValidPlayerCode("XYZ00042")).toBe(false);
  });
});
