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
    const failedProducts: number[] = [];
    try {
      await apiRequest("/api/agent-config", { method: "PUT", body: JSON.stringify({ agentInstructions: instructions, generalKnowledge }) });
      for (const product of products) {
        try {
          if (product.title.trim()) {
            const result = await apiRequest<{ product: Product }>(`/api/agent-products/${product.position}`, { method: "PUT", body: JSON.stringify(product) });
            setProducts(current => current.map(item => item.position === product.position ? { ...item, id: result.product.id } : item));
          } else if (product.id) {
            await apiRequest(`/api/agent-products/${product.position}`, { method: "DELETE" });
          }
        } catch {
          failedProducts.push(product.position);
        }
      }
      if (failedProducts.length) {
        toast.error("Conocimiento guardado parcialmente", { description: `Se guardaron las instrucciones y la información general, pero falló el guardado o borrado del producto${failedProducts.length === 1 ? "" : "s"} ${failedProducts.join(", ")}. Vuelve a intentarlo.` });
      } else {
        toast.success("Conocimiento guardado", { description: "El agente utilizará estas instrucciones y productos en sus respuestas." });
      }
    } catch (error) {
      toast.error("No se pudo guardar la configuración general", { description: error instanceof Error ? error.message : "Verifica el servidor." });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="wa-field-hint">Cargando conocimiento del agente…</p>;
  return <form onSubmit={save}>
    <section className="wa-connection-card" aria-label="Conocimiento e instrucciones del agente">
      <div className="wa-card-heading"><div className="wa-provider-icon"><BookOpen size={20} /></div><div><h2>Conocimiento del agente</h2><p>Una sola configuración clara para que el agente actúe como tú.</p></div></div>
      <label className="wa-form-field"><span className="wa-field-label">Cómo debe actuar el agente</span><textarea maxLength={12000} value={instructions} onChange={event => setInstructions(event.target.value)} placeholder="Actúa como un vendedor cercano y confiable. Haz preguntas, no inventes datos y ofrece productos complementarios cuando tenga sentido…" rows={7} /><CharacterCount value={instructions} limit={12000} /></label>
      <label className="wa-form-field"><span className="wa-field-label">Información sobre ti o tu negocio</span><textarea maxLength={30000} value={generalKnowledge} onChange={event => setGeneralKnowledge(event.target.value)} placeholder="Quién eres, qué haces, horarios, formas de pago, políticas y cualquier información que el agente deba conocer…" rows={7} /><CharacterCount value={generalKnowledge} limit={30000} /></label>
    </section>
    <section className="wa-connection-card" aria-label="Catálogo de productos">
      <div className="wa-card-heading"><div className="wa-provider-icon wa-openrouter-provider"><BookOpen size={20} /></div><div><h2>Catálogo de productos</h2><p>Agrega hasta tres productos para que el agente pueda recomendarlos.</p></div></div>
      <div className="wa-products-grid">{products.map(product => <div className="wa-product-editor" key={product.position}><div className="wa-product-editor-heading"><strong>Producto {product.position}</strong>{product.id && <span className="wa-status-connected">Guardado</span>}</div><label className="wa-form-field"><span className="wa-field-label">Título</span><input maxLength={160} value={product.title} onChange={event => updateProduct(product.position, "title", event.target.value)} placeholder="Nombre del producto" /><CharacterCount value={product.title} limit={160} /></label><label className="wa-form-field"><span className="wa-field-label">Palabras clave</span><input maxLength={500} value={product.keywords} onChange={event => updateProduct(product.position, "keywords", event.target.value)} placeholder="ventas, curso, WhatsApp" /><CharacterCount value={product.keywords} limit={500} /></label><label className="wa-form-field"><span className="wa-field-label">Descripción</span><textarea maxLength={4000} value={product.description} onChange={event => updateProduct(product.position, "description", event.target.value)} placeholder="Qué incluye y para quién es" rows={3} /><CharacterCount value={product.description} limit={4000} /></label><div className="wa-form-grid"><label className="wa-form-field"><span className="wa-field-label">Precio</span><input maxLength={80} value={product.price} onChange={event => updateProduct(product.position, "price", event.target.value)} placeholder="29" /><CharacterCount value={product.price} limit={80} /></label><label className="wa-form-field"><span className="wa-field-label">Moneda</span><input maxLength={12} value={product.currency} onChange={event => updateProduct(product.position, "currency", event.target.value)} placeholder="USD" /><CharacterCount value={product.currency} limit={12} /></label></div><label className="wa-form-field"><span className="wa-field-label">Tipo</span><input maxLength={80} value={product.productType} onChange={event => updateProduct(product.position, "productType", event.target.value)} placeholder="Producto, servicio, infoproducto…" /><CharacterCount value={product.productType} limit={80} /></label><label className="wa-form-field"><span className="wa-field-label"><LinkIcon size={13} /> Enlace web</span><input type="url" maxLength={1000} value={product.webUrl} onChange={event => updateProduct(product.position, "webUrl", event.target.value)} placeholder="https://..." /><CharacterCount value={product.webUrl} limit={1000} /></label><label className="wa-form-field"><span className="wa-field-label">Disponibilidad</span><input maxLength={500} value={product.availability} onChange={event => updateProduct(product.position, "availability", event.target.value)} placeholder="Disponible, entrega en 3 días…" /><CharacterCount value={product.availability} limit={500} /></label><label className="wa-form-field"><span className="wa-field-label">Datos adicionales</span><textarea maxLength={4000} value={product.extraDetails} onChange={event => updateProduct(product.position, "extraDetails", event.target.value)} placeholder="Garantía, características, complementos…" rows={3} /><CharacterCount value={product.extraDetails} limit={4000} /></label>{product.id && <button type="button" className="wa-secondary-button" onClick={() => void clearProduct(product)} disabled={saving}><Trash2 size={14} /> Vaciar producto</button>}</div>)}</div>
      <div className="wa-card-actions"><button type="submit" className="wa-primary-button" disabled={saving}><Save size={15} /> {saving ? "Guardando…" : "Guardar conocimiento"}</button></div>
      <div className="wa-disabled-reason">En la siguiente etapa podrás cargar archivos .txt y enlaces para que el agente detecte productos automáticamente antes de guardarlos.</div>
    </section>
  </form>;
}

function CharacterCount({ value, limit }: { value: string; limit: number }) {
  return <span className="wa-field-hint">{value.length}/{limit} caracteres</span>;
}
