-- Todos los chats públicos usan identificadores técnicos generados por el sistema.
-- Los slugs anteriores dejan de ser válidos intencionalmente.
update public.agent_config
set public_slug = left(replace(gen_random_uuid()::text, '-', ''), 12)
where public_slug is not null
  and public_slug !~ '^[a-f0-9]{12}$';
