import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Check, ChevronDown, CircleAlert, FileUp, Link as LinkIcon, Save, Sparkles, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";
import AgentSkillsEditor from "@/components/AgentSkillsEditor";

type Product = { id?: string; position: number; title: string; keywords: string; description: string; price: string; currency: string; productType: string; webUrl: string; availability: string; extraDetails: string; isActive: boolean; updatedAt?: string };
type ProductSuggestion = Omit<Product, "id" | "position" | "isActive" | "updatedAt">;
type KnowledgeSkillSuggestion = { name: string; description: string; content: string; triggers: string; alwaysActive: boolean; isActive: boolean };
type ImportProposal = { generalKnowledge: string; products: ProductSuggestion[]; knowledgeSkills?: KnowledgeSkillSuggestion[]; sourceUrl: string | null; sourceLabel?: string | null; pagesVisited?: string[]; modelUsed?: string; usedFallback?: boolean };
type ConfigResponse = { agentInstructions: string; generalKnowledge: string; updatedAt: string | null; products: Product[] };
const blankProduct = (position: number): Product => ({ position, title: "", keywords: "", description: "", price: "", currency: "USD", productType: "Producto", webUrl: "", availability: "", extraDetails: "", isActive: true });
const productContent = (product: Product) => JSON.stringify([product.title, product.keywords, product.description, product.price, product.currency, product.productType, product.webUrl, product.availability, product.extraDetails, product.isActive]);
const generalContent = (instructions: string, generalKnowledge: string) => JSON.stringify([instructions, generalKnowledge]);
const IMPORT_TEXT_LIMIT = 30_000;

