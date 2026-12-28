-- Origen de una habilidad instalada desde la galería.
-- Permite marcar en la galería qué plantillas ya están instaladas en la cuenta
-- y evitar instalar la misma dos veces. Las habilidades creadas a mano quedan en null.
alter table public.agent_skills
  add column if not exists source_template_id uuid references public.agent_skill_templates(id) on delete set null;

create index if not exists agent_skills_owner_source_template_idx
  on public.agent_skills (owner_id, source_template_id)
  where source_template_id is not null;
