import { describe, expect, it } from "vitest";
import { hashToken, newRawToken, normalizeLoginId, passwordProblem, tokenExpiry, tokenState } from "@/lib/accounts/tokens";
import { accountState } from "@/lib/accounts/service";
import { botswanaToday, entriesClosedReason } from "@/lib/tournaments/entry-window";
import { can } from "@/lib/roles";
import { authConfig } from "@/auth.config";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("one-time tokens", () => {
  it("are random, and only the hash is stored", () => {
    const a = newRawToken();
    expect(a).not.toBe(newRawToken());
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).toBe(hashToken(a));
  });
  it("invites last 7 days, resets 1 hour", () => {
    const now = d("2026-12-08");
    expect(tokenExpiry("INVITE", now).getTime() - now.getTime()).toBe(7 * 24 * 3600e3);
    expect(tokenExpiry("PASSWORD_RESET", now).getTime() - now.getTime()).toBe(3600e3);
  });
  it("reports used and expired", () => {
    const now = d("2026-12-08");
    expect(tokenState({ expiresAt: d("2026-12-09"), usedAt: null }, now)).toBe("ok");
    expect(tokenState({ expiresAt: d("2026-12-08"), usedAt: null }, now)).toBe("expired");
    expect(tokenState({ expiresAt: d("2026-12-09"), usedAt: now }, now)).toBe("used");
  });
});

describe("login and passwords", () => {
  it("reads an email or a player code", () => {
    expect(normalizeLoginId(" Neo@Example.com ")).toEqual({ email: "neo@example.com" });
    expect(normalizeLoginId("bta 00042")).toEqual({ code: "BTA00042" });
  });
  it("checks password length", () => {
    expect(passwordProblem("short")).toMatch(/10/);
    expect(passwordProblem("aaaaaaaaaaaa")).not.toBeNull();
    expect(passwordProblem("serve and volley")).toBeNull();
  });
  it("derives account state", () => {
    expect(accountState(null)).toBe("NONE");
    expect(accountState({ passwordHash: null, active: true })).toBe("INVITED");
    expect(accountState({ passwordHash: "x", active: true })).toBe("ACTIVE");
    expect(accountState({ passwordHash: "x", active: false })).toBe("DISABLED");
  });
});

describe("roles", () => {
  it("gives player accounts no staff permissions", () => {
    for (const p of ["players:view", "rankings:view", "tournaments:view", "accounts:invite", "entries:review"] as const) {
      expect(can("PLAYER", p)).toBe(false);
    }
  });
  it("lets Admin and Technical Manager invite, and tournament staff review entries", () => {
    expect(can("ADMIN", "accounts:invite")).toBe(true);
    expect(can("TECHNICAL_MANAGER", "accounts:invite")).toBe(true);
    expect(can("TOURNAMENT_MANAGER", "accounts:invite")).toBe(false);
    expect(can("TOURNAMENT_MANAGER", "entries:review")).toBe(true);
    expect(can("REFEREE", "entries:review")).toBe(false);
  });
});

describe("route access", () => {
  const authorized = authConfig.callbacks.authorized as (a: {
    auth: { user?: { role: string } } | null;
    request: { nextUrl: URL };
  }) => boolean | Response;
  const go = (path: string, role?: string) => {
    const r = authorized({ auth: role ? { user: { role } } : null, request: { nextUrl: new URL(`http://x${path}`) } });
    return r instanceof Response ? `redirect ${new URL(r.headers.get("location")!).pathname}` : r;
  };
  it("keeps players inside the portal", () => {
    expect(go("/me", "PLAYER")).toBe(true);
    expect(go("/me/tournaments", "PLAYER")).toBe(true);
    expect(go("/players", "PLAYER")).toBe("redirect /me");
    expect(go("/", "PLAYER")).toBe("redirect /me");
    expect(go("/meeting", "PLAYER")).toBe("redirect /me");
  });
  it("keeps staff out of the portal", () => {
    expect(go("/me", "ADMIN")).toBe("redirect /");
    expect(go("/players", "REFEREE")).toBe(true);
  });
  it("leaves the email-link pages public and protects the rest", () => {
    expect(go("/activate")).toBe(true);
    expect(go("/reset-password")).toBe(true);
    expect(go("/forgot-password")).toBe(true);
    expect(go("/me")).toBe(false);
    expect(go("/login", "PLAYER")).toBe("redirect /me");
  });
});

describe("online entry window", () => {
  const t = { onlineEntries: true, entryDeadline: null, startDate: d("2026-12-20"), status: "DRAFT" };
  it("is closed unless switched on", () => {
    expect(entriesClosedReason({ ...t, onlineEntries: false }, d("2026-12-01"))).toMatch(/not open/);
  });
  it("closes the day before the start by default", () => {
    expect(entriesClosedReason(t, d("2026-12-19"))).toBeNull();
    expect(entriesClosedReason(t, d("2026-12-20"))).toMatch(/deadline/);
  });
  it("uses the deadline, inclusive", () => {
    const withDeadline = { ...t, entryDeadline: d("2026-12-10") };
    expect(entriesClosedReason(withDeadline, d("2026-12-10"))).toBeNull();
    expect(entriesClosedReason(withDeadline, d("2026-12-11"))).toMatch(/deadline/);
  });
  it("closes once draws are made", () => {
    expect(entriesClosedReason({ ...t, status: "DRAWS_MADE" }, d("2026-12-01"))).toMatch(/draws/);
  });
  it("uses Botswana's date (UTC+2)", () => {
    expect(botswanaToday(new Date("2026-12-08T22:30:00Z"))).toEqual(d("2026-12-09"));
    expect(botswanaToday(new Date("2026-12-08T21:30:00Z"))).toEqual(d("2026-12-08"));
  });
});
