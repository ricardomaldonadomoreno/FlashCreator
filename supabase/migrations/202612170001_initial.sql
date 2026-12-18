-- WA Assist MVP: Supabase is the durable store; provider secrets are ciphertext from the server.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.wa_integrations (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  phone_number_id text unique,
  waba_id text,
  meta_access_token_encrypted text,
  meta_app_secret_encrypted text,
  webhook_verify_token_hash text,
  openrouter_api_key_encrypted text,
  openrouter_model text,
  assistant_instructions text not null default 'Responde en español, con claridad y brevedad. No inventes datos ni prometas acciones que no se hayan confirmado.',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((phone_number_id is null and waba_id is null) or (phone_number_id is not null and waba_id is not null))
);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  wa_id text not null,
  phone text,
  display_name text not null default 'Contacto de WhatsApp',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, wa_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  phone_number_id text not null,
  contact_wa_id text not null,
  last_message_preview text not null default '',
  last_message_at timestamptz,
  last_customer_message_at timestamptz,
  unread_count integer not null default 0 check (unread_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, phone_number_id, contact_wa_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  provider_message_id text,
  direction text not null check (direction in ('inbound', 'outbound')),
  message_type text not null default 'text',
  body text not null default '',
  status text not null check (status in ('pending', 'sent', 'delivered', 'read', 'played', 'failed', 'received')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (owner_id, provider_message_id)
);

create index if not exists conversations_owner_recent_idx on public.conversations(owner_id, last_message_at desc nulls last);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at asc);
create index if not exists integrations_phone_idx on public.wa_integrations(phone_number_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
drop trigger if exists integrations_set_updated_at on public.wa_integrations;
drop trigger if exists contacts_set_updated_at on public.contacts;
drop trigger if exists conversations_set_updated_at on public.conversations;
create trigger integrations_set_updated_at before update on public.wa_integrations for each row execute function public.set_updated_at();
create trigger contacts_set_updated_at before update on public.contacts for each row execute function public.set_updated_at();
create trigger conversations_set_updated_at before update on public.conversations for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.wa_integrations enable row level security;
alter table public.contacts enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

create policy profiles_select_own on public.profiles for select using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy contacts_select_own on public.contacts for select using (owner_id = (select auth.uid()));
create policy conversations_select_own on public.conversations for select using (owner_id = (select auth.uid()));
create policy messages_select_own on public.messages for select using (owner_id = (select auth.uid()));

-- Clients only read their own rows. All writes go through authenticated server routes.
grant select on public.profiles, public.contacts, public.conversations, public.messages to authenticated;
grant update on public.profiles to authenticated;
grant all on public.profiles, public.wa_integrations, public.contacts, public.conversations, public.messages to service_role;
