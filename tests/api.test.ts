import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLead, getLead, listLeads, patchLead } from "../src/lib/handlers";
import { KEY, memoryRepo, req } from "./helpers";

process.env.API_KEYS = `${KEY},second-key`;
let repo: ReturnType<typeof memoryRepo>;
let f: () => typeof repo;
beforeEach(() => { repo = memoryRepo(); f = () => repo; });

const lead = (over = {}) => ({ name: "Ava Singh", phone: "(905) 555-0123", source: "website", ...over });
const create = (body: unknown, headers?: Record<string, string>) => createLead(req("POST", "/api/leads", body, headers), f);

describe("auth", () => {
  it("rejects missing key, wrong key, and an empty API_KEYS config on every endpoint", async () => {
    const none = {};
    const bad = { "x-api-key": "wrong" };
    for (const h of [none, bad]) {
      expect((await create(lead(), h)).status).toBe(401);
      expect((await listLeads(req("GET", "/api/leads", undefined, h), f)).status).toBe(401);
      expect((await getLead(req("GET", "/x", undefined, h), "id", f)).status).toBe(401);
      expect((await patchLead(req("PATCH", "/x", { note: "a" }, h), "id", f)).status).toBe(401);
    }
    expect(repo.rows).toHaveLength(0);
    const saved = process.env.API_KEYS;
    process.env.API_KEYS = "";
    expect((await create(lead())).status).toBe(401);
    process.env.API_KEYS = saved;
  });
  it("accepts any configured key", async () => {
    expect((await create(lead(), { "x-api-key": "second-key" })).status).toBe(201);
  });
});

describe("POST /api/leads", () => {
  it("creates a lead with status new and hides internals", async () => {
    const res = await create(lead({ email: "AVA@Example.com", budget: 900000 }));
    const { data, duplicate } = await res.json();
    expect(res.status).toBe(201);
    expect(duplicate).toBe(false);
    expect(data).toMatchObject({ status: "new", phone: "+19055550123", email: "ava@example.com", budget: 900000 });
    expect(data.version).toBeUndefined();
  });
  it("returns 422 with per-field details for bad input", async () => {
    const res = await create({ name: "A", phone: "12", source: "x" });
    const body = await res.json();
    expect(res.status).toBe(422);
    expect(body.error.code).toBe("validation_error");
    expect(Object.keys(body.error.details)).toEqual(["phone", "source"]);
  });
  it("returns 400 for malformed JSON", async () => {
    expect((await create("{not json")).status).toBe(400);
  });
  it("ignores a client-supplied status (API owns it)", async () => {
    const { data } = await (await create(lead({ status: "closed_won" }))).json();
    expect(data.status).toBe("new");
  });
  it("treats the same phone in a different format as a duplicate: 200, same id, one row, merged info", async () => {
    const first = await (await create(lead())).json();
    const res = await create(lead({ phone: "+1 905-555-0123", source: "instagram", email: "ava@example.com", looking_for: "3-bed in Brampton" }));
    const second = await res.json();
    expect(res.status).toBe(200);
    expect(second.duplicate).toBe(true);
    expect(second.data.id).toBe(first.data.id);
    expect(second.data.email).toBe("ava@example.com");
    expect(second.data.looking_for).toBe("3-bed in Brampton");
    expect(second.data.notes.at(-1).text).toMatch(/instagram/);
    expect(repo.rows).toHaveLength(1);
  });
  it("survives a race where the unique index catches the loser", async () => {
    const real = repo.findByPhone;
    let calls = 0;
    repo.findByPhone = async (p) => (calls++ === 0 ? null : real(p)); // first check misses, insert then collides
    await create(lead()); // seed row
    const res = await create(lead());
    expect(res.status).toBe(200);
    expect((await res.json()).duplicate).toBe(true);
  });
  it("returns 500 with a safe message when the database blows up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    repo.findByPhone = async () => { throw new Error("secret db detail"); };
    const res = await create(lead());
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toMatch(/secret/);
  });
});

describe("GET /api/leads/:id", () => {
  it("returns the lead, 404 for unknown and for malformed ids", async () => {
    const { data } = await (await create(lead())).json();
    expect((await getLead(req("GET", "/x"), data.id, f)).status).toBe(200);
    expect((await getLead(req("GET", "/x"), "3f2b8a0e-1111-4222-8333-444455556666", f)).status).toBe(404);
    expect((await getLead(req("GET", "/x"), "not-a-uuid", f)).status).toBe(404);
  });
});

