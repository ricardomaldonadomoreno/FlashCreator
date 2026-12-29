import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Bot, ChevronDown, CircleAlert, ClipboardPaste, Download, Github, Globe2, Pencil, Plus, Save, Sparkles, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Skill = {
  id?: string;
  name: string;
  description: string;
  content: string;
  triggers: string;
  alwaysActive: boolean;
  isActive: boolean;
  position: number;
  sourceTemplateId?: string | null;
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
  isInstalled?: boolean;
  sourceSkillId?: string | null;
  installs: number;
  createdAt?: string | null;
  updatedAt?: string | null;
  estimatedTokens?: number;
};

type GalleryFilter = "all" | "popular" | "new" | "not-installed";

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

// Posición libre siguiente: las claves de borrador usan solo la posición,
// así editar el nombre no cambia la clave ni cierra el editor.
const nextPosition = (list: Skill[]) => list.reduce((max, skill) => Math.max(max, skill.position + 1), 0);

export default function AgentSkillsEditor({ reloadKey = 0 }: { reloadKey?: number }) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [savedSkills, setSavedSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(false);
  // Editor separado de la lista: la lista instalada permanece contraída
  // aunque se cree una habilidad nueva o se pegue Markdown.
  const [editorKey, setEditorKey] = useState<string | null>(null);
  const [migrated, setMigrated] = useState(false);
  const [error, setError] = useState("");
  const [gallery, setGallery] = useState<GalleryTemplate[]>([]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>("all");
  const [galleryBusyId, setGalleryBusyId] = useState<string | null>(null);
  const [publishedIds, setPublishedIds] = useState<string[]>([]);
  const [githubUrl, setGithubUrl] = useState("");
  const [githubBusy, setGithubBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteBusy, setPasteBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void Promise.all([
      apiRequest<{ skills: Skill[]; migrated: boolean }>("/api/agent-skills"),
      apiRequest<{ templates: GalleryTemplate[] }>("/api/agent-skill-templates").catch(() => ({ templates: [] as GalleryTemplate[] })),
    ])
      .then(([result, galleryResult]) => {
        // Las fichas del negocio ("Conocimiento: …") comparten el guardado
        // pero NO son habilidades: se muestran solo en Datos del negocio.
        // Aquí quedan únicamente las reglas fijas de comportamiento.
        const behaviorSkills = result.skills.filter(skill => !/^conocimiento:/i.test(skill.name.trim()));
        setSkills(behaviorSkills);
        setSavedSkills(behaviorSkills);
        setMigrated(result.migrated);
        setGallery(galleryResult.templates);
        setPublishedIds(galleryResult.templates.filter(template => template.sourceSkillId && behaviorSkills.some(skill => skill.id === template.sourceSkillId)).map(template => template.sourceSkillId as string));
        setEditorKey(null);
      })
      .catch(error => toast.error("No se pudieron cargar las habilidades", { description: error instanceof Error ? error.message : "Revisa el servidor." }))
      .finally(() => setLoading(false));
  }, [reloadKey]);

  const dirtyIds = skills.filter(skill => {
    const saved = savedSkills.find(item => item.id === skill.id);
    return !saved || skillContent(skill) !== skillContent(saved);
  });
  const deletedIds = savedSkills.filter(saved => saved.id && !skills.some(skill => skill.id === saved.id)).map(skill => skill.id as string);
  const hasChanges = dirtyIds.length > 0 || deletedIds.length > 0;
  const editorSkill = editorKey ? skills.find(skill => skillKey(skill) === editorKey) : undefined;
  const editorKeyValue = editorSkill ? skillKey(editorSkill) : "";
  const editorSaved = editorSkill?.id ? savedSkills.find(item => item.id === editorSkill.id) : undefined;
  const editorDirty = !editorSkill ? false : !editorSaved || skillContent(editorSkill) !== skillContent(editorSaved);
  const visibleGallery = gallery
    .filter(template => galleryFilter !== "not-installed" || !template.isInstalled)
    .sort((a, b) => {
      if (galleryFilter === "popular") return b.installs - a.installs || String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
      if (galleryFilter === "new") return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")) || b.installs - a.installs;
      return 0;
    });

  const updateSkill = (key: string, field: keyof Skill, value: string | boolean) => {
    setSkills(current => current.map(skill => skillKey(skill) === key ? { ...skill, [field]: value } : skill));
    setError("");
  };

  const addSkill = () => {
    const skill = blankSkill(nextPosition(skills));
    skill.name = `Habilidad ${skills.length + 1}`;
    setSkills(current => [...current, skill]);
    setEditorKey(skillKey(skill));
  };

  const removeSkill = (key: string) => {
    setSkills(current => current.filter(skill => skillKey(skill) !== key));
    if (editorKey === key) setEditorKey(null);
  };

  const importGithubSkills = async () => {
    const url = githubUrl.trim();
    if (!url || githubBusy) return;
    setGithubBusy(true);
    try {
      const result = await apiRequest<{ draft: Omit<Skill, "id" | "position" | "isActive">; drafts?: Array<Omit<Skill, "id" | "position" | "isActive">>; split?: boolean; files?: string[] }>("/api/agent-skill-templates/import-github", { method: "POST", body: JSON.stringify({ url }) });
      const drafts = result.drafts?.length ? result.drafts : [result.draft];
      const base = nextPosition(skills);
      const imported: Skill[] = drafts.map((draft, index) => ({ ...draft, position: base + index, isActive: true }));
      setSkills(current => [...current, ...imported]);
      if (imported[0]) setEditorKey(skillKey(imported[0]));
      toast.success("Habilidades importadas desde GitHub", { description: `Se leyeron ${result.files?.length ?? imported.length} archivo(s) y quedaron ${imported.length} como borrador. Revísalas y guarda.` });
    } catch (githubError) {
      toast.error("No se pudo importar desde GitHub", { description: githubError instanceof Error ? githubError.message : "Revisa que el repo sea público y la ruta exista." });
    } finally {
      setGithubBusy(false);
    }
  };

  const importPastedSkill = async () => {
    const markdown = pasteText.trim();
    if (!markdown || pasteBusy) return;
    setPasteBusy(true);
    try {
      const result = await apiRequest<{ draft: Omit<Skill, "id" | "position" | "isActive">; drafts?: Array<Omit<Skill, "id" | "position" | "isActive">> }>("/api/agent-skill-templates/import-markdown", { method: "POST", body: JSON.stringify({ markdown, fileName: "habilidad-pegada.md" }) });
      const drafts = result.drafts?.length ? result.drafts : [result.draft];
      const base = nextPosition(skills);
      const imported: Skill[] = drafts.map((draft, index) => ({ ...draft, position: base + index, isActive: true }));
      setSkills(current => [...current, ...imported]);
      if (imported[0]) setEditorKey(skillKey(imported[0]));
      setPasteText("");
      setPasteOpen(false);
      toast.success("Habilidad pegada agregada", { description: `${imported.length} habilidad${imported.length === 1 ? "" : "es"} como borrador. Revísalas y guarda con “Guardar habilidades”.` });
    } catch (pasteError) {
      toast.error("No se pudo agregar la habilidad pegada", { description: pasteError instanceof Error ? pasteError.message : "Revisa que sea Markdown válido." });
    } finally {
      setPasteBusy(false);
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
    if (galleryBusyId || template.isInstalled) return;
    setGalleryBusyId(template.id);
    try {
      const result = await apiRequest<{ skill: Skill; alreadyInstalled?: boolean }>(`/api/agent-skill-templates/${template.id}/install`, { method: "POST", body: JSON.stringify({}) });
      setSkills(current => current.some(skill => skill.id === result.skill.id) ? current : [...current, result.skill]);
      setSavedSkills(current => current.some(skill => skill.id === result.skill.id) ? current : [...current, result.skill]);
      setGallery(current => current.map(item => item.id === template.id ? { ...item, installs: result.alreadyInstalled ? item.installs : item.installs + 1, isInstalled: true } : item));
      setEditorKey(result.skill.id ?? null);
      toast.success(result.alreadyInstalled ? "Ya estaba instalada" : "Habilidad instalada", { description: result.alreadyInstalled ? `“${result.skill.name}” ya estaba en tu lista; no se duplicó.` : `“${result.skill.name}” ya está en tu lista. Ajústala a tu negocio cuando quieras.` });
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

      <div className="wa-skills-internal-note" role="status"><Sparkles size={15} /><p>Usar skills hace tu agente más rápido y consume menos tokens.</p></div>

      <div className="wa-knowledge-import-actions wa-skills-actions wa-skills-top-actions">
        <button type="button" className="wa-secondary-button" onClick={addSkill}><Plus size={14} /> Nueva habilidad</button>
        <button type="button" className="wa-secondary-button" onClick={() => setPasteOpen(open => !open)} aria-expanded={pasteOpen} aria-controls="wa-skills-paste-panel"><ClipboardPaste size={14} /> {pasteOpen ? "Cerrar pegado" : "Pegar Markdown"}</button>
        <button type="button" className="wa-secondary-button" onClick={() => setGalleryOpen(true)} aria-haspopup="dialog"><Globe2 size={14} /> Galería de habilidades</button>
        <button type="submit" className="wa-primary-button" disabled={saving || !hasChanges}><Save size={15} /> {saving ? "Guardando…" : "Guardar habilidades"}</button>
      </div>
      {pasteOpen && <div id="wa-skills-paste-panel" className="wa-skills-paste-panel">
        <label className="wa-form-field"><span className="wa-field-label">Pega el Markdown de tu habilidad</span><textarea maxLength={20000} value={pasteText} onChange={event => setPasteText(event.target.value)} placeholder={"---\nname: Mi habilidad\ndescription: Cuándo debe usarse\ntriggers: precio, pago, compra\n---\n\n# Mi habilidad\n\nEscribe aquí las reglas completas…"} rows={8} /><span className="wa-knowledge-example">Copia el bloque completo que te entregó tu agente en el chat (con --- name/description/triggers --- o envuelto en ```markdown). No necesitas crear un archivo .md. Queda como borrador: revísala y guarda.</span></label>
        <div className="wa-knowledge-import-actions"><button type="button" className="wa-primary-button" onClick={() => void importPastedSkill()} disabled={pasteBusy || !pasteText.trim()}><ClipboardPaste size={14} /> {pasteBusy ? "Agregando…" : "Agregar habilidad pegada"}</button><button type="button" className="wa-secondary-button" onClick={() => setPasteOpen(false)}>Cancelar</button></div>
      </div>}

      {editorSkill && <div className="wa-skills-editor-panel" role="region" aria-label={`Editor de ${editorSkill.name.trim() || "habilidad"}`}>
        <div className="wa-skills-editor-head">
          <span className="wa-knowledge-product-number">{String(skills.indexOf(editorSkill) + 1).padStart(2, "0")}</span>
          <span className="wa-knowledge-product-summary"><strong>{editorSkill.name.trim() || "Nueva habilidad"}</strong><small>{editorSkill.description.trim() || "Sin descripción"}</small></span>
          <span className={`wa-knowledge-product-badge ${!editorSkill.isActive ? "is-empty" : editorSkill.alwaysActive ? "is-saved" : editorDirty ? "is-pending" : "is-saved"}`}>{!editorSkill.isActive ? "Apagada" : editorSkill.alwaysActive ? "Siempre activa" : editorDirty ? "Sin guardar" : "Guardada"}</span>
          <button type="button" className="wa-secondary-button wa-skills-edit-button" onClick={() => setEditorKey(null)}><Pencil size={13} /> Cerrar editor</button>
        </div>
        <div className="wa-skills-card-tools wa-skills-editor-tools">
          <label className="wa-skills-toggle wa-skills-toggle-compact"><input type="checkbox" checked={editorSkill.alwaysActive} onChange={event => updateSkill(editorKeyValue, "alwaysActive", event.target.checked)} /><span><strong>Siempre activa</strong><small>Va en todas las respuestas. Solo reglas base cortas.</small></span></label>
          <label className="wa-skills-toggle wa-skills-toggle-compact"><input type="checkbox" checked={editorSkill.isActive} onChange={event => updateSkill(editorKeyValue, "isActive", event.target.checked)} /><span><strong>Encendida</strong><small>Apágala para desactivarla sin borrarla.</small></span></label>
          {editorSkill.id && <button type="button" className="wa-secondary-button wa-skills-publish-button" onClick={() => void publishSkill(editorSkill)} disabled={galleryBusyId === editorSkill.id}><Globe2 size={14} /> {publishedIds.includes(editorSkill.id) ? "Actualizar en galería" : "Publicar en galería"}</button>}
          <button type="button" className="wa-knowledge-remove wa-skills-remove-button" onClick={() => removeSkill(editorKeyValue)} disabled={saving}><Trash2 size={14} /> Eliminar habilidad</button>
        </div>
        <div className="wa-knowledge-product-body">
          <div className="wa-knowledge-product-grid">
            <Field label="Nombre" hint="Título corto que el agente ve en su índice." className="span-two"><input maxLength={120} value={editorSkill.name} onChange={event => updateSkill(editorKeyValue, "name", event.target.value)} placeholder="Ej. Manejo de objeciones de precio" /></Field>
            <Field label="Descripción" hint="Una o dos frases. Esto es lo que el agente lee siempre para saber cuándo pedir la habilidad." className="span-two"><textarea maxLength={600} value={editorSkill.description} onChange={event => updateSkill(editorKeyValue, "description", event.target.value)} placeholder="Cuándo debe usarse esta habilidad…" rows={2} /></Field>
            <Field label="Palabras clave" hint="Separadas por comas. Si el cliente las menciona, se carga el contenido completo." className="span-two"><input maxLength={1000} value={editorSkill.triggers} onChange={event => updateSkill(editorKeyValue, "triggers", event.target.value)} placeholder="Ej. precio, caro, descuento, oferta" /></Field>
            <Field label="Contenido de la habilidad" hint="Las reglas completas. Solo se envía al modelo cuando la habilidad está activa en esa conversación." className="span-two"><textarea maxLength={20000} value={editorSkill.content} onChange={event => updateSkill(editorKeyValue, "content", event.target.value)} placeholder="Escribe aquí las reglas, pasos o tono de esta habilidad…" rows={6} /><CharacterCount value={editorSkill.content} limit={20000} /></Field>
          </div>
          {editorSkill.id && publishedIds.includes(editorSkill.id) && <p className="wa-knowledge-example">Esta habilidad ya está compartida en la galería pública.</p>}
        </div>
      </div>}

      {sectionOpen && <div id="agent-skills-section-body">

      <div className="wa-knowledge-products">
        {skills.map((skill, index) => {
          const key = skillKey(skill);
          const saved = skill.id ? savedSkills.find(item => item.id === skill.id) : undefined;
          const isDirty = !saved || skillContent(skill) !== skillContent(saved);
          return <article className={`wa-knowledge-product ${editorKey === key ? "is-expanded" : ""} ${!skill.isActive ? "is-disabled-skill" : ""}`} key={key}>
            <div className="wa-skills-card-head">
              <span className="wa-knowledge-product-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="wa-knowledge-product-summary"><strong>{skill.name.trim() || `Habilidad ${index + 1}`}</strong><small>{skill.description.trim() || "Sin descripción"}</small></span>
              <span className={`wa-knowledge-product-badge ${!skill.isActive ? "is-empty" : skill.alwaysActive ? "is-saved" : isDirty ? "is-pending" : "is-saved"}`}>{!skill.isActive ? "Apagada" : skill.alwaysActive ? "Siempre activa" : isDirty ? "Sin guardar" : "Guardada"}</span>
              <button type="button" className="wa-secondary-button wa-skills-edit-button" aria-expanded={editorKey === key} onClick={() => setEditorKey(editorKey === key ? null : key)}><Pencil size={13} /> {editorKey === key ? "Cerrar" : "Editar"}</button>
            </div>
            <div className="wa-skills-card-tools">
              <label className="wa-skills-toggle wa-skills-toggle-compact"><input type="checkbox" checked={skill.alwaysActive} onChange={event => updateSkill(key, "alwaysActive", event.target.checked)} /><span><strong>Siempre activa</strong><small>Va en todas las respuestas. Solo reglas base cortas.</small></span></label>
              <label className="wa-skills-toggle wa-skills-toggle-compact"><input type="checkbox" checked={skill.isActive} onChange={event => updateSkill(key, "isActive", event.target.checked)} /><span><strong>Encendida</strong><small>Apágala para desactivarla sin borrarla.</small></span></label>
              {skill.id && <button type="button" className="wa-secondary-button wa-skills-publish-button" onClick={() => void publishSkill(skill)} disabled={galleryBusyId === skill.id}><Globe2 size={14} /> {publishedIds.includes(skill.id) ? "Actualizar en galería" : "Publicar en galería"}</button>}
              <button type="button" className="wa-knowledge-remove wa-skills-remove-button" onClick={() => removeSkill(key)} disabled={saving}><Trash2 size={14} /> Eliminar habilidad</button>
            </div>
          </article>;
        })}
      </div>

      {skills.length === 0 && <p className="wa-knowledge-import-empty">Todavía no hay habilidades. Crea la primera con el botón siguiente; el agente responderá con las instrucciones básicas hasta que guardes alguna.</p>}
      <p className="wa-knowledge-example">También puedes pegar el enlace de un archivo o carpeta pública de GitHub (.md/.txt) para importar sus habilidades. Para crear archivos .md con otro agente, usa las instrucciones de modelos gratuitos.</p>

      <div className="wa-skills-internal-note">
        <Bot size={15} />
        <p><strong>Qué hace hoy el agente interno:</strong> desde “Sobre tu negocio” puede leer una web, un GitHub público o un texto y proponer conocimientos del negocio como habilidades privadas. Todavía no escribe habilidades de comportamiento completas ni busca en GitHub por su cuenta. Importar un archivo no necesita el modelo fijo.</p>
      </div>
      </div>}

      <div className="wa-skills-github">
        <div className="wa-skills-github-heading"><Github size={15} /><div><strong>Importar desde GitHub</strong><span>Repo público: archivo, carpeta o README. Solo se leen .md/.txt (máx. 6 archivos).</span></div></div>
        <div className="wa-skills-github-row">
          <input value={githubUrl} onChange={event => setGithubUrl(event.target.value)} placeholder="https://github.com/usuario/repo/blob/main/habilidad.md" aria-label="Enlace de GitHub" onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void importGithubSkills(); } }} />
          <button type="button" className="wa-secondary-button" onClick={() => void importGithubSkills()} disabled={githubBusy || !githubUrl.trim()}><Download size={14} /> {githubBusy ? "Leyendo GitHub…" : "Importar de GitHub"}</button>
        </div>
      </div>

      <Dialog open={galleryOpen} onOpenChange={setGalleryOpen}>
        <DialogContent className="wa-skills-gallery-dialog">
          <DialogHeader className="wa-skills-gallery-heading">
            <DialogTitle>Galería social</DialogTitle>
            <DialogDescription>Plantillas de la comunidad y oficiales. La estrella cuenta las instalaciones. Instala solo las que te sirvan; nada viene activado por defecto.</DialogDescription>
          </DialogHeader>
          <div className="wa-skills-gallery-filters" role="group" aria-label="Filtrar galería">
            <button type="button" className={`wa-skills-gallery-filter ${galleryFilter === "all" ? "is-active" : ""}`} aria-pressed={galleryFilter === "all"} onClick={() => setGalleryFilter("all")}>Todas</button>
            <button type="button" className={`wa-skills-gallery-filter ${galleryFilter === "popular" ? "is-active" : ""}`} aria-pressed={galleryFilter === "popular"} onClick={() => setGalleryFilter("popular")}>Populares</button>
            <button type="button" className={`wa-skills-gallery-filter ${galleryFilter === "new" ? "is-active" : ""}`} aria-pressed={galleryFilter === "new"} onClick={() => setGalleryFilter("new")}>Nuevas</button>
            <button type="button" className={`wa-skills-gallery-filter ${galleryFilter === "not-installed" ? "is-active" : ""}`} aria-pressed={galleryFilter === "not-installed"} onClick={() => setGalleryFilter("not-installed")}>No instaladas</button>
          </div>
          <div className="wa-skills-gallery-scroll">
            {gallery.length === 0 ? <p className="wa-knowledge-import-empty">La galería está vacía por ahora. Publica una de tus habilidades para compartirla.</p> : visibleGallery.length === 0 ? <p className="wa-knowledge-import-empty">No hay habilidades con este filtro.</p> : <div className="wa-skills-gallery-grid">
              {visibleGallery.map(template => <article className="wa-skills-gallery-card" key={template.id}>
                <div className="wa-skills-gallery-card-head"><span className="wa-skills-gallery-category">{template.category}</span>{template.isOfficial && <span className="wa-skills-gallery-badge">Oficial</span>}{template.isMine && <span className="wa-skills-gallery-badge is-mine">Tuya</span>}{template.isInstalled && <span className="wa-skills-gallery-badge is-installed">Instalada</span>}<span className="wa-skills-gallery-badge wa-skills-gallery-stars" title={`${template.installs} instalaciones`} aria-label={`${template.installs} instalaciones`}><Star size={11} fill="currentColor" aria-hidden="true" /> {template.installs}</span></div>
                <h4>{template.name}</h4>
                <p>{template.description || "Sin descripción."}</p>
                {template.alwaysActive && <small>Siempre activa</small>}
                <button type="button" className="wa-secondary-button" onClick={() => void installTemplate(template)} disabled={galleryBusyId === template.id || Boolean(template.isInstalled)}><Download size={14} /> {galleryBusyId === template.id ? "Instalando…" : template.isInstalled ? "Ya instalada" : "Instalar en mi cuenta"}</button>
              </article>)}
            </div>}
          </div>
          <div className="wa-skills-gallery-footer"><button type="button" className="wa-secondary-button" onClick={() => setGalleryOpen(false)}>Cerrar galería</button></div>
        </DialogContent>
      </Dialog>
    </section>

    {error && <div className="wa-knowledge-inline-note is-error" role="alert"><CircleAlert size={15} /> {error}</div>}
  </form>;
}

function skillKey(skill: Skill) {
  return skill.id ?? `draft-${skill.position}`;
}

function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return <label className={`wa-form-field ${className}`}><span className="wa-field-label">{label}</span>{children}{hint && <span className="wa-knowledge-field-hint">{hint}</span>}</label>;
}

function CharacterCount({ value, limit }: { value: string; limit: number }) {
  return <span className="wa-knowledge-character-count">{value.length.toLocaleString("es")}/{limit.toLocaleString("es")} caracteres</span>;
}
