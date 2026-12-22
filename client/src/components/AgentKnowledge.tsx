import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Check, ChevronDown, CircleAlert, Link as LinkIcon, Save, Sparkles, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";

type Product = { id?: string; position: number; title: string; keywords: string; description: string; price: string; currency: string; productType: string; webUrl: string; availability: string; extraDetails: string; isActive: boolean; updatedAt?: string };
type ConfigResponse = { agentInstructions: string; generalKnowledge: string; updatedAt: string | null; products: Product[] };
const blankProduct = (position: number): Product => ({ position, title: "", keywords: "", description: "", price: "", currency: "USD", productType: "Producto", webUrl: "", availability: "", extraDetails: "", isActive: true });
const productContent = (product: Product) => JSON.stringify([product.title, product.keywords, product.description, product.price, product.currency, product.productType, product.webUrl, product.availability, product.extraDetails, product.isActive]);
const generalContent = (instructions: string, generalKnowledge: string) => JSON.stringify([instructions, generalKnowledge]);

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
        <p>Define cómo responde y qué debe saber de tu negocio. Estos datos se incorporan al contexto cuando le pides una respuesta.</p>
      </div>
      <Link href="/probaragente" className="wa-secondary-button"><Sparkles size={15} /> Probar agente</Link>
    </header>

    <div className={`wa-knowledge-status ${hasChanges ? "is-dirty" : "is-saved"}`} role="status">
      {hasChanges ? <CircleAlert size={15} /> : <Check size={15} />}
      <span>{hasChanges ? "Tienes cambios sin guardar" : lastSavedAt ? `Guardado ${formatSavedAt(lastSavedAt)}` : "Todavía no hay cambios guardados"}</span>
      <span className="wa-knowledge-status-count">{configuredCount} de 3 productos</span>
    </div>

    {!supabase && <div className="wa-knowledge-inline-note"><CircleAlert size={15} /> Conecta Supabase para guardar este conocimiento.</div>}

    <section className="wa-knowledge-section" aria-labelledby="agent-behavior-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">01</span><div><h3 id="agent-behavior-title">Cómo debe actuar</h3><p>Define el tono, el estilo y las reglas que debe seguir en cada respuesta.</p></div></div>
      <label className="wa-form-field"><span className="wa-field-label">Instrucciones del agente</span><textarea maxLength={12000} value={instructions} onChange={event => setInstructions(event.target.value)} placeholder="Ejemplo: Responde con un tono cercano y profesional. Haz preguntas para entender lo que necesita la persona, no inventes datos y recomienda un producto solo cuando sea relevante…" rows={6} /><CharacterCount value={instructions} limit={12000} /><span className="wa-knowledge-example">Puedes indicar tono, idioma, cómo saludar y qué hacer cuando falte información.</span></label>
    </section>

    <section className="wa-knowledge-section" aria-labelledby="business-knowledge-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">02</span><div><h3 id="business-knowledge-title">Sobre tu negocio</h3><p>Información factual que el agente puede usar para responder preguntas.</p></div></div>
      <label className="wa-form-field"><span className="wa-field-label">Datos del negocio</span><textarea maxLength={30000} value={generalKnowledge} onChange={event => setGeneralKnowledge(event.target.value)} placeholder="Ejemplo: Somos una tienda de… Atendemos de lunes a viernes… Aceptamos pagos por… Nuestra política de cambios es…" rows={6} /><CharacterCount value={generalKnowledge} limit={30000} /><span className="wa-knowledge-example">Incluye horarios, ubicación, formas de pago, envíos, políticas y preguntas frecuentes.</span></label>
    </section>

    <section className="wa-knowledge-section" aria-labelledby="products-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">03</span><div><h3 id="products-title">Productos y servicios</h3><p>Agrega hasta tres opciones para que el agente las recomiende cuando encajen.</p></div></div>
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
