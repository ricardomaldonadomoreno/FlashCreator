import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Check, ChevronDown, CircleAlert, Plus, Save, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";

type Skill = {
  id?: string;
  name: string;
  description: string;
  content: string;
  triggers: string;
  alwaysActive: boolean;
  isActive: boolean;
  position: number;
  updatedAt?: string | null;
  estimatedTokens?: number;
};

const blankSkill = (position: number): Skill => ({
  position,
  name: "",
  description: "",
  content: "",
  triggers: "",
  alwaysActive: false,
  isActive: true,
});

const skillContent = (skill: Skill) => JSON.stringify([skill.name, skill.description, skill.content, skill.triggers, skill.alwaysActive, skill.isActive]);
const estimateTokens = (text: string) => (text ? Math.max(1, Math.round(text.length / 4)) : 0);

export default function AgentSkillsEditor() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [savedSkills, setSavedSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [migrated, setMigrated] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<{ skills: Skill[]; migrated: boolean }>("/api/agent-skills")
      .then(result => {
        setSkills(result.skills);
        setSavedSkills(result.skills);
        setMigrated(result.migrated);
        if (result.skills[0]?.id) setExpandedId(result.skills[0].id);
      })
      .catch(error => toast.error("No se pudieron cargar las habilidades", { description: error instanceof Error ? error.message : "Revisa el servidor." }))
      .finally(() => setLoading(false));
  }, []);

  const dirtyIds = skills.filter(skill => {
    const saved = savedSkills.find(item => item.id === skill.id);
    return !saved || skillContent(skill) !== skillContent(saved);
  });
  const deletedIds = savedSkills.filter(saved => saved.id && !skills.some(skill => skill.id === saved.id)).map(skill => skill.id as string);
  const hasChanges = dirtyIds.length > 0 || deletedIds.length > 0;
  const activeSkills = skills.filter(skill => skill.isActive && skill.name.trim());
  const totalTokens = activeSkills.reduce((sum, skill) => sum + estimateTokens(`${skill.name}\n${skill.content}`), 0);
  const alwaysTokens = activeSkills.filter(skill => skill.alwaysActive).reduce((sum, skill) => sum + estimateTokens(`${skill.name}\n${skill.content}`), 0);

  const updateSkill = (key: string, field: keyof Skill, value: string | boolean) => {
    setSkills(current => current.map(skill => skillKey(skill) === key ? { ...skill, [field]: value } : skill));
    setError("");
  };

  const addSkill = () => {
    const skill = blankSkill(skills.length);
    skill.name = `Habilidad ${skills.length + 1}`;
    setSkills(current => [...current, skill]);
    setExpandedId(skillKey(skill));
  };

  const removeSkill = (key: string) => {
    setSkills(current => current.filter(skill => skillKey(skill) !== key));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!hasChanges || saving) return;
    setSaving(true);
    setError("");
    const failures: string[] = [];
    try {
      for (const id of deletedIds) {
        await apiRequest(`/api/agent-skills/${id}`, { method: "DELETE" });
      }
      const nextSaved: Skill[] = [...savedSkills.filter(skill => skill.id && !deletedIds.includes(skill.id))];
      for (const skill of skills) {
        const saved = skill.id ? savedSkills.find(item => item.id === skill.id) : undefined;
        if (saved && skillContent(skill) === skillContent(saved)) continue;
        if (!skill.name.trim()) {
          failures.push("una habilidad sin nombre");
          continue;
        }
        try {
          if (skill.id) {
            const result = await apiRequest<{ skill: Skill }>(`/api/agent-skills/${skill.id}`, { method: "PUT", body: JSON.stringify(skill) });
            const index = nextSaved.findIndex(item => item.id === skill.id);
            if (index >= 0) nextSaved[index] = result.skill; else nextSaved.push(result.skill);
            setSkills(current => current.map(item => item.id === skill.id ? result.skill : item));
          } else {
            const result = await apiRequest<{ skill: Skill }>("/api/agent-skills", { method: "POST", body: JSON.stringify(skill) });
            nextSaved.push(result.skill);
            setSkills(current => current.map(item => skillKey(item) === skillKey(skill) ? result.skill : item));
          }
        } catch (skillError) {
          failures.push(skill.name || "una habilidad");
          setError(skillError instanceof Error ? skillError.message : "No se pudo guardar una habilidad.");
        }
      }
      setSavedSkills(nextSaved);
      if (failures.length) {
        toast.error("Guardado parcial", { description: `No se pudieron guardar ${failures.join(", ")}. Tus cambios siguen en pantalla.` });
      } else {
        toast.success("Habilidades guardadas", { description: "El agente cargará solo las habilidades relevantes en cada respuesta." });
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "No se pudo eliminar una habilidad.");
      toast.error("No se pudieron guardar las habilidades", { description: "Revisa el mensaje y vuelve a intentarlo." });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="wa-field-hint">Cargando habilidades del agente…</p>;
  if (!supabase) return <div className="wa-knowledge-inline-note"><CircleAlert size={15} /> Conecta Supabase para guardar las habilidades.</div>;

  return <form className="wa-knowledge-form" onSubmit={save}>
    <section className="wa-knowledge-section" aria-labelledby="agent-skills-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">01</span><div><h3 id="agent-skills-title">Habilidades del agente</h3><p>Piezas de comportamiento que el agente carga solo cuando son relevantes. Así no paga tokens de más en cada mensaje.</p></div></div>

      {migrated && <div className="wa-knowledge-inline-note"><Sparkles size={15} /> Tus instrucciones anteriores se dividieron automáticamente en habilidades. Revísalas y ajusta nombre, disparadores o contenido.</div>}

      <div className="wa-skills-meters" role="status">
        <span><strong>{activeSkills.length}</strong> habilidades activas</span>
        <span><strong>~{alwaysTokens.toLocaleString("es")}</strong> tokens siempre</span>
        <span><strong>~{totalTokens.toLocaleString("es")}</strong> tokens si cargaran todas</span>
        <span>En cada respuesta pagas solo las siempre activas + las que coincidan con el mensaje.</span>
      </div>

      <div className="wa-knowledge-products">
        {skills.map((skill, index) => {
          const key = skillKey(skill);
          const saved = skill.id ? savedSkills.find(item => item.id === skill.id) : undefined;
          const isExpanded = expandedId === key;
          const isDirty = !saved || skillContent(skill) !== skillContent(saved);
          const tokens = estimateTokens(`${skill.name}\n${skill.content}`);
          return <article className={`wa-knowledge-product ${isExpanded ? "is-expanded" : ""} ${!skill.isActive ? "is-disabled-skill" : ""}`} key={key}>
            <button type="button" className="wa-knowledge-product-toggle" aria-expanded={isExpanded} onClick={() => setExpandedId(isExpanded ? null : key)}>
              <span className="wa-knowledge-product-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="wa-knowledge-product-summary"><strong>{skill.name.trim() || `Habilidad ${index + 1}`}</strong><small>{skill.description.trim() || "Sin descripción"} · ~{tokens.toLocaleString("es")} tokens</small></span>
              <span className={`wa-knowledge-product-badge ${!skill.isActive ? "is-empty" : skill.alwaysActive ? "is-saved" : isDirty ? "is-pending" : "is-saved"}`}>{!skill.isActive ? "Apagada" : skill.alwaysActive ? "Siempre activa" : isDirty ? "Sin guardar" : "Guardada"}</span>
              <ChevronDown size={17} className="wa-knowledge-chevron" />
            </button>
            {isExpanded && <div className="wa-knowledge-product-body">
              <div className="wa-knowledge-product-grid">
                <Field label="Nombre" hint="Título corto que el agente ve en su índice." className="span-two"><input maxLength={120} value={skill.name} onChange={event => updateSkill(key, "name", event.target.value)} placeholder="Ej. Manejo de objeciones de precio" /></Field>
                <Field label="Descripción" hint="Una o dos frases. Esto es lo que el agente lee siempre para saber cuándo pedir la habilidad." className="span-two"><textarea maxLength={600} value={skill.description} onChange={event => updateSkill(key, "description", event.target.value)} placeholder="Cuándo debe usarse esta habilidad…" rows={2} /></Field>
                <Field label="Palabras clave" hint="Separadas por comas. Si el cliente las menciona, se carga el contenido completo." className="span-two"><input maxLength={1000} value={skill.triggers} onChange={event => updateSkill(key, "triggers", event.target.value)} placeholder="Ej. precio, caro, descuento, oferta" /></Field>
                <Field label="Contenido de la habilidad" hint="Las reglas completas. Solo se envía al modelo cuando la habilidad está activa en esa conversación." className="span-two"><textarea maxLength={20000} value={skill.content} onChange={event => updateSkill(key, "content", event.target.value)} placeholder="Escribe aquí las reglas, pasos o tono de esta habilidad…" rows={6} /><CharacterCount value={skill.content} limit={20000} /></Field>
              </div>
              <div className="wa-skills-toggles">
                <label className="wa-skills-toggle"><input type="checkbox" checked={skill.alwaysActive} onChange={event => updateSkill(key, "alwaysActive", event.target.checked)} /><span><strong>Siempre activa</strong><small>Su contenido va en todas las respuestas. Úsala solo para reglas base cortas.</small></span></label>
                <label className="wa-skills-toggle"><input type="checkbox" checked={skill.isActive} onChange={event => updateSkill(key, "isActive", event.target.checked)} /><span><strong>Encendida</strong><small>Apágala para desactivarla sin borrarla.</small></span></label>
                <span className="wa-skills-token-count">~{tokens.toLocaleString("es")} tokens aprox.</span>
              </div>
              <div className="wa-knowledge-product-actions"><button type="button" className="wa-knowledge-remove" onClick={() => removeSkill(key)} disabled={saving}><Trash2 size={14} /> Eliminar habilidad</button><button type="button" className="wa-secondary-button" onClick={() => setExpandedId(null)}>Cerrar</button></div>
            </div>}
          </article>;
        })}
      </div>

      {skills.length === 0 && <p className="wa-knowledge-import-empty">Todavía no hay habilidades. Crea la primera con el botón siguiente; el agente responderá con las instrucciones básicas hasta que guardes alguna.</p>}
      <div className="wa-knowledge-import-actions"><button type="button" className="wa-secondary-button" onClick={addSkill}><Plus size={14} /> Nueva habilidad</button></div>
    </section>

    {error && <div className="wa-knowledge-inline-note is-error" role="alert"><CircleAlert size={15} /> {error}</div>}
    <footer className="wa-knowledge-savebar"><div><strong>{saving ? "Guardando cambios…" : hasChanges ? "Cambios pendientes" : "Todo está al día"}</strong><span>{saving ? "No cierres esta página hasta que termine." : hasChanges ? "Guarda para actualizar las habilidades del agente." : "Las habilidades están guardadas."}</span></div><button type="submit" className="wa-primary-button" disabled={saving || !hasChanges}><Save size={15} /> {saving ? "Guardando…" : "Guardar habilidades"}</button></footer>
  </form>;
}

function skillKey(skill: Skill) {
  return skill.id ?? `draft-${skill.position}-${skill.name}`;
}

function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return <label className={`wa-form-field ${className}`}><span className="wa-field-label">{label}</span>{children}{hint && <span className="wa-knowledge-field-hint">{hint}</span>}</label>;
}

function CharacterCount({ value, limit }: { value: string; limit: number }) {
  return <span className="wa-knowledge-character-count">{value.length.toLocaleString("es")}/{limit.toLocaleString("es")} caracteres</span>;
}
