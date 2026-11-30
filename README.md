# Leads API (Task 1)

REST API for real-estate leads. Next.js (App Router, TypeScript) on Vercel, Supabase Postgres, API-key auth.

## Run locally
```bash
npm install
cp .env.example .env.local      # fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, API_KEYS
# Supabase dashboard -> SQL Editor -> run supabase/migrations/001_create_leads.sql
npm run dev                     # http://localhost:3000
npm test                        # 43 tests, no database or network needed
npm run typecheck
```
Tests use an in-memory repository that mimics the DB (unique phone index, version trigger, ordering), so they run anywhere.

## Auth
Every request needs `x-api-key: <key>`. Keys live in the `API_KEYS` env var (comma-separated, so keys can be rotated). Compared in constant time. If no keys are configured, everything is rejected. Auth runs *before* any lookup, so an unauthenticated caller can't learn whether an id exists.

## Endpoints
Errors always look like `{ "error": { "code": "...", "message": "...", "details": {...} } }`.

**POST /api/leads**
```bash
curl -X POST $BASE/api/leads -H "x-api-key: $KEY" -H "content-type: application/json" \
  -d '{"name":"Ava Singh","phone":"(905) 555-0123","email":"ava@example.com","source":"instagram","budget":"$850,000","looking_for":"3-bed detached in Brampton"}'
```
`201 {"data":{"id":"…","name":"Ava Singh","phone":"+19055550123","status":"new","notes":[],"created_at":"…","updated_at":"…",…},"duplicate":false}`

**GET /api/leads?status=new&source=instagram&limit=25&cursor=…** →
`200 {"data":[…],"pagination":{"limit":25,"has_more":true,"next_cursor":"eyJ…"}}`

**GET /api/leads/:id** → `200 {"data":{…}}` or `404 not_found`

**PATCH /api/leads/:id** `{"status":"contacted","note":"Left voicemail"}` → `200 {"data":{…}}`

| Situation | Response |
|---|---|
| Missing/invalid API key | 401 `unauthorized` |
| Malformed JSON | 400 `invalid_json` |
| Invalid fields (all reported at once in `details`) | 422 `validation_error` |
| Unknown or malformed id | 404 `not_found` |
| Disallowed status change / concurrent edit | 409 `invalid_status_transition` / `conflict` |
| Unexpected failure | 500 `internal_error` (no internals leaked) |

## Decisions
**Phone numbers.** Accepts any common format (`(905) 555-0123`, `905.555.0123`, `+1 905-555-0123`, extensions) and stores E.164 (`+19055550123`). Validated against Canadian area codes, so US/foreign numbers are rejected. The DB has a matching CHECK constraint.

**Duplicates.** The normalized phone identifies a person (enforced by a unique index, so it is safe under concurrent requests). A repeat submission does not create a new row: it returns the existing lead with `200` and `duplicate: true`, adds a note ("Submitted again via instagram"), and fills in any fields the first submission lacked (email, budget, looking_for). This makes double-clicks, retries and the same person arriving from two channels collapse into one lead without losing information. Trade-off: I do not dedupe on email alone, because family members often share one.

**Status changes.** `new → contacted | qualified | closed_lost`, `contacted → qualified | closed_lost`, `qualified → closed_won | closed_lost`. `closed_*` are final. No going backwards and no `closed_won` without qualifying first. Sending the current status is a harmless no-op. A blocked move returns 409 with the list of allowed next statuses. Concurrent edits use an optimistic `version` column so two agents can't silently overwrite each other (409 `conflict`).

**Notes.** Append-only list of `{text, created_at}`. PATCH only accepts `status` and `note`; any other field is rejected with 422.

**Pagination.** Keyset (cursor) pagination ordered by `created_at desc, id desc`, backed by indexes. Unlike OFFSET it stays fast with thousands of rows and never skips or repeats leads when new ones arrive mid-paging. Default 25, max 100. Cursors are validated strictly because they feed a DB filter.

**Security.** RLS is on with no policies, so the public Supabase keys can't read the table. Only this server (service-role key, env var only) can. Secrets are never in the repo.

## Skipped / next
Rate limiting per key, per-agent keys and audit log, soft delete, search by name, webhook on new lead, OpenAPI spec, integration tests against a real Supabase instance (currently in-memory), and making `PATCH` note-append atomic in SQL instead of version-checked.

## How I used AI
> TODO (write this yourself, honestly): which tools you used, and at least one thing the AI got wrong that you caught and fixed.