describe("PATCH /api/leads/:id", () => {
  const patch = (id: string, body: unknown) => patchLead(req("PATCH", `/api/leads/${id}`, body), id, f);
  it("moves status forward and appends notes without losing old ones", async () => {
    const { data } = await (await create(lead())).json();
    let res = await patch(data.id, { status: "contacted", note: "Left voicemail" });
    expect(res.status).toBe(200);
    res = await patch(data.id, { note: "Called back, wants to view Saturday" });
    const body = await res.json();
    expect(body.data.status).toBe("contacted");
    expect(body.data.notes.map((n: { text: string }) => n.text)).toEqual(["Left voicemail", "Called back, wants to view Saturday"]);
  });
  it("rejects invalid transitions with 409 and the allowed list", async () => {
    const { data } = await (await create(lead())).json();
    const res = await patch(data.id, { status: "closed_won" });
    const body = await res.json();
    expect(res.status).toBe(409);
    expect(body.error.code).toBe("invalid_status_transition");
    expect(body.error.details.allowed).toEqual(["contacted", "qualified", "closed_lost"]);
    expect(repo.rows[0].status).toBe("new");
  });
  it("closed leads are terminal", async () => {
    const { data } = await (await create(lead())).json();
    await patch(data.id, { status: "closed_lost" });
    expect((await patch(data.id, { status: "contacted" })).status).toBe(409);
  });
  it("is a no-op for the same status, 422 for empty/invalid bodies, 404 for unknown lead", async () => {
    const { data } = await (await create(lead())).json();
    expect((await patch(data.id, { status: "new" })).status).toBe(200);
    expect((await patch(data.id, {})).status).toBe(422);
    expect((await patch(data.id, { status: "nope" })).status).toBe(422);
    expect((await patch(data.id, { name: "Hacker" })).status).toBe(422);
    expect((await patch("3f2b8a0e-1111-4222-8333-444455556666", { note: "x" })).status).toBe(404);
  });
  it("returns 409 conflict instead of silently overwriting a concurrent edit", async () => {
    const { data } = await (await create(lead())).json();
    const realGet = repo.get;
    repo.get = async (id) => { const l = await realGet(id); repo.rows[0].version += 1; return l; }; // someone else wrote in between
    const res = await patch(data.id, { note: "mine" });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("conflict");
  });
});

describe("GET /api/leads", () => {
  const seed = async (n: number) => {
    for (let i = 0; i < n; i++)
      await create(lead({ name: `Lead ${i}`, phone: `(416) 555-${String(1000 + i)}`, source: i % 2 ? "instagram" : "website" }));
  };
  it("returns newest first and pages through everything exactly once via cursor", async () => {
    await seed(7);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res = await listLeads(req("GET", `/api/leads?limit=3${cursor ? `&cursor=${cursor}` : ""}`), f);
      const body = await res.json();
      seen.push(...body.data.map((l: { name: string }) => l.name));
      cursor = body.pagination.next_cursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual(["Lead 6", "Lead 5", "Lead 4", "Lead 3", "Lead 2", "Lead 1", "Lead 0"]);
  });
  it("filters by status and source and combines them", async () => {
    await seed(6);
    const first = repo.rows[0];
    await patchLead(req("PATCH", "/x", { status: "contacted" }), first.id, f);
    const q = async (qs: string) => (await (await listLeads(req("GET", `/api/leads?${qs}`), f)).json()).data;
    expect(await q("source=instagram")).toHaveLength(3);
    expect(await q("status=contacted")).toHaveLength(1);
    expect(await q("status=contacted&source=instagram")).toHaveLength(0);
    expect(await q("status=new&source=website")).toHaveLength(2);
  });
  it("rejects bad filters, limits and cursors with 422", async () => {
    for (const qs of ["status=bogus", "source=tiktok", "limit=1000", "limit=-1", "cursor=abc"])
      expect((await listLeads(req("GET", `/api/leads?${qs}`), f)).status).toBe(422);
  });
  it("handles an empty table", async () => {
    const body = await (await listLeads(req("GET", "/api/leads"), f)).json();
    expect(body).toEqual({ data: [], pagination: { limit: 25, has_more: false, next_cursor: null } });
  });
});
