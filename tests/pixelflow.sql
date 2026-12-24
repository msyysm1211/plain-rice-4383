-- Run once in this project's dedicated supabase_db.
-- Replace __WORKSPACE_SHA256__ with the deployment fingerprint shown after unlocking.
begin;
create table public.pixelflow_jobs (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 140),
  source_type text not null check (source_type in ('png','jpeg','webp')),
  source_bytes integer not null check (source_bytes between 1 and 5242880),
  source_hash text not null,
  source_width integer not null,
  source_height integer not null,
  format text not null check (format in ('png','jpeg','webp')),
  target_width integer not null,
  quality integer not null check (quality between 10 and 100),
  state text not null check (state in ('created','queued','processing','done','failed')),
  generation int not null default 1,
  revision int not null default 1,
  topic_id text,
  received_id text,
  deliveries int not null default 0,
  out_bytes integer,
  out_width integer,
  out_height integer,
  checksum text,
  detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  consumed_at timestamptz,
  finished_at timestamptz,
  acked_at timestamptz
);
create index pixelflow_recent on public.pixelflow_jobs (created_at desc);
alter table public.pixelflow_jobs enable row level security;
revoke all on table public.pixelflow_jobs from public, anon, authenticated;
grant select, insert, update on public.pixelflow_jobs to anon;
-- Authenticated app requests only. Never transmit the workspace header to browsers.
create policy pixel_server on public.pixelflow_jobs for all to anon
using (
  encode(sha256(convert_to(current_setting('request.headers', true)::json ->> 'x-pixel-workspace','UTF8')), 'hex') = '__WORKSPACE_SHA256__'
);
create table public.pixelflow_orders (
  id uuid primary key,
  lines jsonb not null check (jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 8),
  total integer not null check (total > 0),
  state text not null check (state in ('created','queued','processing','done','failed')),
  generation int not null default 1,
  revision int not null default 1,
  topic_id text,
  received_id text,
  deliveries int not null default 0,
  detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  consumed_at timestamptz,
  finished_at timestamptz,
  acked_at timestamptz
);
create index pixelflow_orders_recent on public.pixelflow_orders (created_at desc);
alter table public.pixelflow_orders enable row level security;
revoke all on table public.pixelflow_orders from public, anon, authenticated;
grant select, insert, update on public.pixelflow_orders to anon;
-- Authenticated app requests only. Never transmit the workspace header to browsers.
create policy pixel_server on public.pixelflow_orders for all to anon
using (
  encode(sha256(convert_to(current_setting('request.headers', true)::json ->> 'x-pixel-workspace','UTF8')), 'hex') = '__WORKSPACE_SHA256__'
);
create table public.pixelflow_covers (
  sku text primary key,
  job_id uuid references public.pixelflow_jobs(id)
);
alter table public.pixelflow_covers enable row level security;
revoke all on table public.pixelflow_covers from public, anon, authenticated;
grant select, insert, update on public.pixelflow_covers to anon;
-- Authenticated app requests only. Never transmit the workspace header to browsers.
create policy pixel_server on public.pixelflow_covers for all to anon
using (
  encode(sha256(convert_to(current_setting('request.headers', true)::json ->> 'x-pixel-workspace','UTF8')), 'hex') = '__WORKSPACE_SHA256__'
);
notify pgrst, 'reload schema';
commit;
