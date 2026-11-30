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

### 1. Clone the repository

```bash
git clone https://github.com/TANIYADHIMAN008/wg-leads-api.git
cd wg-leads-api
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy the example environment file:

```bash
cp .env.example .env.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Add your actual values to `.env.local`:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
API_KEYS=your_api_key
```

Never commit `.env.local` or expose your Supabase service-role key.

### 4. Set up the database

1. Open your Supabase project.
2. Navigate to **SQL Editor**.
3. Open `supabase/migrations/001_create_leads.sql` in your project.
4. Copy the SQL contents and paste them into the Supabase SQL Editor.
5. Click **Run**.

This creates the leads table, indexes, constraints, trigger, and Row Level Security configuration.

### 5. Start the development server

```bash
npm run dev
```

The API will be available at:

```text
http://localhost:3000
```

### 6. Run tests and checks

```bash
npm test
npm run typecheck
npm run build
```

The test suite contains **43 automated tests** and uses an in-memory repository, so tests do not require a live database or network connection.

## Authentication

Every API request requires an API key in the `x-api-key` header.

Example:

```http
x-api-key: YOUR_API_KEY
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
    "budget": 850000,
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
    "status": "new