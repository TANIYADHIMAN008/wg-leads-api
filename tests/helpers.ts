import { randomUUID } from "node:crypto";
import { DuplicateError, type Lead, type LeadsRepo } from "../src/lib/types";

/** In-memory stand-in for Supabase, mimicking the unique phone index, version trigger and keyset ordering. */
export function memoryRepo(): LeadsRepo & { rows: Lead[] } {
  const rows: Lead[] = [];
  let tick = 0;
  const ts = () => new Date(Date.UTC(2026, 10, 1) + ++tick * 1000).toISOString();
  return {
    rows,
    async insert(l) {
      if (rows.some((r) => r.phone === l.phone)) throw new DuplicateError("dup");
      const t = ts();
      const row: Lead = { ...l, id: randomUUID(), status: "new", version: 1, created_at: t, updated_at: t };
      rows.push(row);
      return { ...row };
    },
    async findByPhone(p) { const r = rows.find((x) => x.phone === p); return r ? { ...r } : null; },
    async get(id) { const r = rows.find((x) => x.id === id); return r ? { ...r } : null; },
    async list({ status, source, limit, after }) {
      return rows
        .filter((r) => (!status || r.status === status) && (!source || r.source === source))
        .filter((r) => !after || r.created_at < after.created_at || (r.created_at === after.created_at && r.id < after.id))
        .sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1))
        .slice(0, limit + 1);
    },
    async update(id, patch, v) {
      const r = rows.find((x) => x.id === id);
      if (!r || r.version !== v) return null;
      Object.assign(r, patch, { version: r.version + 1, updated_at: ts() });
      return { ...r };
    },
  };
}

export const KEY = "test-key-123";
export const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = { "x-api-key": KEY }) =>
  new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
