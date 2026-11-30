# Real Estate Leads API — Task 1

A REST API for managing real-estate leads, built with **Next.js App Router, TypeScript, and Supabase Postgres**. Designed for deployment on Vercel.

## Tech Stack

- **Framework:** Next.js (App Router)
- **Language:** TypeScript
- **Database:** Supabase Postgres
- **Authentication:** API-key authentication using `x-api-key`
- **Testing:** Vitest
- **Deployment:** Vercel

## Getting Started

### Prerequisites

- Node.js and npm
- A Supabase project

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy the example environment file:

```bash
cp .env.example .env.local
```

On Windows PowerShell, you can also use:

```powershell
Copy-Item .env.example .env.local
```

Add the following values to `.env.local`:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
API_KEYS=your_api_key
```

Never commit `.env.local` or expose your Supabase service-role key.

### 3. Set up the database

Open your Supabase project, navigate to **SQL Editor**, and execute:

```text
supabase/migrations/001_create_leads.sql
```

### 4. Start the development server

```bash
npm run dev
```

The API will be available at:

```text
http://localhost:3000
```

### 5. Run tests and checks

```bash
npm test
npm run typecheck
npm run build
```

The test suite contains **43 tests** and uses an in-memory repository, so tests do not require a live database or network connection.

## Authentication

Every API request requires an API key in the `x-api-key` header.

```http
x-api-key: your_api_key
```

API keys are configured through the `API_KEYS` environment variable. Multiple keys can be supplied as comma-separated values to support key rotation.

Authentication is checked before any lead lookup. If no API keys are configured, all requests are rejected.

## API Endpoints

All endpoints are prefixed with `/api`.

### 1. Create a lead

**POST `/api/leads`**

Creates a new lead.

Example request:

```bash
curl -X POST http://localhost:3000/api/leads \
  -H "x-api-key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Ava Singh",
    "phone": "(905) 555-0123",
    "email": "ava@example.com",
    "source": "instagram",
    "budget": "$850,000",
    "looking_for": "3-bed detached in Brampton"
  }'
```

A newly created lead returns `201 Created`.

Example response:

```json
{
  "data": {
    "id": "lead-id",
    "name": "Ava Singh",
    "phone": "+19055550123",
    "status": "new",
    "notes": [],
    "created_at": "timestamp",
    "updated_at": "timestamp"
  },
  "duplicate": false
}
```

If the phone number already exists, the existing lead is returned with `200 OK` and `duplicate: true`.

### 2. List leads

**GET `/api/leads`**

Supports filtering and cursor-based pagination.

Example:

```http
GET /api/leads?status=new&source=instagram&limit=25
```

Supported query parameters:

| Parameter | Description |
|---|---|
| `status` | Filter by lead status |
| `source` | Filter by lead source |
| `limit` | Number of records (default 25, maximum 100) |
| `cursor` | Cursor for the next page |

Example response:

```json
{
  "data": [],
  "pagination": {
    "limit": 25,
    "has_more": true,
    "next_cursor": "eyJ..."
  }
}
```

### 3. Get a lead by ID

**GET `/api/leads/:id`**

Returns a single lead.

```http
GET /api/leads/LEAD_ID
```

Returns `200 OK` when found or `404 Not Found` when the lead does not exist.

### 4. Update a lead

**PATCH `/api/leads/:id`**

Updates the lead status and/or appends a note.

Example request:

```json
{
  "status": "contacted",
  "note": "Left voicemail"
}
```

Only `status` and `note` are accepted by this endpoint.

## Error Handling

All errors use a consistent response structure:

```json
{
  "error": {
    "code": "error_code",
    "message": "Description of the error",
    "details": {}
  }
}
```

| Situation | HTTP status | Error code |
|---|---:|---|
| Missing or invalid API key | 401 | `unauthorized` |
| Malformed JSON | 400 | `invalid_json` |
| Invalid input fields | 422 | `validation_error` |
| Unknown or malformed ID | 404 | `not_found` |
| Invalid status transition | 409 | `invalid_status_transition` |
| Concurrent update conflict | 409 | `conflict` |
| Unexpected server error | 500 | `internal_error` |

Internal implementation details are not exposed in unexpected error responses.

## Design Decisions

### Phone Number Normalization

Phone numbers are accepted in common formats, including:

- `(905) 555-0123`
- `905.555.0123`
- `+1 905-555-0123`

Numbers are normalized and stored in E.164 format, for example:

```text
+19055550123
```

Validation checks Canadian area codes. US and other foreign numbers are rejected. A matching database CHECK constraint enforces the rule at the database level.

### Duplicate Lead Handling

The normalized phone number is used as the unique identifier for duplicate detection.

- A repeated submission does not create another lead.
- The existing lead is returned with `duplicate: true`.
- A note is appended to record the repeated submission source.
- Missing optional fields such as email, budget, and `looking_for` are filled when supplied.
- A database unique index protects against duplicate records during concurrent requests.

Email alone is not used for deduplication because family members may share an email address.

### Lead Status Transitions

The following status transitions are supported:

```text
new
 ├── contacted
 ├── qualified
 └── closed_lost

