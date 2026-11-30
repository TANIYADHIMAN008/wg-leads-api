import { isAuthorized } from "./auth";
import { fail, json } from "./http";
import { canTransition, TRANSITIONS } from "./status";
import { DuplicateError, type Lead, type LeadPatch, type LeadsRepo, type Source } from "./types";
import { encodeCursor, UUID, validateCreate, validateList, validatePatch } from "./validate";

export type RepoFactory = () => LeadsRepo;

/** Auth first (before touching the DB or revealing whether an id exists), then a catch-all for unexpected errors. */
async function run(req: Request, getRepo: RepoFactory, fn: (repo: LeadsRepo) => Promise<Response>) {
  if (!isAuthorized(req)) return fail(401, "unauthorized", "Missing or invalid API key. Send a valid key in the x-api-key header.");
  try {
    return await fn(getRepo());
  } catch (e) {
    console.error(e);
    return fail(500, "internal_error", "Something went wrong on our side. Please try again.");
  }
}

const publicLead = ({ version: _v, ...rest }: Lead) => rest;

async function readJson(req: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await req.json() };
  } catch {
    return { ok: false };
  }
}

/**
 * Duplicate policy: the phone number (normalized) identifies a person. A second submission does NOT create a row.
 * Instead we return the existing lead (200, duplicate: true), log the resubmission as a note, and fill in
 * details the first submission was missing. This makes double-clicks, retries and the same person coming
 * from Instagram and then the website all collapse into one lead, without losing the information.
 */
async function handleDuplicate(repo: LeadsRepo, existing: Lead, incoming: { source: Source; email: string | null; budget: number | null; looking_for: string | null }) {
  const patch: LeadPatch = {
    notes: [...existing.notes, { text: `Submitted again via ${incoming.source}.`, created_at: new Date().toISOString() }],
  };
  if (!existing.email && incoming.email) patch.email = incoming.email;
  if (existing.budget === null && incoming.budget !== null) patch.budget = incoming.budget;
  if (!existing.looking_for && incoming.looking_for) patch.looking_for = incoming.looking_for;
  const updated = await repo.update(existing.id, patch, existing.version); // null on a race: fine, return what we have
  return json(200, { data: publicLead(updated ?? existing), duplicate: true });
}

export const createLead = (req: Request, getRepo: RepoFactory) =>
  run(req, getRepo, async (repo) => {
    const parsed = await readJson(req);
    if (!parsed.ok) return fail(400, "invalid_json", "Request body must be valid JSON.");
    const v = validateCreate(parsed.body);
    if (!v.ok) return fail(422, "validation_error", "One or more fields are invalid.", v.errors);

    const existing = await repo.findByPhone(v.data.phone);
    if (existing) return handleDuplicate(repo, existing, v.data);
    try {
      return json(201, { data: publicLead(await repo.insert(v.data)), duplicate: false });
    } catch (e) {
      if (e instanceof DuplicateError) {
        // Two identical requests raced; the unique index caught the loser.
        const again = await repo.findByPhone(v.data.phone);
        if (again) return handleDuplicate(repo, again, v.data);
      }
      throw e;
    }
  });

export const listLeads = (req: Request, getRepo: RepoFactory) =>
  run(req, getRepo, async (repo) => {
    const v = validateList(new URL(req.url).searchParams);
    if (!v.ok) return fail(422, "validation_error", "Invalid query parameters.", v.errors);
    const { limit } = v.data;
    const rows = await repo.list(v.data); // limit + 1 rows
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return json(200, {
      data: page.map(publicLead),
      pagination: { limit, has_more: hasMore, next_cursor: hasMore && last ? encodeCursor(last.created_at, last.id) : null },
    });
  });

export const getLead = (req: Request, id: string, getRepo: RepoFactory) =>
  run(req, getRepo, async (repo) => {
    const lead = UUID.test(id) ? await repo.get(id) : null; // malformed id can't exist -> 404, never hits the DB
    return lead ? json(200, { data: publicLead(lead) }) : fail(404, "not_found", "Lead not found.");
  });

export const patchLead = (req: Request, id: string, getRepo: RepoFactory) =>
  run(req, getRepo, async (repo) => {
    const parsed = await readJson(req);
    if (!parsed.ok) return fail(400, "invalid_json", "Request body must be valid JSON.");
    const v = validatePatch(parsed.body);
    if (!v.ok) return fail(422, "validation_error", "One or more fields are invalid.", v.errors);

    const lead = UUID.test(id) ? await repo.get(id) : null;
    if (!lead) return fail(404, "not_found", "Lead not found.");

    const { status, note } = v.data;
    if (status && status !== lead.status && !canTransition(lead.status, status))
      return fail(409, "invalid_status_transition", `Cannot move a lead from "${lead.status}" to "${status}".`, {
        from: lead.status,
        to: status,
        allowed: TRANSITIONS[lead.status],
      });

    const patch: LeadPatch = {};
    if (status && status !== lead.status) patch.status = status;
    if (note) patch.notes = [...lead.notes, { text: note, created_at: new Date().toISOString() }];
    if (!Object.keys(patch).length) return json(200, { data: publicLead(lead) }); // same status, nothing to do

    const updated = await repo.update(id, patch, lead.version);
    if (!updated) return fail(409, "conflict", "This lead was changed by someone else just now. Fetch it again and retry.");
    return json(200, { data: publicLead(updated) });
  });
