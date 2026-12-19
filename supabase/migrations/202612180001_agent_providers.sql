-- Proveedores de IA por espacio de trabajo. Las claves se almacenan cifradas por el backend.
create table if not exists public.agent_providers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  label text not null,
  encrypted_api_key text not null,
  model text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_providers_owner_idx on public.agent_providers(owner_id, created_at desc);
create unique index if not exists agent_providers_one_active_idx on public.agent_providers(owner_id) where is_active = true;

create trigger agent_providers_set_updated_at
before update on public.agent_providers
for each row execute function public.set_updated_at();

grant all on public.agent_providers to service_role;
revoke all on public.agent_providers from anon, authenticated;

-- Migra la conexión OpenRouter existente sin exponer ni descifrar la clave.
insert into public.agent_providers (owner_id, provider, label, encrypted_api_key, model, is_active)
select owner_id, 'openrouter', 'OpenRouter principal', openrouter_api_key_encrypted, openrouter_model, true
from public.wa_integrations
where openrouter_api_key_encrypted is not null
  and not exists (
    select 1 from public.agent_providers providers
    where providers.owner_id = wa_integrations.owner_id
  );
