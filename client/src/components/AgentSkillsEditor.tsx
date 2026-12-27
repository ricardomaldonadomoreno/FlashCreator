import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Bot, Check, ChevronDown, CircleAlert, Copy, Download, FileUp, Github, Globe2, Plus, Save, Sparkles, Trash2, Wand2 } from "lucide-react";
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

type GalleryTemplate = {
  id: string;
  name: string;
  description: string;
  content: string;
  triggers: string;
  alwaysActive: boolean;
  category: string;
  isOfficial: boolean;
  isMine: boolean;
  installs: number;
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

const EXTERNAL_SKILL_PROMPT = `Crea UNA habilidad reutilizable para un agente de atención por WhatsApp de cualquier negocio (no la ates a un producto, rubro, precio ni marca concretos).

Devuelve SOLO un archivo Markdown .md listo para importar, con esta estructura exacta:

---
name: Nombre corto de la habilidad
description: Una o dos frases que digan cuándo debe usarse (esto es lo que el agente lee siempre para decidir si carga la habilidad)
triggers: palabra clave 1, frase natural que un cliente escribiría, sinónimo
always_active: false
---

# Nombre corto de la habilidad

Escribe aquí las reglas completas de comportamiento: objetivo, pasos, tono, qué hacer si falta información, qué nunca debe inventar ni prometer, y cómo cerrar con un siguiente paso claro. Si el tema es extenso, divídelo en secciones con encabezados ## porque la app puede convertir cada sección en una habilidad separada.

Reglas: genérica y editable por cualquier negocio; sin datos inventados; si necesito un dato del negocio, déjalo como [CORCHETE] para completarlo. Nada de texto fuera del Markdown.`;

export default function AgentSkillsEditor({ reloadKey = 0, autoOpenExternalGuide = false }: { reloadKey?: number; autoOpenExternalGuide?: boolean }) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [savedSkills, setSavedSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [migrated, setMigrated] = useState(false);
  const [error, setError] = useState("");
  const [gallery, setGallery] = useState<GalleryTemplate[]>([]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryBusyId, setGalleryBusyId] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [publishedIds, setPublishedIds] = useState<string[]>([]);
  const [githubUrl, setGithubUrl] = useState("");
  const [githubBusy, setGithubBusy] = useState(false);
  const [externalGuideOpen, setExternalGuideOpen] = useState(false);
  const [externalTopic, setExternalTopic] = useState("");
  const [promptCopied, setPromptCopied] = useState(false);

  useEffect(() => {
    if (autoOpenExternalGuide) {
      setSectionOpen(true);
      setExternalGuideOpen(true);
    }
  }, [autoOpenExternalGuide]);

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<{ skills: Skill[]; migrated: boolean }>("/api/agent-skills")
      .then(result => {
        // Las fichas del negocio ("Conocimiento: …") comparten el guardado
        // pero NO son habilidades: se muestran solo en Datos del negocio.
        // Aquí quedan únicamente las reglas fijas de comportamiento.
        const behaviorSkills = result.skills.filter(skill => !/^conocimiento:/i.test(skill.name.trim()));
        setSkills(behaviorSkills);
        setSavedSkills(behaviorSkills);
        setMigrated(result.migrated);
        setExpandedId(null);
      })
      .catch(error => toast.error("No se pudieron cargar las habilidades", { description: error instanceof Error ? error.message : "Revisa el servidor." }))
      .finally(() => setLoading(false));
    void apiRequest<{ templates: GalleryTemplate[] }>("/api/agent-skill-templates")
      .then(result => setGallery(result.templates))
      .catch(() => setGallery([]));
  }, [reloadKey]);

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
    setSectionOpen(true);
    setExpandedId(skillKey(skill));
  };

  const removeSkill = (key: string) => {
    setSkills(current => current.filter(skill => skillKey(skill) !== key));
  };

  const importMarkdownFile = async (file: File | undefined) => {
    if (!file || importBusy) return;
    setImportBusy(true);
    try {
      const markdown = await file.text();
      const result = await apiRequest<{ draft: Omit<Skill, "id" | "position" | "isActive">; drafts?: Array<Omit<Skill, "id" | "position" | "isActive">>; split?: boolean }>("/api/agent-skill-templates/import-markdown", { method: "POST", body: JSON.stringify({ markdown, fileName: file.name }) });
      const drafts = result.drafts?.length ? result.drafts : [result.draft];
      const imported: Skill[] = drafts.map((draft, index) => ({ ...draft, position: skills.length + index, isActive: true }));
      setSkills(current => [...current, ...imported]);
      setSectionOpen(true);
      if (imported[0]) setExpandedId(skillKey(imported[0]));
      toast.success(result.split ? "Archivo Markdown dividido en habilidades" : "Archivo Markdown convertido", { description: result.split ? `Se crearon ${imported.length} habilidades como borrador. Revísalas y guarda para activarlas.` : `“${imported[0]?.name}” quedó como borrador. Revísala y guarda las habilidades.` });
    } catch (importError) {
      toast.error("No se pudo importar el archivo", { description: importError instanceof Error ? importError.message : "Revisa que sea un .md válido." });
    } finally {
      setImportBusy(false);
    }
  };

  const importGithubSkills = async () => {
    const url = githubUrl.trim();
    if (!url || githubBusy) return;
    setGithubBusy(true);
    try {
      const result = await apiRequest<{ draft: Omit<Skill, "id" | "position" | "isActive">; drafts?: Array<Omit<Skill, "id" | "position" | "isActive">>; split?: boolean; files?: string[] }>("/api/agent-skill-templates/import-github", { method: "POST", body: JSON.stringify({ url }) });
      const drafts = result.drafts?.length ? result.drafts : [result.draft];
      const imported: Skill[] = drafts.map((draft, index) => ({ ...draft, position: skills.length + index, isActive: true }));
      setSkills(current => [...current, ...imported]);
      setSectionOpen(true);
      if (imported[0]) setExpandedId(skillKey(imported[0]));
      toast.success("Habilidades importadas desde GitHub", { description: `Se leyeron ${result.files?.length ?? imported.length} archivo(s) y quedaron ${imported.length} como borrador. Revísalas y guarda.` });
    } catch (githubError) {
      toast.error("No se pudo importar desde GitHub", { description: githubError instanceof Error ? githubError.message : "Revisa que el repo sea público y la ruta exista." });
    } finally {
      setGithubBusy(false);
    }
  };

  const copyExternalPrompt = async () => {
    const topic = externalTopic.trim();
    const prompt = topic ? `Tema de la habilidad que necesito: ${topic}\n\n${EXTERNAL_SKILL_PROMPT}` : EXTERNAL_SKILL_PROMPT;
    try {
      await navigator.clipboard.writeText(prompt);
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2500);
      toast.success("Prompt copiado", { description: "Pégalo en el agente que uses (ChatGPT, Claude, Copilot, etc.), pide el .md y luego impórtalo aquí." });
    } catch {
      toast.error("No se pudo copiar automáticamente", { description: "Selecciona el texto del prompt y cópialo manualmente." });
    }
  };

  const publishSkill = async (skill: Skill) => {
    if (!skill.id || galleryBusyId) return;
    setGalleryBusyId(skill.id);
    try {
      const result = await apiRequest<{ template: GalleryTemplate }>(`/api/agent-skills/${skill.id}/publish`, { method: "POST", body: JSON.stringify({ category: "Compartida" }) });
      setPublishedIds(current => [...new Set([...current, skill.id as string])]);
      setGallery(current => [result.template, ...current.filter(template => template.id !== result.template.id)]);
      toast.success("Habilidad publicada en la galería", { description: "Otros usuarios ya pueden verla e instalarla en su cuenta." });
    } catch (publishError) {
      toast.error("No se pudo publicar", { description: publishError instanceof Error ? publishError.message : "Guarda la habilidad antes de publicarla." });
    } finally {
      setGalleryBusyId(null);
    }
  };

  const installTemplate = async (template: GalleryTemplate) => {
    if (galleryBusyId) return;
    setGalleryBusyId(template.id);
    try {
      const result = await apiRequest<{ skill: Skill }>(`/api/agent-skill-templates/${template.id}/install`, { method: "POST", body: JSON.stringify({}) });
      setSkills(current => [...current, result.skill]);
      setSavedSkills(current => [...current, result.skill]);
      setGallery(current => current.map(item => item.id === template.id ? { ...item, installs: item.installs + 1 } : item));
      setSectionOpen(true);
      setExpandedId(result.skill.id ?? null);
      toast.success("Habilidad instalada", { description: `“${result.skill.name}” ya está en tu lista. Ajústala a tu negocio cuando quieras.` });
    } catch (installError) {
      toast.error("No se pudo instalar", { description: installError instanceof Error ? installError.message : "Inténtalo de nuevo." });
    } finally {
      setGalleryBusyId(null);
    }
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
    <section className={`wa-knowledge-section wa-skills-section ${sectionOpen ? "" : "is-closed"}`} aria-labelledby="agent-skills-title">
      <div className={`wa-knowledge-section-heading wa-skills-section-heading ${sectionOpen ? "is-open" : ""}`}>
        <span className="wa-knowledge-step">01</span>
        <div className="wa-skills-section-heading-text"><h3 id="agent-skills-title">Habilidades del agente</h3><p>Piezas de comportamiento que el agente carga solo cuando son relevantes. Así no paga tokens de más en cada mensaje.</p></div>
        <button type="button" className="wa-skills-section-toggle" aria-expanded={sectionOpen} aria-controls="agent-skills-section-body" onClick={() => setSectionOpen(open => !open)}>
          <span>{sectionOpen ? "Cerrar" : "Ver habilidades"}{hasChanges ? " · Cambios pendientes" : ""}</span>
          <ChevronDown size={15} />
        </button>
      </div>

      {migrated && <div className="wa-knowledge-inline-note"><Sparkles size={15} /> Tus instrucciones anteriores se dividieron automáticamente en habilidades. Revísalas y ajusta nombre, disparadores o contenido.</div>}

      <div className="wa-skills-meters" role="status">
        <span><strong>{activeSkills.length}</strong> habilidades activas</span>
        <span><strong>~{alwaysTokens.toLocaleString("es")}</strong> tokens siempre</span>
        <span><strong>~{totalTokens.toLocaleString("es")}</strong> tokens si cargaran todas</span>
        <span>En cada respuesta pagas solo las siempre activas + las que coincidan con el mensaje.</span>
      </div>

      {sectionOpen && <div id="agent-skills-section-body">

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
              <div className="wa-knowledge-product-actions"><button type="button" className="wa-knowledge-remove" onClick={() => removeSkill(key)} disabled={saving}><Trash2 size={14} /> Eliminar habilidad</button>{skill.id && <button type="button" className="wa-secondary-button" onClick={() => void publishSkill(skill)} disabled={galleryBusyId === skill.id}><Globe2 size={14} /> {publishedIds.includes(skill.id) ? "Actualizar en galería" : "Publicar en galería"}</button>}<button type="button" className="wa-secondary-button" onClick={() => setExpandedId(null)}>Cerrar</button></div>
            </div>}
          </article>;
        })}
      </div>

      {skills.length === 0 && <p className="wa-knowledge-import-empty">Todavía no hay habilidades. Crea la primera con el botón siguiente; el agente responderá con las instrucciones básicas hasta que guardes alguna.</p>}
      <div className="wa-knowledge-import-actions wa-skills-actions">
        <button type="button" className="wa-secondary-button" onClick={addSkill}><Plus size={14} /> Nueva habilidad</button>
        <label className={`wa-secondary-button ${importBusy ? "is-disabled" : ""}`}><FileUp size={14} /> {importBusy ? "Importando .md…" : "Importar .md"}<input type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden disabled={importBusy} onChange={event => { void importMarkdownFile(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>
        <button type="button" className="wa-secondary-button" onClick={() => setExternalGuideOpen(open => !open)} aria-expanded={externalGuideOpen}><Wand2 size={14} /> {externalGuideOpen ? "Cerrar guía externa" : "Crear con otro agente"}</button>
        <button type="button" className="wa-secondary-button" onClick={() => setGalleryOpen(open => !open)} aria-expanded={galleryOpen}><Globe2 size={14} /> {galleryOpen ? "Cerrar galería" : "Galería de habilidades"}</button>
      </div>
      <p className="wa-knowledge-example">El archivo .md se convierte a nuestro formato: nombre, descripción, palabras clave y contenido. Revísalo como borrador y guarda para activarlo. También puedes pegar el enlace de un archivo o carpeta pública de GitHub (.md/.txt) para importar sus habilidades.</p>

      <div className="wa-skills-github">
        <div className="wa-skills-github-heading"><Github size={15} /><div><strong>Importar desde GitHub</strong><span>Repo público: archivo, carpeta o README. Solo se leen .md/.txt (máx. 6 archivos).</span></div></div>
        <div className="wa-skills-github-row">
          <input value={githubUrl} onChange={event => setGithubUrl(event.target.value)} placeholder="https://github.com/usuario/repo/blob/main/habilidad.md" aria-label="Enlace de GitHub" onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void importGithubSkills(); } }} />
          <button type="button" className="wa-secondary-button" onClick={() => void importGithubSkills()} disabled={githubBusy || !githubUrl.trim()}><Download size={14} /> {githubBusy ? "Leyendo GitHub…" : "Importar de GitHub"}</button>
        </div>
      </div>

      <div className="wa-skills-internal-note">
        <Bot size={15} />
        <p><strong>Qué hace hoy el agente interno:</strong> desde “Sobre tu negocio” puede leer una web, un GitHub público o un texto y proponer conocimientos del negocio como habilidades privadas. Todavía no escribe habilidades de comportamiento completas ni busca en GitHub por su cuenta: para eso usa “Crear con otro agente” o importa un `.md` ya hecho. Importar un archivo no necesita el modelo fijo.</p>
      </div>

      {externalGuideOpen && <div className="wa-skills-external-guide">
        <div className="wa-skills-gallery-heading"><strong>Crear la habilidad con otro agente</strong><span>Si prefieres, usa el agente que ya tengas (ChatGPT, Claude, Copilot, etc.). Escribe el tema, copia el prompt, pégalo allá, guarda la respuesta como archivo <code>.md</code> e impórtalo aquí arriba. La app no necesita llamar a su modelo para este paso.</span></div>
        <label className="wa-form-field"><span className="wa-field-label">¿Qué habilidad necesitas? (opcional)</span><input maxLength={300} value={externalTopic} onChange={event => setExternalTopic(event.target.value)} placeholder="Ej. Cómo responder cuando alguien pide rebaja sin bajar el precio" /></label>
        <pre className="wa-skills-external-prompt">{externalTopic.trim() ? `Tema de la habilidad que necesito: ${externalTopic.trim()}\n\n${EXTERNAL_SKILL_PROMPT}` : EXTERNAL_SKILL_PROMPT}</pre>
        <div className="wa-knowledge-import-actions"><button type="button" className="wa-secondary-button" onClick={() => void copyExternalPrompt()}>{promptCopied ? <Check size={14} /> : <Copy size={14} />} {promptCopied ? "¡Copiado!" : "Copiar prompt"}</button></div>
        <p className="wa-knowledge-example">Pasos: 1) copia el prompt, 2) pégalo en tu otro agente y pide el archivo `.md`, 3) impórtalo con “Importar .md” (o súbelo a un repo público y usa GitHub), 4) revísalo como borrador y guarda.</p>
      </div>}

      {galleryOpen && <div className="wa-skills-gallery" aria-label="Galería social de habilidades">
        <div className="wa-skills-gallery-heading"><strong>Galería social</strong><span>Plantillas de la comunidad y oficiales. Instala solo las que te sirvan; nada viene activado por defecto.</span></div>
        {gallery.length === 0 ? <p className="wa-knowledge-import-empty">La galería está vacía por ahora. Publica una de tus habilidades para compartirla.</p> : <div className="wa-skills-gallery-grid">
          {gallery.map(template => <article className="wa-skills-gallery-card" key={template.id}>
            <div className="wa-skills-gallery-card-head"><span className="wa-skills-gallery-category">{template.category}</span>{template.isOfficial && <span className="wa-skills-gallery-badge">Oficial</span>}{template.isMine && <span className="wa-skills-gallery-badge is-mine">Tuya</span>}</div>
            <h4>{template.name}</h4>
            <p>{template.description || "Sin descripción."}</p>
            <small>~{(template.estimatedTokens ?? estimateTokens(`${template.name}\n${template.content}`)).toLocaleString("es")} tokens · {template.installs} instalaciones{template.alwaysActive ? " · Siempre activa" : ""}</small>
            <button type="button" className="wa-secondary-button" onClick={() => void installTemplate(template)} disabled={galleryBusyId === template.id}><Download size={14} /> {galleryBusyId === template.id ? "Instalando…" : "Instalar en mi cuenta"}</button>
          </article>)}
        </div>}
      </div>}
      </div>}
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
