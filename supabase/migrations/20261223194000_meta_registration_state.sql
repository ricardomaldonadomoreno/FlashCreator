-- Track number registration explicitly instead of using a copy of the platform app secret as a status flag.
-- Keep meta_app_secret_encrypted for compatibility with older integrations that need legacy webhook signature verification.
alter table public.wa_integrations
  add column if not exists meta_registration_pending boolean not null default false;

-- Older application versions represented pending registration by a missing per-row app secret.
update public.wa_integrations
set meta_registration_pending = (phone_number_id is not null and meta_app_secret_encrypted is null)
where phone_number_id is not null;

create or replace function public.disconnect_whatsapp_and_clear_history(p_owner_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  deleted_messages bigint := 0;
  deleted_conversations bigint := 0;
  deleted_contacts bigint := 0;
  cleared_integrations bigint := 0;
begin
  delete from public.messages where owner_id = p_owner_id;
  get diagnostics deleted_messages = row_count;

  delete from public.conversations where owner_id = p_owner_id;
  get diagnostics deleted_conversations = row_count;

  delete from public.contacts where owner_id = p_owner_id;
  get diagnostics deleted_contacts = row_count;

  update public.wa_integrations
  set phone_number_id = null,
      waba_id = null,
      meta_access_token_encrypted = null,
      meta_app_secret_encrypted = null,
      webhook_verify_token_hash = null,
      meta_registration_pending = false,
      updated_at = now()
  where owner_id = p_owner_id;
  get diagnostics cleared_integrations = row_count;

  return jsonb_build_object(
    'deletedMessages', deleted_messages,
    'deletedConversations', deleted_conversations,
    'deletedContacts', deleted_contacts,
    'clearedIntegrations', cleared_integrations
  );
end;
$$;

revoke all on function public.disconnect_whatsapp_and_clear_history(uuid) from public, anon, authenticated;
grant execute on function public.disconnect_whatsapp_and_clear_history(uuid) to service_role;
