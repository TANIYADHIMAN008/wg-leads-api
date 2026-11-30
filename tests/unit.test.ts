import { describe, expect, it } from "vitest";
import { normalizeCanadianPhone } from "../src/lib/phone";
import { canTransition } from "../src/lib/status";
import { decodeCursor, encodeCursor, validateCreate, validateList, validatePatch } from "../src/lib/validate";

describe("normalizeCanadianPhone", () => {
  it.each([
    ["(905) 555-0123", "+19055550123"],
    ["905.555.0123", "+19055550123"],
    ["+1 905 555 0123", "+19055550123"],
    ["1-416-555-0199", "+14165550199"],
    ["647 555 0100 ext 22", "+16475550100"],
  ])("accepts %s", (input, out) => expect(normalizeCanadianPhone(input)).toBe(out));

  it.each(["", "abc", "555-0123", "(905) 555-012", "+44 20 7946 0958", "(123) 555-0123", "905-055-0123", "(212) 555-0123", 12345, null])(
    "rejects %s",
    (input) => expect(normalizeCanadianPhone(input)).toBeNull(),
  );
});

describe("status transitions", () => {
  it("allows the normal funnel", () => {
    expect(canTransition("new", "contacted")).toBe(true);
    expect(canTransition("contacted", "qualified")).toBe(true);
    expect(canTransition("qualified", "closed_won")).toBe(true);
    expect(canTransition("new", "closed_lost")).toBe(true);
  });
  it("blocks skipping, going backwards and leaving closed states", () => {
    expect(canTransition("new", "closed_won")).toBe(false);
    expect(canTransition("contacted", "closed_won")).toBe(false);
    expect(canTransition("qualified", "new")).toBe(false);
    expect(canTransition("closed_won", "contacted")).toBe(false);
    expect(canTransition("closed_lost", "new")).toBe(false);
  });
});

describe("validateCreate", () => {
  const ok = { name: "  Ava   Singh ", phone: "(905) 555-0123", source: "Website" };
  it("normalizes and defaults", () => {
    const r = validateCreate(ok);
    expect(r.ok && r.data).toMatchObject({ name: "Ava Singh", phone: "+19055550123", source: "website", email: null, budget: null });
  });
  it("collects every error at once", () => {
    const r = validateCreate({ name: "", phone: "123", source: "tiktok", email: "nope", budget: -5 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["budget", "email", "name", "phone", "source"]);
  });
  it("accepts messy budget strings, rejects junk", () => {
    const good = validateCreate({ ...ok, budget: "$850,000" });
    expect(good.ok && good.data.budget).toBe(850000);
    expect(validateCreate({ ...ok, budget: "lots" }).ok).toBe(false);
  });
  it("rejects non-object bodies", () => {
    expect(validateCreate(null).ok).toBe(false);
    expect(validateCreate([]).ok).toBe(false);
  });
});

describe("validatePatch / validateList / cursor", () => {
  it("needs status or note and rejects other fields", () => {
    expect(validatePatch({}).ok).toBe(false);
    expect(validatePatch({ name: "x" }).ok).toBe(false);
    expect(validatePatch({ status: "won" }).ok).toBe(false);
    expect(validatePatch({ note: "   " }).ok).toBe(false);
    expect(validatePatch({ status: "contacted", note: "called" }).ok).toBe(true);
  });
  it("enforces limit bounds", () => {
    expect(validateList(new URLSearchParams("limit=101")).ok).toBe(false);
    expect(validateList(new URLSearchParams("limit=0")).ok).toBe(false);
    expect(validateList(new URLSearchParams("limit=abc")).ok).toBe(false);
    expect(validateList(new URLSearchParams("")).ok).toBe(true);
  });
  it("round-trips cursors and rejects tampered ones", () => {
    const c = encodeCursor("2026-11-01T00:00:01.123456+00:00", "3f2b8a0e-1111-4222-8333-444455556666");
    expect(decodeCursor(c)?.id).toBe("3f2b8a0e-1111-4222-8333-444455556666");
    const evil = Buffer.from(JSON.stringify(['2026-01-01T00:00:00Z"),id.gt.0,or(x', "3f2b8a0e-1111-4222-8333-444455556666"])).toString("base64url");
    expect(decodeCursor(evil)).toBeNull();
    expect(decodeCursor("garbage")).toBeNull();
  });
});
