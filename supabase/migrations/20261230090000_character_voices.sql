-- Character voices: each user's own voices (cloned from a recording made in the app), and voice lines as
-- background jobs on the RunPod voice worker.

create table if not exists public.voices (
  id          text primary key,
  user_id     text not null,
  name        text not null,
  source      text not null check (source in ('clone')),
  -- The recording the worker copies: a path in the private media bucket.
  ref_path    text not null,
  language    text not null default 'en',
  -- What the speaker read aloud to agree, as it was heard, and when. Deleted together with the voice.
  consent     text not null,
  created_at  timestamptz not null default now()
);
create index if not exists voices_user_time on public.voices (user_id, created_at desc);
-- Same rule as every other table: RLS on, no policies, so only the server reads or writes it.
alter table public.voices enable row level security;
revoke all on public.voices from anon, authenticated;

alter table public.gen_jobs drop constraint if exists gen_jobs_kind_check;
alter table public.gen_jobs add constraint gen_jobs_kind_check
  check (kind in ('tripo_model', 'tripo_rig', 'unimate', 'blender', 'voice'));