contacted
 ├── qualified
 └── closed_lost

qualified
 ├── closed_won
 └── closed_lost
```

`closed_won` and `closed_lost` are final statuses.

Backward transitions are not allowed. A lead cannot become `closed_won` without first reaching `qualified`.

Sending the current status again is treated as a harmless no-op. Invalid transitions return `409 Conflict` with the allowed next statuses.

Optimistic concurrency control uses a version column to prevent concurrent updates from silently overwriting each other.

### Notes

Notes are stored as an append-only list containing:

```json
{
  "text": "Left voicemail",
  "created_at": "timestamp"
}
```

Existing notes are not overwritten. The PATCH endpoint only accepts `status` and `note`; other fields are rejected with a validation error.

### Pagination

The API uses cursor-based (keyset) pagination rather than OFFSET pagination.

Records are ordered by:

```text
created_at DESC, id DESC
```

This approach is designed to remain efficient with thousands of records and reduces the risk of skipped or repeated records when new leads are added during pagination.

The default page size is 25, with a maximum of 100. Cursors are strictly validated before being used in database filters.

### Security

- API-key authentication is required for every request.
- Supabase Row Level Security (RLS) is enabled.
- No public RLS policies are configured for the leads table.
- The Supabase service-role key is used only on the server.
- Secrets are stored in environment variables and excluded from Git.

## Testing

The project includes **43 automated tests**:

- 19 API tests
- 24 unit tests

The tests use an in-memory repository that mimics important database behavior, including unique phone constraints, version handling, and record ordering.

Run the tests with:

```bash
npm test
```

Run TypeScript checks with:

```bash
npm run typecheck
```

Build the application with:

```bash
npm run build
```

## Current Limitations and Future Improvements

The following features are not included in the current implementation:

- Rate limiting and per-agent API keys
- Audit logging
- Soft deletion
- Search by lead name
- Webhooks for new leads
- OpenAPI specification
- Integration tests against a live Supabase instance
- Atomic SQL-based note appending

These are possible improvements for a future version.

## How I Used AI

I used **ChatGPT** as a supporting tool during development for understanding requirements, reviewing implementation decisions, troubleshooting setup issues, and improving documentation.

AI was used as an assistant rather than as a replacement for testing and verification. I ran the project's automated tests, TypeScript checks, and production build to verify the implementation.

**One AI mistake I identified and corrected:**

[Add one specific example of an incorrect AI suggestion or explanation that you personally identified and corrected. Explain what was wrong and how you verified the correction.]

## Author

**Taniya Dhiman**

GitHub: [TANIYADHIMAN008](https://github.com/TANIYADHIMAN008)

Repository: [wg-leads-api](https://github.com/TANIYADHIMAN008/wg-leads-api)
