alter table public.agent_providers
  add column if not exists fallback_models text[] not null default '{}'::text[],
  add column if not exists fallback_free_only boolean not null default true;
