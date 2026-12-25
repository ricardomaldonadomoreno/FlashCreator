-- Enlace público del agente para atender visitantes en una página web.
-- Cada espacio decide su slug y si el chat público está activo. Por defecto queda apagado.
alter table public.agent_config
  add column if not exists public_slug text,
  add column if not exists public_chat_enabled boolean not null default false,
  add column if not exists public_display_name text not null default '';

create unique index if not exists agent_config_public_slug_idx
  on public.agent_config (public_slug)
  where public_slug is not null;

alter table public.agent_config
  add constraint agent_config_public_slug_format
  check (public_slug is null or public_slug ~ '^[a-z0-9][a-z0-9-]{2,39}$');

grant all on public.agent_config to service_role;
revoke all on public.agent_config from anon, authenticated;
