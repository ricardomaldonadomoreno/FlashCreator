-- Configuración simple del agente y catálogo inicial por usuario.
create table if not exists public.agent_config (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  agent_instructions text not null default '',
  general_knowledge text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.agent_products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  position smallint not null check (position between 1 and 3),
  title text not null default '',
  keywords text not null default '',
  description text not null default '',
  price text not null default '',
  currency text not null default 'USD',
  product_type text not null default 'Producto',
  web_url text not null default '',
  availability text not null default '',
  extra_details text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, position)
);

create trigger agent_config_set_updated_at
before update on public.agent_config
for each row execute function public.set_updated_at();

create trigger agent_products_set_updated_at
before update on public.agent_products
for each row execute function public.set_updated_at();

grant all on public.agent_config, public.agent_products to service_role;
revoke all on public.agent_config, public.agent_products from anon, authenticated;

insert into public.agent_config (owner_id, agent_instructions)
select owner_id, assistant_instructions
from public.wa_integrations
where not exists (
  select 1 from public.agent_config config where config.owner_id = wa_integrations.owner_id
);
