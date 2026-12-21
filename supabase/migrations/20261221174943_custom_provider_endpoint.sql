alter table public.agent_providers
  add column if not exists base_url text;
