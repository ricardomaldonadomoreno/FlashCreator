import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, CircleAlert, ExternalLink, KeyRound, LockKeyhole, MessageCircle, Radio, ShieldCheck, Sparkles, Webhook, Wifi } from "lucide-react";
import { toast } from "sonner";
import WaAppShell from "@/components/WaAppShell";
import { apiRequest, supabase } from "@/lib/supabase";

type SetupTab = "meta" | "openrouter";
type SettingsResponse = { configured: boolean; secureStorageReady: boolean; metaConnected: boolean; openRouterConnected: boolean; phoneNumberId: string; wabaId: string; openRouterModel: string; assistantInstructions: string };
const emptySettings: SettingsResponse = { configured: false, secureStorageReady: false, metaConnected: false, openRouterConnected: false, phoneNumberId: "", wabaId: "", openRouterModel: "", assistantInstructions: "" };

export default function Settings() {
  const [tab, setTab] = useState<SetupTab>("meta");
  const [settings, setSettings] = useState(emptySettings);
  const [meta, setMeta] = useState({ accessToken: "", appSecret: "", verifyToken: "" });
  const [openRouter, setOpenRouter] = useState({ apiKey: "", model: "", instructions: "" });
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const locked = !supabase || loading || Boolean(loadError) || !settings.secureStorageReady;

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<SettingsResponse>("/api/settings").then((result) => {
      setSettings(result);
      setOpenRouter({ apiKey: "", model: result.openRouterModel, instructions: result.assistantInstructions });
    }).catch(error => setLoadError(error instanceof Error ? error.message : "No se pudo cargar la configuración."))
      .finally(() => setLoading(false));
  }, []);

  const webhookUrl = useMemo(() => `${window.location.origin}/api/webhooks/meta`, []);

  const save = async (event: FormEvent, provider: SetupTab) => {
    event.preventDefault();
    if (!supabase) {
      toast.error("Supabase no está configurado", { description: "Añade las variables públicas y privadas indicadas en .env.example." });
      return;
    }
    setSaving(true);
    try {
      await apiRequest<{ saved: boolean }>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          phoneNumberId: settings.phoneNumberId,
          wabaId: settings.wabaId,
          accessToken: meta.accessToken,
          appSecret: meta.appSecret,
          verifyToken: meta.verifyToken,
          openrouterApiKey: openRouter.apiKey,
          openrouterModel: openRouter.model,
          assistantInstructions: openRouter.instructions,
        }),
      });
      setSettings(current => ({ ...current, configured: true, metaConnected: provider === "meta" ? true : current.metaConnected, openRouterConnected: provider === "openrouter" ? true : current.openRouterConnected, openRouterModel: openRouter.model || current.openRouterModel }));
      if (provider === "meta") setMeta({ accessToken: "", appSecret: "", verifyToken: "" });
      else setOpenRouter(current => ({ ...current, apiKey: "" }));
      toast.success("Ajustes guardados", { description: "Los secretos nunca se volvieron a mostrar en el navegador." });
    } catch (error) {
      toast.error("No se pudieron guardar los ajustes", { description: error instanceof Error ? error.message : "Verifica el servidor y vuelve a intentar." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <WaAppShell>
      <div className="wa-settings-page">
        <header className="wa-settings-topbar">
          <Link href="/bandeja" className="wa-back-link"><ArrowLeft size={16} /> Volver a la bandeja</Link>
          <span className="wa-settings-top-note"><ShieldCheck size={15} /> Credenciales cifradas en el servidor</span>
        </header>
        <div className="wa-settings-content">
          <div className="wa-settings-heading">
            <div className="wa-settings-kicker">CONFIGURACIÓN DEL ESPACIO</div>
            <h1>Conecta tus herramientas</h1>
            <p>Prepara Meta para recibir y enviar mensajes, y OpenRouter para asistir con borradores. Tú mantienes el control de cada envío.</p>
          </div>
          <div className="wa-setup-progress">
            <div className={`wa-setup-step ${supabase ? "is-active" : "is-current"}`}><span>01</span><div><strong>Cuenta</strong><small>{supabase ? "Sesión activa" : "Supabase pendiente"}</small></div></div>
            <ChevronRight size={16} className="wa-step-chevron" />
            <div className={`wa-setup-step ${tab === "meta" ? "is-current" : ""}`}><span>02</span><div><strong>WhatsApp</strong><small>Meta Cloud API</small></div></div>
            <ChevronRight size={16} className="wa-step-chevron" />
            <div className={`wa-setup-step ${tab === "openrouter" ? "is-current" : ""}`}><span>03</span><div><strong>Asistente</strong><small>OpenRouter</small></div></div>
          </div>
          {!supabase && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Vista de demostración</strong><p>Configura las variables de Supabase en Vercel para habilitar inicio de sesión y almacenamiento cifrado. No escribas claves reales aquí mientras las variables falten.</p></div></div>}
          {loadError && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>No se pudo consultar Supabase</strong><p>{loadError}</p></div></div>}
          {supabase && !loading && !loadError && !settings.secureStorageReady && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Falta preparar el cifrado del servidor</strong><p>Define WAASSIST_ENCRYPTION_KEY como una clave privada de 32 bytes codificada en 64 caracteres hexadecimales antes de introducir credenciales.</p></div></div>}
          {loading && <p className="wa-field-hint">Cargando la configuración segura…</p>}

          <div className="wa-settings-tabs" role="tablist" aria-label="Integraciones">
            <button type="button" role="tab" aria-selected={tab === "meta"} className={tab === "meta" ? "is-active" : ""} onClick={() => setTab("meta")}><MessageCircle size={17} /> Meta WhatsApp <span className={settings.metaConnected ? "wa-status-connected" : "wa-status-pending"}>{settings.metaConnected ? "Conectado" : "Pendiente"}</span></button>
            <button type="button" role="tab" aria-selected={tab === "openrouter"} className={tab === "openrouter" ? "is-active" : ""} onClick={() => setTab("openrouter")}><Sparkles size={17} /> OpenRouter <span className={settings.openRouterConnected ? "wa-status-connected" : "wa-status-pending"}>{settings.openRouterConnected ? "Conectado" : "Pendiente"}</span></button>
          </div>
          {tab === "meta" ? <form onSubmit={event => save(event, "meta")}>
            <section className="wa-connection-card" aria-label="Configuración de Meta WhatsApp">
              <div className="wa-card-heading"><div className="wa-provider-icon wa-meta-provider"><MessageCircle size={20} /></div><div><h2>WhatsApp Business Platform</h2><p>Conexión oficial mediante Meta Cloud API.</p></div><span className="wa-connection-badge"><i /> {settings.metaConnected ? "Conectado" : "No conectado"}</span></div>
              <div className="wa-provider-callout"><Radio size={16} /><span>Necesitas una cuenta apta para <strong>WhatsApp Business Platform</strong>. No se conecta ni automatiza una cuenta personal de WhatsApp Web.</span></div>
              <div className="wa-form-grid">
                <InputField disabled={locked} label="Phone Number ID" value={settings.phoneNumberId} onChange={value => setSettings(current => ({ ...current, phoneNumberId: value }))} placeholder="ID del número en Meta Developers" />
                <InputField disabled={locked} label="WhatsApp Business Account ID" value={settings.wabaId} onChange={value => setSettings(current => ({ ...current, wabaId: value }))} placeholder="ID de la cuenta de WhatsApp Business" />
                <InputField disabled={locked} label="Access token" value={meta.accessToken} onChange={value => setMeta(current => ({ ...current, accessToken: value }))} placeholder={settings.metaConnected ? "Guardado; escribe solo para reemplazar" : "Token de acceso de Meta"} secret hint="Se cifra en el servidor. El campo se vacía después de guardar." />
                <InputField disabled={locked} label="Meta App Secret" value={meta.appSecret} onChange={value => setMeta(current => ({ ...current, appSecret: value }))} placeholder={settings.metaConnected ? "Guardado; escribe solo para reemplazar" : "Secreto de la aplicación Meta"} secret hint="Se usa para verificar la firma de cada webhook." />
                <InputField disabled={locked} label="Webhook verify token" value={meta.verifyToken} onChange={value => setMeta(current => ({ ...current, verifyToken: value }))} placeholder={settings.metaConnected ? "Guardado; escribe solo para reemplazar" : "Token definido por ti"} secret hint="Debe coincidir con el token que registres en Meta." />
              </div>
              <div className="wa-webhook-block"><div className="wa-webhook-icon"><Webhook size={17} /></div><div className="wa-webhook-copy"><strong>URL del webhook</strong><span>Registra esta dirección en Meta y suscribe el campo <code>messages</code>.</span><code>{webhookUrl}</code></div><span className="wa-webhook-tag">{settings.metaConnected ? "Pendiente de Meta" : "Aún no activa"}</span></div>
              <div className="wa-checklist"><div className="wa-checklist-heading"><span>Al completar la conexión</span><span>REQUISITOS DE META</span></div><div><span className="wa-checkmark"><Check size={12} /></span> Verificar URL HTTPS y token de comprobación.</div><div><span className="wa-checkmark"><Check size={12} /></span> Suscribir la aplicación al campo <code>messages</code>.</div><div><span className="wa-checkmark"><Check size={12} /></span> Confirmar permisos de WhatsApp Business Messaging.</div></div>
              <div className="wa-card-actions"><a className="wa-secondary-button wa-external-link" href="https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started" target="_blank" rel="noreferrer">Guía de configuración <ExternalLink size={14} /></a><button type="submit" className="wa-primary-button" disabled={saving || locked}><KeyRound size={15} /> {saving ? "Guardando…" : settings.metaConnected ? "Actualizar conexión" : "Guardar conexión Meta"}</button></div>
              <div className="wa-disabled-reason">{settings.metaConnected ? "Los campos secretos vacíos conservan el valor cifrado existente." : "Completa los cinco campos antes de guardar la conexión."}</div>
            </section>
          </form> : <form onSubmit={event => save(event, "openrouter")}>
            <section className="wa-connection-card" aria-label="Configuración del agente">
              <div className="wa-card-heading"><div className="wa-provider-icon wa-openrouter-provider"><Sparkles size={20} /></div><div><h2>Parte 1 · Conexión del agente</h2><p>Conecta un proveedor de IA. La base de conocimiento se configurará en una sección independiente.</p></div><span className="wa-connection-badge"><i /> {settings.openRouterConnected ? "Conectado" : "No conectado"}</span></div>
              <div className="wa-provider-callout wa-ai-callout"><Sparkles size={16} /><span>Solo se enviará el contexto del chat seleccionado cuando pulses <strong>Generar respuesta</strong>. El borrador se podrá editar y descartar.</span></div>
              <div className="wa-form-grid wa-openrouter-fields"><InputField disabled={locked} label="API key de OpenRouter" value={openRouter.apiKey} onChange={value => setOpenRouter(current => ({ ...current, apiKey: value }))} placeholder={settings.openRouterConnected ? "Guardada; escribe solo para reemplazar" : "sk-or-…"} secret hint="Se cifra y permanece en el backend. Nunca se devuelve en claro." /><InputField disabled={locked} label="ID del modelo (opcional)" value={openRouter.model} onChange={value => setOpenRouter(current => ({ ...current, model: value }))} placeholder="provider/model" hint="Puedes dejarlo vacío y definirlo después; será necesario para generar borradores." /></div>
              <label className="wa-form-field"><span className="wa-field-label">Instrucciones del asistente</span><textarea disabled={locked} value={openRouter.instructions} onChange={event => setOpenRouter(current => ({ ...current, instructions: event.target.value }))} placeholder="Responde en español, con claridad y brevedad…" rows={3} /></label>
              <div className="wa-model-note"><span className="wa-model-note-icon"><Wifi size={16} /></span><div><strong>Modelo a tu elección</strong><p>OpenRouter usa el ID de modelo que tienes habilitado en tu cuenta.</p></div></div>
              <div className="wa-card-actions"><a className="wa-secondary-button wa-external-link" href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">Ver claves de OpenRouter <ArrowUpRight size={14} /></a><button type="submit" className="wa-primary-button" disabled={saving || locked}><Sparkles size={15} /> {saving ? "Guardando…" : "Guardar OpenRouter"}</button></div>
              <div className="wa-disabled-reason">Al actualizar la clave, sustituye la anterior; en blanco se conserva la ya cifrada.</div>
            </section>
          </form>}
          <div className="wa-security-footnote"><LockKeyhole size={15} /><span>Las claves nunca se incluirán en el código del navegador, en Git ni en respuestas del servidor.</span></div>
        </div>
      </div>
    </WaAppShell>
  );
}

function InputField({ label, value, onChange, placeholder, secret = false, hint, disabled = false }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; secret?: boolean; hint?: string; disabled?: boolean }) {
  return <label className="wa-form-field"><span className="wa-field-label">{label}{secret && <span className="wa-field-lock"><LockKeyhole size={12} /> Secreto</span>}</span><span className="wa-disabled-input-wrap"><input disabled={disabled} value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} type={secret ? "password" : "text"} autoComplete="off" /><KeyRound size={15} /></span>{hint && <span className="wa-field-hint">{hint}</span>}</label>;
}
