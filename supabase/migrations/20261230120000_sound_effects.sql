-- Sound effects as background jobs on the RunPod effects worker (Stable Audio 3).
alter table public.gen_jobs drop constraint if exists gen_jobs_kind_check;
alter table public.gen_jobs add constraint gen_jobs_kind_check
  check (kind in ('tripo_model', 'tripo_rig', 'unimate', 'blender', 'voice', 'voice_cast', 'sfx'));
