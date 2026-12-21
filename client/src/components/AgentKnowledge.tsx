import { FormEvent, useEffect, useState } from "react";
import { BookOpen, Link as LinkIcon, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";

type Product = { id?: string; position: number; title: string; keywords: string; description: string; price: string; currency: string; productType: string; webUrl: string; availability: string; extraDetails: string; isActive: boolean };
const blankProduct = (position: number): Product => ({ position, title: "", keywords: "", description: "", price: "", currency: "USD", productType: "Producto", webUrl: "", availability: "", extraDetails: "", isActive: true });

export default function AgentKnowledge() {
  const [instructions, setInstructions] = useState("");
  const [generalKnowledge, setGeneralKnowledge] = useState("");
  const [products, setProducts] = useState([1, 2, 3].map(blankProduct));
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<{ agentInstructions: string; generalKnowledge: string; products: Product[] }>("/api/agent-config").then(result => {
      setInstructions(result.agentInstructions);
      setGeneralKnowledge(result.generalKnowledge);
      setProducts([1, 2, 3].map(position => result.products.find(product => product.position === position) ?? blankProduct(position)));
    }).catch(error => toast.error("No se pudo cargar el conocimiento", { description: error instanceof Error ? error.message : "Revisa el servidor." })).finally(() => setLoading(false));
  }, []);

  const updateProduct = (position: number, field: keyof Product, value: string) => setProducts(current => current.map(product => product.position === position ? { ...product, [field]: value } : product));

  const clearProduct = async (product: Product) => {
    if (product.id) {
      try {
        await apiRequest(`/api/agent-products/${product.position}`, { method: "DELETE" });
      } catch (error) {
        toast.error("No se pudo vaciar el producto", { description: error instanceof Error ? error.message : "Verifica el servidor." });
        return;
      }
    }
    setProducts(current => current.map(item => item.position === product.position ? blankProduct(item.position) : item));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await apiRequest("/api/agent-config", { method: "PUT", body: JSON.stringify({ agentInstructions: instructions, generalKnowledge }) });
      for (const product of products) {
        if (product.title.trim()) {
          const result = await apiRequest<{ product: Product }>(`/api/agent-products/${product.position}`, { method: "PUT", body: JSON.stringify(product) });
          setProducts(current => current.map(item => item.position === product.position ? { ...item, id: result.product.id } : item));
        }
        else if (product.id) await apiRequest(`/api/agent-products/${product.position}`, { method: "DELETE" });
      }
      toast.success("Conocimiento guardado", { description: "El agente utilizará estas instrucciones y productos en sus respuestas." });
    } catch (error) {
      toast.error("No se pudo guardar el conocimiento", { description: error instanceof Error ? error.message : "Verifica el servidor." });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="wa-field-hint">Cargando conocimiento del agente…</p>;
  return <form onSubmit={save}>
    <section className="wa-connection-card" aria-label="Conocimiento e instrucciones del agente">
      <div className="wa-card-heading"><div className="wa-provider-icon"><BookOpen size={20} /></div><div><h2>Conocimiento del agente</h2><p>Una sola configuración clara para que el agente actúe como tú.</p></div></div>
      <label className="wa-form-field"><span className="wa-field-label">Cómo debe actuar el agente</span><textarea value={instructions} onChange={event => setInstructions(event.target.value)} placeholder="Actúa como un vendedor cercano y confiable. Haz preguntas, no inventes datos y ofrece productos complementarios cuando tenga sentido…" rows={7} /><span className="wa-field-hint">Estas son las instrucciones principales. No necesitas crear varias skills.</span></label>
      <label className="wa-form-field"><span className="wa-field-label">Información sobre ti o tu negocio</span><textarea value={generalKnowledge} onChange={event => setGeneralKnowledge(event.target.value)} placeholder="Quién eres, qué haces, horarios, formas de pago, políticas y cualquier información que el agente deba conocer…" rows={7} /></label>
    </section>
    <section className="wa-connection-card" aria-label="Catálogo de productos">
      <div className="wa-card-heading"><div className="wa-provider-icon wa-openrouter-provider"><BookOpen size={20} /></div><div><h2>Catálogo de productos</h2><p>Agrega hasta tres productos para que el agente pueda recomendarlos.</p></div></div>
      <div className="wa-products-grid">{products.map(product => <div className="wa-product-editor" key={product.position}><div className="wa-product-editor-heading"><strong>Producto {product.position}</strong>{product.id && <span className="wa-status-connected">Guardado</span>}</div><label className="wa-form-field"><span className="wa-field-label">Título</span><input value={product.title} onChange={event => updateProduct(product.position, "title", event.target.value)} placeholder="Nombre del producto" /></label><label className="wa-form-field"><span className="wa-field-label">Palabras clave</span><input value={product.keywords} onChange={event => updateProduct(product.position, "keywords", event.target.value)} placeholder="ventas, curso, WhatsApp" /></label><label className="wa-form-field"><span className="wa-field-label">Descripción</span><textarea value={product.description} onChange={event => updateProduct(product.position, "description", event.target.value)} placeholder="Qué incluye y para quién es" rows={3} /></label><div className="wa-form-grid"><label className="wa-form-field"><span className="wa-field-label">Precio</span><input value={product.price} onChange={event => updateProduct(product.position, "price", event.target.value)} placeholder="29" /></label><label className="wa-form-field"><span className="wa-field-label">Moneda</span><input value={product.currency} onChange={event => updateProduct(product.position, "currency", event.target.value)} placeholder="USD" /></label></div><label className="wa-form-field"><span className="wa-field-label">Tipo</span><input value={product.productType} onChange={event => updateProduct(product.position, "productType", event.target.value)} placeholder="Producto, servicio, infoproducto…" /></label><label className="wa-form-field"><span className="wa-field-label"><LinkIcon size={13} /> Enlace web</span><input type="url" value={product.webUrl} onChange={event => updateProduct(product.position, "webUrl", event.target.value)} placeholder="https://..." /></label><label className="wa-form-field"><span className="wa-field-label">Disponibilidad</span><input value={product.availability} onChange={event => updateProduct(product.position, "availability", event.target.value)} placeholder="Disponible, entrega en 3 días…" /></label><label className="wa-form-field"><span className="wa-field-label">Datos adicionales</span><textarea value={product.extraDetails} onChange={event => updateProduct(product.position, "extraDetails", event.target.value)} placeholder="Garantía, características, complementos…" rows={3} /></label>{product.id && <button type="button" className="wa-secondary-button" onClick={() => void clearProduct(product)} disabled={saving}><Trash2 size={14} /> Vaciar producto</button>}</div>)}</div>
      <div className="wa-card-actions"><button type="submit" className="wa-primary-button" disabled={saving}><Save size={15} /> {saving ? "Guardando…" : "Guardar conocimiento"}</button></div>
      <div className="wa-disabled-reason">En la siguiente etapa podrás cargar archivos .txt y enlaces para que el agente detecte productos automáticamente antes de guardarlos.</div>
    </section>
  </form>;
}
