-- Leads table. Run in Supabase: SQL Editor -> paste -> Run.
create extension if not exists pgcrypto;

create table if not exists public.leads (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 120),
  -- Always stored normalized as E.164 (+1XXXXXXXXXX) so "(905) 555-0123" and "905.555.0123" match.
  phone        text not null check (phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'),
  email        text check (email is null or (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  source       text not null check (source in ('website','instagram','facebook','phone','referral')),
  budget       numeric(14,2) check (budget is null or budget >= 0),
  looking_for  text check (looking_for is null or char_length(looking_for) <= 500),
  status       text not null default 'new'
               check (status in ('new','contacted','qualified','closed_won','closed_lost')),
  notes        jsonb not null default '[]'::jsonb check (jsonb_typeof(notes) = 'array'),
  version      integer not null default 1,   -- optimistic concurrency (see README)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Duplicate protection enforced by the database itself (safe under concurrent requests).
create unique index if not exists leads_phone_key on public.leads (phone);

-- Indexes that match the list endpoint (newest first, optional status/source filter, keyset cursor).
create index if not exists leads_created_idx        on public.leads (created_at desc, id desc);
create index if not exists leads_status_created_idx on public.leads (status, created_at desc, id desc);
create index if not exists leads_source_created_idx on public.leads (source, created_at desc, id desc);

create or replace function public.leads_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end $$;

drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads
for each row execute function public.leads_touch();

-- Security: RLS on with NO policies = the public anon/authenticated keys can read/write nothing.
-- Only the API (server-side, service_role key) touches this table.
alter table public.leads enable row level security;
revoke all on public.leads from anon, authenticated;
