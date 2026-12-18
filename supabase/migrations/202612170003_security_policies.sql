-- The browser receives read-only access to product data; mutations are handled by the authenticated API.
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Explicitly deny direct INSERT/UPDATE/DELETE to authenticated clients for integration and inbox rows.
revoke insert, update, delete on public.wa_integrations, public.contacts, public.conversations, public.messages from authenticated;
