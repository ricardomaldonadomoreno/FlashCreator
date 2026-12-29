import { useEffect, useState } from "react";
import { Check, ChevronDown, CircleAlert, ClipboardPaste, FileUp, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";
import AgentSkillsEditor from "@/components/AgentSkillsEditor";

type ProductSuggestion = { title: string; productType: string; keywords: string; description: string; price: string; currency: string; webUrl: string; availability: string; extraDetails: string };
type KnowledgeSkillSuggestion = { name: string; description: string; content: string; triggers: string; alwaysActive: boolean; isActive: boolean };
type BusinessCard = { name: string; description: string; content: string; triggers: string };
type ImportProposal = { generalKnowledge: string; products: ProductSuggestion[]; knowledgeSkills?: KnowledgeSkillSuggestion[]; sourceUrl: string | null; sourceLabel?: string | null; pagesVisited?: string[]; modelUsed?: string; usedFallback?: boolean };
type ConfigResponse = { agentInstructions: string; generalKnowledge: string; updatedAt: string | null };
const IMPORT_TEXT_LIMIT = 30_000;
const isBusinessCardName = (name: string) => /^conocimiento:/i.test(name.trim());

export default function AgentKnowledge() {
  const [instructions, setInstructions] = useState("");
  const [generalKnowledge, setGeneralKnowledge] = useState("");
  const [loading, setLoading] = useState(Boolean(supabase));
  const [importOpen, setImportOpen] = useState(false);
  const [importSource, setImportSource] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [importFileBusy, setImportFileBusy] = useState(false);
  const [importProposal, setImportProposal] = useState<ImportProposal | null>(null);
  const [includeGeneralSuggestion, setIncludeGeneralSuggestion] = useState(true);
  const [generateKnowledgeSkills, setGenerateKnowledgeSkills] = useState(true);
  const [includeKnowledgeSuggestions, setIncludeKnowledgeSuggestions] = useState<boolean[]>([]);
  const [creatingKnowledgeSkills, setCreatingKnowledgeSkills] = useState(false);
  const [skillsReloadKey, setSkillsReloadKey] = useState(0);
  const [businessCards, setBusinessCards] = useState<BusinessCard[]>([]);
  const [expandedCard, setExpandedCard] = useState<string | null>(null);
  const [businessListOpen, setBusinessListOpen] = useState(false);
  const [addSkillFileBusy, setAddSkillFileBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteBusy, setPasteBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<ConfigResponse>("/api/agent-config").then(result => {
      setInstructions(result.agentInstructions);
      setGeneralKnowledge(result.generalKnowledge);
    }).catch(error => toast.error("No se pudo cargar el conocimiento", { description: error instanceof Error ? error.message : "Revisa el servidor." })).finally(() => setLoading(false));
    void apiRequest<{ skills: BusinessCard[] }>("/api/agent-skills").then(result => {
      setBusinessCards(result.skills.filter(skill => isBusinessCardName(skill.name)));
    }).catch(() => setBusinessCards([]));
  }, []);

  const requestImportProposal = async (source: string, sourceLabel = "") => {
    const proposal = await apiRequest<ImportProposal>("/api/agent-knowledge/import", { method: "POST", body: JSON.stringify({ source, sourceLabel, generateKnowledgeSkills }) });
    setImportProposal(proposal);
    setIncludeGeneralSuggestion(Boolean(proposal.generalKnowledge.trim()));
    setIncludeKnowledgeSuggestions((proposal.knowledgeSkills ?? []).map(() => true));
    if (proposal.usedFallback) toast.info("Análisis completado con un modelo de respaldo", { description: proposal.modelUsed ?? "El proveedor pasó al siguiente modelo configurado." });
    return proposal;
  };

  const generateImportProposal = async () => {
    if (!importSource.trim() || importLoading || importFileBusy) return;
    setImportLoading(true);
    setImportProposal(null);
    try {
      await requestImportProposal(importSource.trim());
    } catch (error) {
      toast.error("No se pudo preparar la información", { description: error instanceof Error ? error.message : "Revisa el enlace o intenta con texto copiado." });
    } finally {
      setImportLoading(false);
    }
  };

  const importTextFile = async (file: File | undefined) => {
    if (!file || importFileBusy || importLoading) return;
    setImportFileBusy(true);
    setImportProposal(null);
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error("El archivo está vacío.");
      if (text.length > IMPORT_TEXT_LIMIT) throw new Error(`El archivo supera los ${IMPORT_TEXT_LIMIT.toLocaleString("es")} caracteres permitidos. Resume su contenido o pega aquí solo la parte relevante.`);
      await requestImportProposal(text.trim(), `Archivo: ${file.name}`);
      toast.success("Archivo analizado", { description: "Revisa el borrador y aplica solo lo que quieras conservar." });
    } catch (error) {
      toast.error("No se pudo analizar el archivo", { description: error instanceof Error ? error.message : "Prueba con un archivo .txt o .md legible." });
    } finally {
      setImportFileBusy(false);
    }
  };

  const addSkillFile = async (files: FileList | File[] | null | undefined) => {
    const fileList = files ? Array.from(files) : [];
    if (!fileList.length || addSkillFileBusy) return;
    setAddSkillFileBusy(true);
    try {
      const created: BusinessCard[] = [];
      const failedFiles: string[] = [];
      for (const file of fileList) {
        try {
          const markdown = await file.text();
          if (!markdown.trim()) throw new Error("El archivo está vacío.");
          const result = await apiRequest<{ draft: Omit<KnowledgeSkillSuggestion, "isActive">; drafts?: Array<Omit<KnowledgeSkillSuggestion, "isActive">> }>("/api/agent-skill-templates/import-markdown", { method: "POST", body: JSON.stringify({ markdown, fileName: file.name }) });
          const drafts = result.drafts?.length ? result.drafts : [result.draft];
          for (const draft of drafts) {
            const name = /^conocimiento:/i.test(draft.name.trim()) ? draft.name : `Conocimiento: ${draft.name}`;
            await apiRequest("/api/agent-skills", { method: "POST", body: JSON.stringify({ ...draft, name, alwaysActive: false, isActive: true }) });
            created.push({ name, description: draft.description, content: draft.content, triggers: draft.triggers });
          }
        } catch {
          failedFiles.push(file.name);
        }
      }
      if (created.length) {
        setBusinessCards(current => {
          const seen = new Set(current.map(card => card.name));
          return [...created.filter(card => !seen.has(card.name)), ...current];
        });
        setBusinessListOpen(true);
        setSkillsReloadKey(key => key + 1);
      }
      if (created.length) {
        toast.success("Fichas agregadas", { description: `${created.length} ficha${created.length === 1 ? "" : "s"} desde ${fileList.length} archivo${fileList.length === 1 ? "" : "s"} en Datos del negocio. No se usó tu modelo.` });
      }
      if (failedFiles.length) {
        toast.error(failedFiles.length === fileList.length ? "No se pudo agregar ninguna ficha" : "Algunas fichas no se agregaron", { description: `Revisa que sean .md válidos: ${failedFiles.join(", ")}.` });
      }
      if (!created.length && !failedFiles.length) {
        toast.error("No se pudo agregar la ficha", { description: "Revisa que sea un .md válido." });
      }
    } catch (error) {
      toast.error("No se pudo agregar la ficha", { description: error instanceof Error ? error.message : "Revisa que sea un .md válido." });
    } finally {
      setAddSkillFileBusy(false);
    }
  };

  const addPastedFicha = async () => {
    const markdown = pasteText.trim();
    if (!markdown || pasteBusy) return;
    setPasteBusy(true);
    try {
      const result = await apiRequest<{ draft: Omit<KnowledgeSkillSuggestion, "isActive">; drafts?: Array<Omit<KnowledgeSkillSuggestion, "isActive">> }>("/api/agent-skill-templates/import-markdown", { method: "POST", body: JSON.stringify({ markdown, fileName: "ficha-pegada.md" }) });
      const drafts = result.drafts?.length ? result.drafts : [result.draft];
      const created: BusinessCard[] = [];
      for (const draft of drafts) {
        const name = /^conocimiento:/i.test(draft.name.trim()) ? draft.name : `Conocimiento: ${draft.name}`;
        await apiRequest("/api/agent-skills", { method: "POST", body: JSON.stringify({ ...draft, name, alwaysActive: false, isActive: true }) });
        created.push({ name, description: draft.description, content: draft.content, triggers: draft.triggers });
      }
      setBusinessCards(current => {
        const seen = new Set(current.map(card => card.name));
        return [...created.filter(card => !seen.has(card.name)), ...current];
      });
      setBusinessListOpen(true);
      setSkillsReloadKey(key => key + 1);
      setPasteText("");
      setPasteOpen(false);
      toast.success("Fichas agregadas", { description: `${created.length} ficha${created.length === 1 ? "" : "s"} pegada${created.length === 1 ? "" : "s"} en Datos del negocio. No se usó tu modelo.` });
    } catch (pasteError) {
      toast.error("No se pudo agregar la ficha pegada", { description: pasteError instanceof Error ? pasteError.message : "Revisa que sea Markdown válido." });
    } finally {
      setPasteBusy(false);
    }
  };

  const applyImportProposal = async () => {
    if (!importProposal) return;
    const created: BusinessCard[] = [];
    const createCard = async (skill: KnowledgeSkillSuggestion) => {
      await apiRequest("/api/agent-skills", { method: "POST", body: JSON.stringify({ ...skill, alwaysActive: false, isActive: true }) });
      created.push({ name: skill.name, description: skill.description, content: skill.content, triggers: skill.triggers });
    };
    if (includeGeneralSuggestion && importProposal.generalKnowledge.trim()) {
      try {
        await createCard({
          name: "Conocimiento: Información general del negocio",
          description: "Ficha general del negocio: qué es, horarios, ubicación, pagos, envíos y políticas.",
          content: importProposal.generalKnowledge.trim(),
          triggers: "información general, horario, ubicación, pago, envío, política, contacto",
          alwaysActive: false,
          isActive: true,
        });
      } catch (error) {
        toast.error("No se pudo crear la ficha general", { description: error instanceof Error ? error.message : "Revisa esta sección e inténtalo de nuevo." });
      }
    }
    for (const product of importProposal.products) {
      try {
        await createCard({
          name: `Conocimiento: ${product.title}`,
          description: [product.productType, product.description].filter(Boolean).join(" · ").slice(0, 600),
          content: [
            product.title,
            product.productType && `Tipo: ${product.productType}`,
            product.description && `Descripción: ${product.description}`,
            product.price && `Precio: ${product.price} ${product.currency}`,
            product.availability && `Disponibilidad: ${product.availability}`,
            product.webUrl && `Enlace: ${product.webUrl}`,
            product.extraDetails && `Detalles extra: ${product.extraDetails}`,
          ].filter(Boolean).join("\n"),
          triggers: product.keywords || product.title,
          alwaysActive: false,
          isActive: true,
        });
      } catch (error) {
        toast.error(`No se pudo crear la ficha de ${product.title}`, { description: error instanceof Error ? error.message : "Revisa esta sección e inténtalo de nuevo." });
      }
    }
    setCreatingKnowledgeSkills(true);
    try {
      for (const skill of (importProposal.knowledgeSkills ?? []).filter((_, index) => includeKnowledgeSuggestions[index])) {
        await createCard(skill);
      }
    } catch (error) {
      toast.error("No se pudieron crear todas las fichas del negocio", { description: error instanceof Error ? error.message : "Revisa esta sección e inténtalo de nuevo." });
    } finally {
      setCreatingKnowledgeSkills(false);
    }
    if (!created.length) {
      toast.error("Selecciona al menos una sugerencia disponible.");
      return;
    }
    setBusinessCards(current => {
      const seen = new Set(current.map(card => card.name));
      return [...created.filter(card => !seen.has(card.name)), ...current];
    });
    setBusinessListOpen(true);
    setSkillsReloadKey(key => key + 1);
    toast.success("Fichas del negocio creadas", { description: `${created.length} ficha${created.length === 1 ? "" : "s"} en Datos del negocio, bajo demanda por tema.` });
    setImportProposal(null);
    setImportOpen(false);
  };

  if (loading) return <p className="wa-field-hint">Cargando conocimiento del agente…</p>;

  return <div className="wa-knowledge-form">
    <header className="wa-knowledge-heading">
      <div>
        <div className="wa-settings-kicker">PERSONALIZA TU ASISTENTE</div>
        <h2>Conocimiento del agente</h2>
        <p>Dos cosas distintas: arriba, las habilidades fijas con las que opera el agente. Abajo, la biblioteca de datos de tu negocio.</p>
      </div>
    </header>

    <div className="wa-knowledge-inline-note" role="status">
      <CircleAlert size={15} />
      <span><strong>Modelos gratuitos de OpenRouter:</strong> tienen límites diarios y de velocidad, así que procesar texto aquí puede fallar. Si usas un modelo free, crea las habilidades y las fichas con un agente externo y luego impórtalas como archivos .md.</span>
      <Link href="/ajustes/conocimiento/modelos-free" className="wa-secondary-button">Ver instrucciones</Link>
    </div>

    {!supabase && <div className="wa-knowledge-inline-note"><CircleAlert size={15} /> Conecta Supabase para guardar este conocimiento.</div>}

    <section aria-labelledby="agent-skills-title">
      <AgentSkillsEditor reloadKey={skillsReloadKey} />
    </section>

    <section className="wa-knowledge-section" id="business-library" aria-labelledby="business-library-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">02</span><div><h3 id="business-library-title">Datos del negocio</h3><p>La biblioteca de lo que tu negocio vende y ofrece. Se crea desde “Completar con información” como fichas por tema, incluidos productos, y el agente las carga solo cuando el cliente pregunta por ese tema.</p></div></div>
      <div className="wa-knowledge-import-toolbar"><span>¿Tienes la información en una página o documento?</span><span className="wa-knowledge-import-toolbar-actions"><label className={`wa-secondary-button ${addSkillFileBusy || !supabase ? "is-disabled" : ""}`}><FileUp size={14} /> {addSkillFileBusy ? "Agregando…" : "Agregar ficha"}<input type="file" multiple accept=".md,.markdown,.txt,text/markdown,text/plain" hidden disabled={addSkillFileBusy || !supabase} onChange={event => { void addSkillFile(event.target.files); event.currentTarget.value = ""; }} /></label><button type="button" className="wa-secondary-button" onClick={() => setPasteOpen(open => !open)} aria-expanded={pasteOpen} aria-controls="wa-business-paste-panel"><ClipboardPaste size={14} /> {pasteOpen ? "Cerrar pegado" : "Pegar Markdown"}</button><button type="button" className="wa-secondary-button" onClick={() => { setImportOpen(open => !open); setImportProposal(null); }}><Sparkles size={14} /> {importOpen ? "Cerrar importador" : "Completar con información"}</button></span></div>
      {pasteOpen && <div id="wa-business-paste-panel" className="wa-skills-paste-panel">
        <label className="wa-form-field"><span className="wa-field-label">Pega el Markdown de tus fichas del negocio</span><textarea maxLength={20000} value={pasteText} onChange={event => setPasteText(event.target.value)} placeholder={"---\nname: Conocimiento: Precios\ndescription: Cuándo debe usarse esta ficha\ntriggers: precio, pago, costo\n---\n\n# Precios\n\nEscribe aquí solo los datos reales de tu negocio…"} rows={8} /><span className="wa-knowledge-example">Copia el bloque completo que te entregó tu agente en el chat (con --- name/description/triggers --- o envuelto en ```markdown). No necesitas crear un archivo .md. Son fichas privadas de tu negocio: no se comparten ni van a la biblioteca de skills.</span></label>
        <div className="wa-knowledge-import-actions"><button type="button" className="wa-primary-button" onClick={() => void addPastedFicha()} disabled={pasteBusy || !pasteText.trim() || !supabase}><ClipboardPaste size={14} /> {pasteBusy ? "Agregando…" : "Agregar ficha pegada"}</button><button type="button" className="wa-secondary-button" onClick={() => setPasteOpen(false)}>Cancelar</button></div>
      </div>}
      {importOpen && <div className="wa-knowledge-importer">
        <p className="wa-knowledge-inline-note" role="note"><CircleAlert size={15} /><span>Si usas modelo free puede que no funcione. Usa las instrucciones: <Link href="/ajustes/conocimiento/modelos-free">/ajustes/conocimiento/modelos-free</Link></span></p>
        <label className="wa-form-field"><span className="wa-field-label">Enlace público, texto o archivo del negocio</span><textarea maxLength={30000} value={importSource} onChange={event => setImportSource(event.target.value)} placeholder="Pega una URL pública (https://…) o copia aquí la información del negocio." rows={4} /><span className="wa-knowledge-example">El agente extrae los datos de este texto y los maqueta en Markdown como fichas del negocio. Si pegas la página principal de tu sitio, también revisamos sus subpáginas del mismo sitio. La página debe ser pública y accesible sin iniciar sesión. También puedes subir un archivo .txt o .md.</span></label>
        <label className="wa-knowledge-import-choice"><input type="checkbox" checked={generateKnowledgeSkills} onChange={event => setGenerateKnowledgeSkills(event.target.checked)} /><span><strong>Generar fichas del negocio por tema</strong><small>Usa el modelo fijo guardado en Agente para extraer los datos y segmentarlos en fichas privadas por tema. Se cargan solo cuando el cliente pregunta por ese tema, para gastar menos contexto.</small></span></label>
        <div className="wa-knowledge-import-actions"><button type="button" className="wa-primary-button" onClick={() => void generateImportProposal()} disabled={importLoading || importFileBusy || !importSource.trim() || !supabase}><Sparkles size={14} /> {importLoading ? "Analizando información…" : "Preparar sugerencias"}</button><label className={`wa-secondary-button ${importFileBusy || importLoading || !supabase ? "is-disabled" : ""}`}><FileUp size={14} /> {importFileBusy ? "Analizando archivo…" : "Subir archivo .txt o .md"}<input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" hidden disabled={importFileBusy || importLoading || !supabase} onChange={event => { void importTextFile(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label></div>
        {importProposal && <div className="wa-knowledge-import-preview" aria-live="polite">
          <div className="wa-knowledge-import-preview-heading"><strong>Revisa lo encontrado antes de aplicarlo</strong><span>{importProposal.sourceUrl ? `Fuente: ${importProposal.sourceUrl}` : importProposal.sourceLabel ? `Fuente: ${importProposal.sourceLabel}` : "Fuente: texto pegado"}</span></div>
          {importProposal.pagesVisited && importProposal.pagesVisited.length > 0 && <p className="wa-knowledge-example">También se revisaron {importProposal.pagesVisited.length} subpágina{importProposal.pagesVisited.length === 1 ? "" : "s"} del mismo sitio: {importProposal.pagesVisited.join(" · ")}</p>}
          {importProposal.generalKnowledge && <label className="wa-knowledge-import-choice"><input type="checkbox" checked={includeGeneralSuggestion} onChange={event => setIncludeGeneralSuggestion(event.target.checked)} /><span>Crear ficha: Información general del negocio</span></label>}
          {importProposal.generalKnowledge ? <textarea className="wa-knowledge-import-general" maxLength={12000} value={importProposal.generalKnowledge} onChange={event => setImportProposal(current => current ? { ...current, generalKnowledge: event.target.value } : current)} rows={5} /> : <p className="wa-knowledge-import-empty">No se encontraron datos generales claros. Puedes probar pegando más información.</p>}
          {importProposal.products.length > 0 && <div className="wa-knowledge-import-products"><strong>Productos o servicios detectados</strong><span className="wa-knowledge-example">Cada uno se creará como su propia ficha del negocio.</span>{importProposal.products.map((product, index) => <div className="wa-knowledge-import-product" key={`${product.title}-${index}`}><span><b>{product.title}</b><small>{[product.productType, product.price && `${product.price} ${product.currency}`].filter(Boolean).join(" · ") || product.description}</small></span></div>)}</div>}
          {(importProposal.knowledgeSkills ?? []).length > 0 && <div className="wa-knowledge-import-products"><strong>Fichas del negocio detectadas</strong><span className="wa-knowledge-example">Se crearán en esta biblioteca, encendidas y bajo demanda: el agente cargará solo el tema que coincida con la pregunta.</span>{(importProposal.knowledgeSkills ?? []).map((skill, index) => <label className="wa-knowledge-import-product" key={`${skill.name}-${index}`}><input type="checkbox" checked={Boolean(includeKnowledgeSuggestions[index])} onChange={event => setIncludeKnowledgeSuggestions(current => current.map((selected, item) => item === index ? event.target.checked : selected))} /><span><b>{skill.name}</b><small>{skill.description || skill.content.slice(0, 160)}</small><small>Disparadores: {skill.triggers || "sin palabras clave"}</small></span></label>)}</div>}
          {importProposal.products.length === 0 && !importProposal.generalKnowledge && !(importProposal.knowledgeSkills ?? []).length && <p className="wa-knowledge-import-empty">No se encontraron sugerencias. Prueba con otra página o pega más texto.</p>}
          <div className="wa-knowledge-import-actions"><button type="button" className="wa-secondary-button" onClick={() => setImportProposal(null)}>Descartar</button><button type="button" className="wa-primary-button" onClick={() => void applyImportProposal()} disabled={creatingKnowledgeSkills || (!includeGeneralSuggestion && !includeKnowledgeSuggestions.some(Boolean) && importProposal.products.length === 0)}><Check size={14} /> {creatingKnowledgeSkills ? "Creando fichas…" : "Aplicar selección"}</button></div>
        </div>}
      </div>}

      <div className="wa-knowledge-import-products">
        <div className={`wa-business-cards-heading ${businessListOpen ? "is-open" : ""}`}>
          <div className="wa-business-cards-heading-text"><strong>Fichas del negocio{businessCards.length ? ` (${businessCards.length})` : ""}</strong><span className="wa-knowledge-example">Se muestran aquí, como tarjetas, pero no están en Habilidades del agente. El agente carga solo la ficha del tema que pregunta el cliente.</span></div>
          <button type="button" className="wa-skills-section-toggle" aria-expanded={businessListOpen} aria-controls="business-cards-list" onClick={() => setBusinessListOpen(open => !open)}><span>{businessListOpen ? "Cerrar" : "Ver fichas"}</span><ChevronDown size={15} /></button>
        </div>
        {businessListOpen && <div id="business-cards-list">
          {businessCards.length === 0
            ? <p className="wa-knowledge-import-empty">Todavía no hay fichas. Completa con información para crear la primera.</p>
            : <div className="wa-knowledge-products">{businessCards.map((card, index) => {
                const title = card.name.replace(/^Conocimiento:\s*/i, "");
                const isExpanded = expandedCard === card.name;
                const tokens = card.content ? Math.max(1, Math.round(card.content.length / 4)) : 0;
                return <article className={`wa-knowledge-product ${isExpanded ? "is-expanded" : ""}`} key={`${card.name}-${index}`}>
                  <button type="button" className="wa-knowledge-product-toggle" aria-expanded={isExpanded} onClick={() => setExpandedCard(isExpanded ? null : card.name)}>
                    <span className="wa-knowledge-product-number">{String(index + 1).padStart(2, "0")}</span>
                    <span className="wa-knowledge-product-summary"><strong>{title}</strong><small>{card.description || "Sin descripción"} · ~{tokens.toLocaleString("es")} tokens</small></span>
                    <span className="wa-knowledge-product-badge is-saved">Guardada</span>
                    <ChevronDown size={17} className="wa-knowledge-chevron" />
                  </button>
                  {isExpanded && <div className="wa-knowledge-product-body">
                    <p className="wa-knowledge-example"><strong>Disparadores:</strong> {card.triggers || "sin palabras clave"}</p>
                    <div className="wa-knowledge-import-general" style={{ whiteSpace: "pre-wrap" }}>{card.content || "Sin contenido."}</div>
                    <div className="wa-knowledge-product-actions"><button type="button" className="wa-secondary-button" onClick={() => setExpandedCard(null)}>Cerrar</button></div>
                  </div>}
                </article>;
              })}</div>}
        </div>}
      </div>
    </section>
  </div>;
}
