-- Character voices: each user's own voices (cloned from a recording made in the app, or made up from
-- a description), and voice lines as
-- background jobs on the RunPod voice worker.

create table if not exists public.voices (
  id          text primary key,
  user_id     text not null,
  name        text not null,
  source      text not null check (source in ('clone', 'design')),
  -- The recording the worker copies: a path in the private media bucket.
  ref_path    text not null,
  language    text not null default 'en',
  -- The words a made-up voice was described with.
  description text not null default '',
  -- For a clone: what the speaker read aloud to agree, as it was heard. Deleted together with the voice.
  consent     text not null default '',
  created_at  timestamptz not null default now(),
  check (source <> 'clone' or consent <> '')
);
create index if not exists voices_user_time on public.voices (user_id, created_at desc);
-- Same rule as every other table: RLS on, no policies, so only the server reads or writes it.
alter table public.voices enable row level security;
revoke all on public.voices from anon, authenticated;

alter table public.gen_jobs drop constraint if exists gen_jobs_kind_check;
alter table public.gen_jobs add constraint gen_jobs_kind_check
  check (kind in ('tripo_model', 'tripo_rig', 'unimate', 'blender', 'voice', 'voice_cast'));
