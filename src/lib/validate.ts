import { normalizeCanadianPhone } from "./phone";
import { SOURCES, STATUSES, type NewLead, type Source, type Status } from "./types";

export type Errors = Record<string, string>;
type Result<T> = { ok: true; data: T } | { ok: false; errors: Errors };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TS = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/;

const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

export function validateCreate(body: unknown): Result<NewLead> {
  if (!isObj(body)) return { ok: false, errors: { body: "Body must be a JSON object." } };
  const errors: Errors = {};

  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (!name) errors.name = "Required.";
  else if (name.length > 120) errors.name = "Max 120 characters.";

  const phone = normalizeCanadianPhone(body.phone);
  if (blank(body.phone)) errors.phone = "Required.";
  else if (!phone) errors.phone = "Must be a valid Canadian phone number, e.g. (905) 555-0123.";

  const source = typeof body.source === "string" ? body.source.trim().toLowerCase() : "";
  if (!source) errors.source = "Required.";
  else if (!SOURCES.includes(source as Source)) errors.source = `Must be one of: ${SOURCES.join(", ")}.`;

  let email: string | null = null;
  if (!blank(body.email)) {
    const e = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!e || e.length > 254 || !EMAIL.test(e)) errors.email = "Must be a valid email address.";
    else email = e;
  }

  let budget: number | null = null;
  if (!blank(body.budget)) {
    // Forms send "850,000" or "$850000" as strings; accept those, reject anything else.
    const n =
      typeof body.budget === "number"
        ? body.budget
        : typeof body.budget === "string" && /^\$?\s*\d[\d,]*(\.\d+)?$/.test(body.budget.trim())
          ? Number(body.budget.replace(/[$,\s]/g, ""))
          : NaN;
    if (!Number.isFinite(n) || n < 0 || n > 1e10) errors.budget = "Must be a non-negative number (CAD).";
    else budget = n;
  }

  let looking_for: string | null = null;
  if (!blank(body.looking_for)) {
    if (typeof body.looking_for !== "string" || body.looking_for.trim().length > 500)
      errors.looking_for = "Must be text up to 500 characters.";
    else looking_for = body.looking_for.trim();
  }

  const notes: NewLead["notes"] = [];
  if (!blank(body.notes)) {
    if (typeof body.notes !== "string" || body.notes.trim().length > 2000) errors.notes = "Must be text up to 2000 characters.";
    else notes.push({ text: body.notes.trim(), created_at: new Date().toISOString() });
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { name, phone: phone!, email, source: source as Source, budget, looking_for, notes } };
}

export function validatePatch(body: unknown): Result<{ status?: Status; note?: string }> {
  if (!isObj(body)) return { ok: false, errors: { body: "Body must be a JSON object." } };
  const errors: Errors = {};
  for (const k of Object.keys(body)) if (k !== "status" && k !== "note") errors[k] = "Not editable. Only status and note can be updated.";

  const out: { status?: Status; note?: string } = {};
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !STATUSES.includes(body.status as Status))
      errors.status = `Must be one of: ${STATUSES.join(", ")}.`;
    else out.status = body.status as Status;
  }
  if (body.note !== undefined) {
    const n = typeof body.note === "string" ? body.note.trim() : "";
    if (!n || n.length > 2000) errors.note = "Must be non-empty text up to 2000 characters.";
    else out.note = n;
  }
  if (!Object.keys(errors).length && out.status === undefined && out.note === undefined)
    errors.body = "Provide status and/or note.";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: out };
}

export function validateList(params: URLSearchParams) {
  const errors: Errors = {};
  const status = params.get("status") ?? undefined;
  const source = params.get("source") ?? undefined;
  if (status && !STATUSES.includes(status as Status)) errors.status = `Must be one of: ${STATUSES.join(", ")}.`;
  if (source && !SOURCES.includes(source as Source)) errors.source = `Must be one of: ${SOURCES.join(", ")}.`;

  let limit = 25;
  const rawLimit = params.get("limit");
  if (rawLimit !== null) {
    limit = /^\d+$/.test(rawLimit) ? Number(rawLimit) : NaN;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) errors.limit = "Must be an integer from 1 to 100.";
  }

  let after: { created_at: string; id: string } | null = null;
  const cursor = params.get("cursor");
  if (cursor) {
    after = decodeCursor(cursor);
    if (!after) errors.cursor = "Invalid cursor. Use next_cursor from a previous response.";
  }
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, data: { status: status as Status | undefined, source: source as Source | undefined, limit, after } };
}

export const encodeCursor = (created_at: string, id: string) =>
  Buffer.from(JSON.stringify([created_at, id])).toString("base64url");

// The decoded values end up inside a PostgREST filter, so they are validated strictly (no injection).
export function decodeCursor(c: string): { created_at: string; id: string } | null {
  try {
    const [created_at, id] = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
    if (typeof created_at !== "string" || typeof id !== "string") return null;
    if (!ISO_TS.test(created_at) || !UUID.test(id)) return null;
    return { created_at, id };
  } catch {
    return null;
  }
}
