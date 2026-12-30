-- The library: characters, places and scenes a person reuses across their projects.
-- Like every other table: RLS on, no policies, only the server (secret key) reads or writes.
-- updated_at is the time of the change on the person's device, so the newer side wins when devices sync.
create table if not exists public.library_items (
  user_id     text not null references public.users(id) on delete cascade,
  id          text not null check (length(id) <= 64),
  kind        text not null check (kind in ('character', 'place', 'scene')),
  name        text not null default '',
  data        jsonb not null check (pg_column_size(data) <= 5000000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  primary key (user_id, id)
);
alter table public.library_items enable row level security;
revoke all on public.library_items from anon, authenticated;
grant select, insert, update on public.library_items to service_role;