export default function AgentKnowledge() {
  const [instructions, setInstructions] = useState("");
  const [generalKnowledge, setGeneralKnowledge] = useState("");
  const [products, setProducts] = useState([1, 2, 3].map(blankProduct));
  const [savedProducts, setSavedProducts] = useState([1, 2, 3].map(blankProduct));
  const [savedGeneral, setSavedGeneral] = useState(generalContent("", ""));
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [expandedPosition, setExpandedPosition] = useState<number | null>(null);
  const [productErrors, setProductErrors] = useState<Record<number, string>>({});
  const [configError, setConfigError] = useState("");
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importSource, setImportSource] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [importFileBusy, setImportFileBusy] = useState(false);
  const [importProposal, setImportProposal] = useState<ImportProposal | null>(null);
  const [includeGeneralSuggestion, setIncludeGeneralSuggestion] = useState(true);
  const [includeProductSuggestions, setIncludeProductSuggestions] = useState<boolean[]>([]);
  const [generateKnowledgeSkills, setGenerateKnowledgeSkills] = useState(true);
  const [includeKnowledgeSuggestions, setIncludeKnowledgeSuggestions] = useState<boolean[]>([]);
  const [creatingKnowledgeSkills, setCreatingKnowledgeSkills] = useState(false);
  const [skillsReloadKey, setSkillsReloadKey] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<ConfigResponse>("/api/agent-config").then(result => {
      const loadedProducts = [1, 2, 3].map(position => result.products.find(product => product.position === position) ?? blankProduct(position));
      setInstructions(result.agentInstructions);
      setGeneralKnowledge(result.generalKnowledge);
      setProducts(loadedProducts);
      setSavedProducts(loadedProducts);
      setSavedGeneral(generalContent(result.agentInstructions, result.generalKnowledge));
      setLastSavedAt(result.updatedAt);
    }).catch(error => toast.error("No se pudo cargar el conocimiento", { description: error instanceof Error ? error.message : "Revisa el servidor." })).finally(() => setLoading(false));
  }, []);

  const dirtyGeneral = savedGeneral !== generalContent(instructions, generalKnowledge);
  const dirtyProducts = products.some(product => productContent(product) !== productContent(savedProducts.find(saved => saved.position === product.position) ?? blankProduct(product.position)));
  const hasChanges = dirtyGeneral || dirtyProducts;
  const configuredCount = products.filter(product => product.title.trim()).length;
  const freeProductPositions = products.filter(product => !product.title.trim() && !savedProducts.find(saved => saved.position === product.position)?.id).map(product => product.position);

  const requestImportProposal = async (source: string, sourceLabel = "") => {
    const proposal = await apiRequest<ImportProposal>("/api/agent-knowledge/import", { method: "POST", body: JSON.stringify({ source, sourceLabel, generateKnowledgeSkills }) });
    setImportProposal(proposal);
    setIncludeGeneralSuggestion(Boolean(proposal.generalKnowledge.trim()));
    setIncludeProductSuggestions(proposal.products.map((_, index) => index < freeProductPositions.length));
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

  const applyImportProposal = async () => {
    if (!importProposal) return;
    let applied = 0;
    if (includeGeneralSuggestion && importProposal.generalKnowledge.trim()) {
      const suggestion = importProposal.generalKnowledge.trim();
      setGeneralKnowledge(current => current.trim() ? `${current.trim()}\n\n${suggestion}` : suggestion);
      applied++;
    }
    const positions = freeProductPositions;
    const selected = importProposal.products.map((product, index) => ({ product, index })).filter(({ index }) => includeProductSuggestions[index]).slice(0, positions.length);
    if (selected.length) {
      setProducts(current => {
        const drafts = new Map(selected.map(({ product }, index) => [positions[index], { ...blankProduct(positions[index]), ...product, isActive: true }]));
        return current.map(product => drafts.get(product.position) ?? product);
      });
      setExpandedPosition(positions[selected.length - 1] ?? null);
      applied += selected.length;
    }
    const selectedKnowledge = (importProposal.knowledgeSkills ?? []).filter((_, index) => includeKnowledgeSuggestions[index]);
    let createdKnowledge = 0;
    if (selectedKnowledge.length) {
      setCreatingKnowledgeSkills(true);
      try {
        for (const skill of selectedKnowledge) {
          await apiRequest("/api/agent-skills", { method: "POST", body: JSON.stringify({ ...skill, alwaysActive: false, isActive: true }) });
          createdKnowledge++;
        }
        if (createdKnowledge) setSkillsReloadKey(key => key + 1);
      } catch (error) {
        toast.error("No se pudieron crear todas las fichas del negocio", { description: error instanceof Error ? error.message : "Revisa esta sección e inténtalo de nuevo." });
      } finally {
        setCreatingKnowledgeSkills(false);
      }
    }
    applied += createdKnowledge;
    if (!applied) {
      toast.error("Selecciona al menos una sugerencia disponible.");
      return;
    }
    toast.success(createdKnowledge ? "Fichas del negocio creadas" : "Sugerencias añadidas como borrador", { description: createdKnowledge ? `${createdKnowledge} ficha${createdKnowledge === 1 ? "" : "s"} del negocio bajo demanda en esta sección.${includeGeneralSuggestion && importProposal.generalKnowledge.trim() ? " Pulsa Guardar conocimiento para confirmar el resto." : ""}` : "Revisa los campos y pulsa Guardar conocimiento para confirmar." });
    setImportProposal(null);
    setImportOpen(false);
  };

  const updateProduct = (position: number, field: keyof Product, value: string) => {
    setProducts(current => current.map(product => product.position === position ? { ...product, [field]: value } : product));
    setProductErrors(current => ({ ...current, [position]: "" }));
  };

  const removeProductDraft = (position: number) => {
    setProducts(current => current.map(product => product.position === position ? blankProduct(position) : product));
    setProductErrors(current => ({ ...current, [position]: "" }));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!hasChanges || saving) return;
    setSaving(true);
    setConfigError("");
    setProductErrors({});
    let configFailed = false;
    const failedPositions: number[] = [];
    let savedSomething = false;

    if (dirtyGeneral) {
      try {
        const result = await apiRequest<{ saved: boolean; updatedAt: string }>("/api/agent-config", { method: "PUT", body: JSON.stringify({ agentInstructions: instructions, generalKnowledge }) });
        setSavedGeneral(generalContent(instructions, generalKnowledge));
        if (result.updatedAt) setLastSavedAt(result.updatedAt);
        savedSomething = true;
      } catch (error) {
        configFailed = true;
        setConfigError(error instanceof Error ? error.message : "No se pudo guardar esta sección.");
      }
    }

    for (const product of products) {
      const savedProduct = savedProducts.find(item => item.position === product.position) ?? blankProduct(product.position);
      if (productContent(product) === productContent(savedProduct)) continue;
      try {
        if (product.title.trim()) {
          const result = await apiRequest<{ product: Product }>(`/api/agent-products/${product.position}`, { method: "PUT", body: JSON.stringify(product) });
          setProducts(current => current.map(item => item.position === product.position ? { ...item, id: result.product.id, updatedAt: result.product.updatedAt } : item));
          setSavedProducts(current => current.map(item => item.position === product.position ? result.product : item));
        } else if (savedProduct.id) {
          await apiRequest(`/api/agent-products/${product.position}`, { method: "DELETE" });
          const empty = blankProduct(product.position);
          setProducts(current => current.map(item => item.position === product.position ? empty : item));
          setSavedProducts(current => current.map(item => item.position === product.position ? empty : item));
        } else {
          failedPositions.push(product.position);
          setProductErrors(current => ({ ...current, [product.position]: "Escribe un nombre para el producto antes de guardar sus otros datos." }));
          continue;
        }
        savedSomething = true;
      } catch (error) {
        failedPositions.push(product.position);
        setProductErrors(current => ({ ...current, [product.position]: error instanceof Error ? error.message : "No se pudo guardar este producto." }));
      }
    }

    if (savedSomething) setLastSavedAt(new Date().toISOString());
    if (configFailed || failedPositions.length) {
      const details = [configFailed ? "las instrucciones o información del negocio" : "", failedPositions.length ? `los productos ${failedPositions.join(", ")}` : ""].filter(Boolean).join(" y ");
      toast.error("Guardado parcial", { description: `No se pudieron guardar ${details}. Tus cambios siguen en pantalla para que puedas reintentarlo.` });
    } else {
      toast.success("Conocimiento guardado", { description: "El agente ya puede usar estas instrucciones y productos." });
    }
    setSaving(false);
  };

  if (loading) return <p className="wa-field-hint">Cargando conocimiento del agente…</p>;

  return <form className="wa-knowledge-form" onSubmit={save}>
    <header className="wa-knowledge-heading">
      <div>
        <div className="wa-settings-kicker">PERSONALIZA TU ASISTENTE</div>
        <h2>Conocimiento del agente</h2>
        <p>Esta página tiene dos cosas distintas: las habilidades fijas con las que opera el agente, y la biblioteca de datos de tu negocio.</p>
      </div>
      <Link href="/probaragente" className="wa-secondary-button"><Sparkles size={15} /> Probar agente</Link>
    </header>

    <div className={`wa-knowledge-status ${hasChanges ? "is-dirty" : "is-saved"}`} role="status">
      {hasChanges ? <CircleAlert size={15} /> : <Check size={15} />}
      <span>{hasChanges ? "Tienes cambios sin guardar en la biblioteca del negocio" : lastSavedAt ? `Guardado ${formatSavedAt(lastSavedAt)}` : "Todavía no hay cambios guardados"}</span>
      <span className="wa-knowledge-status-count">{configuredCount} de 3 productos</span>
    </div>

    {!supabase && <div className="wa-knowledge-inline-note"><CircleAlert size={15} /> Conecta Supabase para guardar este conocimiento.</div>}

    <section className="wa-knowledge-section" aria-labelledby="agent-skills-section-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">01</span><div><h3 id="agent-skills-section-title">Habilidades del agente</h3><p>Reglas fijas de comportamiento con las que opera el agente. No son los datos de tu negocio.</p></div></div>
      <AgentSkillsEditor reloadKey={skillsReloadKey} />
    </section>

    <section className="wa-knowledge-section" aria-labelledby="business-library-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">02</span><div><h3 id="business-library-title">Datos del negocio</h3><p>La biblioteca de lo que tu negocio vende y ofrece: productos, precios, horarios, pagos y políticas. Se crean fichas por tema desde “Completar con información”; el agente las carga solo cuando el cliente pregunta por ese tema.</p></div></div>
      <div className="wa-knowledge-import-toolbar"><span>¿Tienes la información en una página o documento?</span><button type="button" className="wa-secondary-button" onClick={() => { setImportOpen(open => !open); setImportProposal(null); }}><Sparkles size={14} /> {importOpen ? "Cerrar importador" : "Completar con información"}</button></div>
      {importOpen && <div className="wa-knowledge-importer">
        <label className="wa-form-field"><span className="wa-field-label">Enlace público, texto o archivo del negocio</span><textarea maxLength={30000} value={importSource} onChange={event => setImportSource(event.target.value)} placeholder="Pega una URL pública (https://…) o copia aquí la información del negocio." rows={4} /><span className="wa-knowledge-example">El agente extrae los datos de este texto y los maqueta en Markdown como fichas del negocio, incluidos tus productos o servicios. Si pegas la página principal de tu sitio, también revisamos sus subpáginas del mismo sitio. La página debe ser pública y accesible sin iniciar sesión. También puedes subir un archivo .txt o .md.</span></label>
        <label className="wa-knowledge-import-choice"><input type="checkbox" checked={generateKnowledgeSkills} onChange={event => setGenerateKnowledgeSkills(event.target.checked)} /><span><strong>Generar fichas del negocio por tema</strong><small>Usa el modelo fijo guardado en Agente para extraer los datos y segmentarlos en fichas privadas por tema. Se cargan solo cuando el cliente pregunta por ese tema, para gastar menos contexto.</small></span></label>
        <div className="wa-knowledge-import-actions"><button type="button" className="wa-primary-button" onClick={() => void generateImportProposal()} disabled={importLoading || importFileBusy || !importSource.trim() || !supabase}><Sparkles size={14} /> {importLoading ? "Analizando información…" : "Preparar sugerencias"}</button><label className={`wa-secondary-button ${importFileBusy || importLoading || !supabase ? "is-disabled" : ""}`}><FileUp size={14} /> {importFileBusy ? "Analizando archivo…" : "Subir archivo .txt o .md"}<input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" hidden disabled={importFileBusy || importLoading || !supabase} onChange={event => { void importTextFile(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label></div>
        {importProposal && <div className="wa-knowledge-import-preview" aria-live="polite">
          <div className="wa-knowledge-import-preview-heading"><strong>Revisa lo encontrado antes de aplicarlo</strong><span>{importProposal.sourceUrl ? `Fuente: ${importProposal.sourceUrl}` : importProposal.sourceLabel ? `Fuente: ${importProposal.sourceLabel}` : "Fuente: texto pegado"}</span></div>
          {importProposal.pagesVisited && importProposal.pagesVisited.length > 0 && <p className="wa-knowledge-example">También se revisaron {importProposal.pagesVisited.length} subpágina{importProposal.pagesVisited.length === 1 ? "" : "s"} del mismo sitio: {importProposal.pagesVisited.join(" · ")}</p>}
          {importProposal.generalKnowledge && <label className="wa-knowledge-import-choice"><input type="checkbox" checked={includeGeneralSuggestion} onChange={event => setIncludeGeneralSuggestion(event.target.checked)} /><span>Incluir en “Datos del negocio”</span></label>}
          {importProposal.generalKnowledge ? <textarea className="wa-knowledge-import-general" maxLength={12000} value={importProposal.generalKnowledge} onChange={event => setImportProposal(current => current ? { ...current, generalKnowledge: event.target.value } : current)} rows={5} /> : <p className="wa-knowledge-import-empty">No se encontraron datos generales claros. Puedes probar pegando más información.</p>}
          {importProposal.products.length > 0 && <div className="wa-knowledge-import-products"><strong>Productos o servicios detectados</strong>{importProposal.products.map((product, index) => <label className={`wa-knowledge-import-product ${!freeProductPositions[index] ? "is-unavailable" : ""}`} key={`${product.title}-${index}`}><input type="checkbox" checked={Boolean(includeProductSuggestions[index])} disabled={!freeProductPositions[index]} onChange={event => setIncludeProductSuggestions(current => current.map((selected, item) => item === index ? event.target.checked : selected))} /><span><b>{product.title}</b><small>{[product.productType, product.price && `${product.price} ${product.currency}`].filter(Boolean).join(" · ") || product.description}</small>{!freeProductPositions[index] && <em>No hay espacio libre; no se sobrescribirán productos guardados.</em>}</span></label>)}</div>}
          {(importProposal.knowledgeSkills ?? []).length > 0 && <div className="wa-knowledge-import-products"><strong>Fichas del negocio detectadas</strong><span className="wa-knowledge-example">Se crearán en esta biblioteca, encendidas y bajo demanda: el agente cargará solo el tema que coincida con la pregunta.</span>{(importProposal.knowledgeSkills ?? []).map((skill, index) => <label className="wa-knowledge-import-product" key={`${skill.name}-${index}`}><input type="checkbox" checked={Boolean(includeKnowledgeSuggestions[index])} onChange={event => setIncludeKnowledgeSuggestions(current => current.map((selected, item) => item === index ? event.target.checked : selected))} /><span><b>{skill.name}</b><small>{skill.description || skill.content.slice(0, 160)}</small><small>Disparadores: {skill.triggers || "sin palabras clave"}</small></span></label>)}</div>}
          {importProposal.products.length === 0 && !importProposal.generalKnowledge && !(importProposal.knowledgeSkills ?? []).length && <p className="wa-knowledge-import-empty">No se encontraron sugerencias. Prueba con otra página o pega más texto.</p>}
          <div className="wa-knowledge-import-actions"><button type="button" className="wa-secondary-button" onClick={() => setImportProposal(null)}>Descartar</button><button type="button" className="wa-primary-button" onClick={() => void applyImportProposal()} disabled={creatingKnowledgeSkills || (!includeGeneralSuggestion && !includeProductSuggestions.some(Boolean) && !includeKnowledgeSuggestions.some(Boolean))}><Check size={14} /> {creatingKnowledgeSkills ? "Creando fichas…" : "Aplicar selección"}</button></div>
        </div>}
      </div>}
      <label className="wa-form-field"><span className="wa-field-label">Datos del negocio</span><textarea maxLength={30000} value={generalKnowledge} onChange={event => setGeneralKnowledge(event.target.value)} placeholder="Ejemplo: Somos una tienda de… Atendemos de lunes a viernes… Aceptamos pagos por… Nuestra política de cambios es…" rows={6} /><CharacterCount value={generalKnowledge} limit={30000} /><span className="wa-knowledge-example">Incluye horarios, ubicación, formas de pago, envíos, políticas y preguntas frecuentes.</span></label>

      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">03</span><div><h3 id="products-title">Productos y servicios</h3><p>Lo que tu negocio vende u ofrece, como parte de la biblioteca. Puedes completarlo a mano o desde “Completar con información”.</p></div></div>
      <div className="wa-knowledge-products">{products.map(product => {
        const isExpanded = expandedPosition === product.position;
        const savedProduct = savedProducts.find(item => item.position === product.position) ?? blankProduct(product.position);
        const isSaved = Boolean(savedProduct.id) && productContent(product) === productContent(savedProduct);
        const willRemove = !product.title.trim() && Boolean(savedProduct.id);
        return <article className={`wa-knowledge-product ${isExpanded ? "is-expanded" : ""}`} key={product.position}>
          <button type="button" className="wa-knowledge-product-toggle" aria-expanded={isExpanded} onClick={() => setExpandedPosition(isExpanded ? null : product.position)}>
            <span className="wa-knowledge-product-number">{String(product.position).padStart(2, "0")}</span>
            <span className="wa-knowledge-product-summary"><strong>{product.title.trim() || `Producto ${product.position}`}</strong><small>{product.title.trim() ? [product.productType, product.price && `${product.price} ${product.currency}`].filter(Boolean).join(" · ") : "Espacio disponible · pulsa para agregar"}</small></span>
            <span className={`wa-knowledge-product-badge ${productErrors[product.position] ? "has-error" : isSaved ? "is-saved" : willRemove || product.title.trim() ? "is-pending" : "is-empty"}`}>{productErrors[product.position] ? "Error al guardar" : isSaved ? "Guardado" : willRemove ? "Se quitará al guardar" : product.title.trim() ? "Sin guardar" : "Disponible"}</span>
            <ChevronDown size={17} className="wa-knowledge-chevron" />
          </button>
          {isExpanded && <div className="wa-knowledge-product-body">
            <div className="wa-knowledge-product-grid">
              <Field label="Nombre" hint="El nombre que el agente debe usar." className="span-two"><input maxLength={160} value={product.title} onChange={event => updateProduct(product.position, "title", event.target.value)} placeholder="Ej. Asesoría de ventas" />{product.title && <CharacterCount value={product.title} limit={160} />}</Field>
              <Field label="Tipo"><input maxLength={80} value={product.productType} onChange={event => updateProduct(product.position, "productType", event.target.value)} placeholder="Producto o servicio" /></Field>
              <Field label="Palabras clave" hint="Términos que ayudan a identificar cuándo recomendarlo." className="span-two"><input maxLength={500} value={product.keywords} onChange={event => updateProduct(product.position, "keywords", event.target.value)} placeholder="Ej. ventas, asesoría, capacitación" />{product.keywords && <CharacterCount value={product.keywords} limit={500} />}</Field>
              <Field label="Precio"><input maxLength={80} value={product.price} onChange={event => updateProduct(product.position, "price", event.target.value)} placeholder="Ej. 29" /></Field>
              <Field label="Moneda"><input maxLength={12} value={product.currency} onChange={event => updateProduct(product.position, "currency", event.target.value)} placeholder="USD" /></Field>
              <Field label="Descripción" hint="Qué incluye y para quién es." className="span-two"><textarea maxLength={4000} value={product.description} onChange={event => updateProduct(product.position, "description", event.target.value)} placeholder="Describe brevemente qué ofreces y a quién le puede servir." rows={3} />{product.description && <CharacterCount value={product.description} limit={4000} />}</Field>
              <Field label="Disponibilidad"><input maxLength={500} value={product.availability} onChange={event => updateProduct(product.position, "availability", event.target.value)} placeholder="Ej. Disponible; entrega en 3 días" /></Field>
              <Field label="Enlace web" hint="Opcional."><span className="wa-knowledge-url-field"><LinkIcon size={14} /><input type="url" maxLength={1000} value={product.webUrl} onChange={event => updateProduct(product.position, "webUrl", event.target.value)} placeholder="https://…" /></span></Field>
              <Field label="Detalles adicionales" hint="Garantía, características o complementos." className="span-two"><textarea maxLength={4000} value={product.extraDetails} onChange={event => updateProduct(product.position, "extraDetails", event.target.value)} placeholder="Añade cualquier detalle que ayude al agente a explicarlo con precisión." rows={3} />{product.extraDetails && <CharacterCount value={product.extraDetails} limit={4000} />}</Field>
            </div>
            {productErrors[product.position] && <p className="wa-knowledge-product-error" role="alert"><CircleAlert size={14} /> {productErrors[product.position]}</p>}
            {savedProduct.updatedAt && isSaved && <p className="wa-knowledge-product-saved">Última actualización: {formatSavedAt(savedProduct.updatedAt)}</p>}
            <div className="wa-knowledge-product-actions">{(product.title.trim() || savedProduct.id) && <button type="button" className="wa-knowledge-remove" onClick={() => removeProductDraft(product.position)} disabled={saving}><Trash2 size={14} /> Quitar producto</button>}<button type="button" className="wa-secondary-button" onClick={() => setExpandedPosition(null)}>Cerrar</button></div>
          </div>}
        </article>;
      })}</div>
    </section>

    {configError && <div className="wa-knowledge-inline-note is-error" role="alert"><CircleAlert size={15} /> No se guardó la información general: {configError}</div>}
    <footer className="wa-knowledge-savebar"><div><strong>{saving ? "Guardando cambios…" : hasChanges ? "Cambios pendientes" : "Todo está al día"}</strong><span>{saving ? "No cierres esta página hasta que termine." : hasChanges ? "Guarda para actualizar el contexto del agente." : "Tus instrucciones y productos están guardados."}</span></div><button type="submit" className="wa-primary-button" disabled={saving || !hasChanges || !supabase}><Save size={15} /> {saving ? "Guardando…" : "Guardar conocimiento"}</button></footer>
  </form>;
}

function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return <label className={`wa-form-field ${className}`}><span className="wa-field-label">{label}</span>{children}{hint && <span className="wa-knowledge-field-hint">{hint}</span>}</label>;
}

function CharacterCount({ value, limit }: { value: string; limit: number }) {
  return <span className="wa-knowledge-character-count">{value.length.toLocaleString("es")}/{limit.toLocaleString("es")} caracteres</span>;
}

function formatSavedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recientemente";
  return new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
