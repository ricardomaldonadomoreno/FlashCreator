import { FormEvent, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Globe, Power } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";

type Props = { locked: boolean; onSaved?: () => void };
type PublicConfig = { publicSlug: string | null; publicChatEnabled: boolean; publicDisplayName: string };

export default function PublicChatSettings({ locked, onSaved }: Props) {
  const [slug, setSlug] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<PublicConfig>("/api/agent-config/public")
      .then(config => {
        setSlug(config.publicSlug ?? "");
        setDisplayName(config.publicDisplayName ?? "");
        setEnabled(config.publicChatEnabled);
      })
      .catch(error => toast.error("No se pudo cargar el chat público", { description: error instanceof Error ? error.message : "Revisa el servidor." }))
      .finally(() => setLoading(false));
  }, []);

  const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const publicPath = cleanSlug ? `/chat/${cleanSlug}` : "";
  const publicUrl = publicPath ? `${window.location.origin}${publicPath}` : "";

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(cleanSlug)) {
      toast.error("Enlace no válido", { description: "Usa de 3 a 40 caracteres: letras minúsculas, números y guiones." });
      return;
    }
    setSaving(true);
    try {
      const result = await apiRequest<PublicConfig>("/api/agent-config/public", { method: "PUT", body: JSON.stringify({ slug: cleanSlug, enabled, displayName: displayName.trim() }) });
      setSlug(result.publicSlug ?? cleanSlug);
      setDisplayName(result.publicDisplayName ?? "");
      setEnabled(result.publicChatEnabled);
      onSaved?.();
      toast.success(enabled ? "Chat web activado" : "Chat web guardado apagado", { description: publicPath });
    } catch (error) {
      toast.error("No se pudo guardar el chat web", { description: error instanceof Error ? error.message : "Verifica el servidor." });
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar", { description: "Copia el enlace manualmente." });
    }
  };

  return (
    <section className="wa-connection-card" aria-label="Chat público en página web">
      <div className="wa-card-heading">
        <div className="wa-provider-icon wa-openrouter-provider"><Globe size={20} /></div>
        <div>
          <h2>Configura tu chat web</h2>
          <p>Un enlace público para que los visitantes hablen con tu agente sin WhatsApp ni Meta.</p>
        </div>
        <span className={`wa-connection-badge ${enabled ? "" : "is-off"}`}><i /> {enabled ? "Activo" : "Apagado"}</span>
      </div>
      <div className="wa-provider-callout wa-ai-callout"><Globe size={16} /><span>Comparte este enlace en tu web, redes o tarjetas. Solo responde si lo mantienes activado.</span></div>
      {loading ? <p className="wa-field-hint">Cargando tu chat público…</p> : (
        <form onSubmit={event => void save(event)} className="wa-provider-add-form">
          <div className="wa-form-grid wa-openrouter-fields">
            <label className="wa-form-field">
              <span className="wa-field-label">Nombre visible del agente</span>
              <input value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="Ej. El agente de Mi Tienda" maxLength={80} />
            </label>
            <label className="wa-form-field">
              <span className="wa-field-label">Enlace de tu chat</span>
              <div className="wa-public-slug-row">
                <span>/chat/</span>
                <input value={slug} onChange={event => setSlug(event.target.value)} placeholder="mi-negocio" maxLength={40} aria-label="Enlace del chat público" />
              </div>
              <span className="wa-field-hint">Solo letras minúsculas, números y guiones (3 a 40 caracteres).</span>
            </label>
          </div>
          <label className="wa-fallback-free-toggle">
            <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
            <Power size={14} /> Activar el chat para visitantes
          </label>
          {publicPath && <p className="wa-field-hint">Tu enlace será: <strong>{publicUrl}</strong></p>}
          <div className="wa-card-actions">
            <button type="submit" className="wa-primary-button" disabled={locked || saving}>{saving ? "Guardando…" : "Guardar chat web"}</button>
            {publicPath && enabled && <button type="button" className="wa-secondary-button" onClick={() => void copyLink()}><Copy size={14} /> {copied ? "Copiado" : "Copiar enlace"}</button>}
            {publicPath && enabled && <a className="wa-secondary-button" href={publicPath} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Abrir chat</a>}
          </div>
          {!enabled && <p className="wa-field-hint">Mientras esté apagado, el enlace muestra «Chat no disponible» y no gasta tokens.</p>}
          {copied && <p className="wa-agent-test-result is-ok"><Check size={15} /><span><strong>Enlace copiado</strong><small>Pégalo donde quieras atender visitantes.</small></span></p>}
        </form>
      )}
    </section>
  );
}
