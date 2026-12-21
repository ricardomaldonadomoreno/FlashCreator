import { FormEvent, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ChevronRight, CircleAlert, LockKeyhole, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import WaAppShell from "@/components/WaAppShell";
import AgentProviders from "@/components/AgentProviders";
import AgentKnowledge from "@/components/AgentKnowledge";
import { apiRequest, supabase } from "@/lib/supabase";

type SetupTab = "meta" | "openrouter" | "knowledge";
type SettingsResponse = { configured: boolean; secureStorageReady: boolean; metaConnected: boolean; metaRegistrationPending: boolean; openRouterConnected: boolean; openRouterModel: string; assistantInstructions: string };
type MetaSignupConfig = { ready: boolean; appId: string; configId: string };
type MetaSignupSession = { phone_number_id: string; messaging_account_ids?: string[]; waba_id?: string; is_on_biz_app?: boolean };
type MetaLoginResponse = { authResponse?: { code?: string }; error?: { message?: string } };

declare global {
  interface Window {
    FB?: {
      init: (options: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void;
      login: (callback: (response: MetaLoginResponse) => void, options: Record<string, unknown>) => void;
    };
    fbAsyncInit?: () => void;
  }
}

const emptySettings: SettingsResponse = { configured: false, secureStorageReady: false, metaConnected: false, metaRegistrationPending: false, openRouterConnected: false, openRouterModel: "", assistantInstructions: "" };
const emptyMetaConfig: MetaSignupConfig = { ready: false, appId: "", configId: "" };

export default function Settings() {
  const [tab, setTab] = useState<SetupTab>("meta");
  const [visitedTabs, setVisitedTabs] = useState<SetupTab[]>(["meta"]);
  const [settings, setSettings] = useState(emptySettings);
  const [metaConfig, setMetaConfig] = useState(emptyMetaConfig);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [connecting, setConnecting] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [pin, setPin] = useState("");
  const [fbSdkReady, setFbSdkReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const locked = !supabase || loading || Boolean(loadError) || !settings.secureStorageReady;

  const selectTab = (next: SetupTab) => {
    setTab(next);
    setVisitedTabs(current => current.includes(next) ? current : [...current, next]);
  };

  const refreshSettings = async () => setSettings(await apiRequest<SettingsResponse>("/api/settings"));

  useEffect(() => {
    if (!supabase) return;
    void Promise.all([
      apiRequest<SettingsResponse>("/api/settings"),
      apiRequest<MetaSignupConfig>("/api/meta/config"),
    ]).then(([result, config]) => {
      setSettings(result);
      setMetaConfig(config);
    }).catch(error => setLoadError(error instanceof Error ? error.message : "No se pudo cargar la configuración."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!metaConfig.ready) return;
    void loadMetaSdk(metaConfig.appId).then(() => setFbSdkReady(true)).catch(() => toast.error("No se pudo cargar la ventana de Meta."));
  }, [metaConfig.ready, metaConfig.appId]);

  const connectMeta = () => {
    if (!window.FB || !metaConfig.ready || locked) return;
    setConnecting(true);
    const flow: { code?: string; session?: MetaSignupSession; submitted: boolean } = { submitted: false };
    const cleanup = () => window.removeEventListener("message", onMessage);
    const finish = async () => {
      if (!flow.code || !flow.session || flow.submitted) return;
      flow.submitted = true;
      cleanup();
      try {
        const result = await apiRequest<{ connected: boolean; registrationRequired: boolean }>("/api/meta/embedded-signup", {
          method: "POST",
          body: JSON.stringify({ code: flow.code, session: flow.session }),
        });
        await refreshSettings();
        toast[result.registrationRequired ? "info" : "success"](result.registrationRequired ? "Falta activar el número" : "WhatsApp conectado", result.registrationRequired ? { description: "Meta requiere un PIN de 6 dígitos para registrar este número. Introdúcelo abajo para terminar." } : undefined);
      } catch (error) {
        toast.error("No se pudo conectar WhatsApp", { description: error instanceof Error ? error.message : "Vuelve a intentarlo." });
      } finally {
        setConnecting(false);
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (!isMetaFacebookOrigin(event.origin)) return;
      let message: any;
      try { message = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
      if (message?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (message.event === "CANCEL" || message.event === "ERROR") {
        cleanup();
        setConnecting(false);
        toast.error(message.event === "CANCEL" ? "Conexión cancelada" : "Meta no pudo completar la conexión", { description: "Puedes volver a intentarlo cuando quieras." });
        return;
      }
      if (!String(message.event ?? "").startsWith("FINISH")) return;
      const session = message.data as MetaSignupSession | undefined;
      const wabaId = session?.messaging_account_ids?.[0] ?? session?.waba_id;
      if (!session || !/^\d{1,32}$/.test(session.phone_number_id ?? "") || !/^\d{1,32}$/.test(wabaId ?? "")) {
        cleanup();
        setConnecting(false);
        toast.error("Meta no devolvió los datos de la cuenta. Vuelve a conectar WhatsApp.");
        return;
      }
      flow.session = { ...session, waba_id: wabaId };
      void finish();
    };
    window.addEventListener("message", onMessage);
    window.FB.login(response => {
      const code = response.authResponse?.code;
      if (!code) {
        cleanup();
        setConnecting(false);
        toast.error("No se completó la autorización", { description: response.error?.message ?? "Cierra la ventana de Meta y vuelve a intentarlo." });
        return;
      }
      flow.code = code;
      void finish();
    }, {
      config_id: metaConfig.configId,
      response_type: "code",
      override_default_response_type: true,
      extras: { version: "v5" },
    });
  };

  const registerPhone = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin)) return;
    setSavingPin(true);
    try {
      await apiRequest<{ connected: boolean }>("/api/meta/register-phone", { method: "POST", body: JSON.stringify({ pin }) });
      setPin("");
      await refreshSettings();
      toast.success("Número de WhatsApp activado");
    } catch (error) {
      toast.error("No se pudo activar el número", { description: error instanceof Error ? error.message : "Comprueba el PIN e inténtalo de nuevo." });
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <WaAppShell>
      <div className="wa-settings-page">
        <header className="wa-settings-topbar">
          <Link href="/bandeja" className="wa-back-link"><ArrowLeft size={16} /> Volver a la bandeja</Link>
          <span className="wa-settings-top-note"><ShieldCheck size={15} /> Credenciales protegidas en el servidor</span>
        </header>
        <div className="wa-settings-content">
          <div className="wa-settings-heading">
            <div className="wa-settings-kicker">CONFIGURACIÓN DEL ESPACIO</div>
            <h1>Conecta tus herramientas</h1>
            <p>Autoriza WhatsApp con Meta y configura el asistente. Tú mantienes el control de cada envío.</p>
          </div>
          <div className="wa-setup-progress">
            <div className={`wa-setup-step ${supabase ? "is-active" : "is-current"}`}><span>01</span><div><strong>Cuenta</strong><small>{supabase ? "Sesión activa" : "Supabase pendiente"}</small></div></div>
            <ChevronRight size={16} className="wa-step-chevron" />
            <div className={`wa-setup-step ${tab === "meta" ? "is-current" : ""}`}><span>02</span><div><strong>WhatsApp</strong><small>Meta Cloud API</small></div></div>
            <ChevronRight size={16} className="wa-step-chevron" />
            <div className={`wa-setup-step ${tab === "openrouter" ? "is-current" : ""}`}><span>03</span><div><strong>Asistente</strong><small>OpenRouter</small></div></div>
          </div>
          {!supabase && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Vista de demostración</strong><p>Configura las variables de Supabase en Vercel para habilitar inicio de sesión y almacenamiento seguro.</p></div></div>}
          {loadError && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>No se pudo consultar Supabase</strong><p>{loadError}</p></div></div>}
          {supabase && !loading && !loadError && !settings.secureStorageReady && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Falta preparar el cifrado del servidor</strong><p>Define WAASSIST_ENCRYPTION_KEY en Vercel antes de conectar servicios.</p></div></div>}
          {loading && <p className="wa-field-hint">Cargando la configuración segura…</p>}

          <div className="wa-settings-tabs" role="group" aria-label="Secciones de ajustes">
            <button type="button" aria-pressed={tab === "meta"} className={tab === "meta" ? "is-active" : ""} onClick={() => selectTab("meta")}><MessageCircle size={17} /> WhatsApp <span className={settings.metaConnected ? "wa-status-connected" : "wa-status-pending"}>{settings.metaConnected ? "Conectado" : settings.metaRegistrationPending ? "Activación pendiente" : "Pendiente"}</span></button>
            <button type="button" aria-pressed={tab === "openrouter"} className={tab === "openrouter" ? "is-active" : ""} onClick={() => selectTab("openrouter")}><Sparkles size={17} /> Agente</button>
            <button type="button" aria-pressed={tab === "knowledge"} className={tab === "knowledge" ? "is-active" : ""} onClick={() => selectTab("knowledge")}><span aria-hidden="true">▤</span> Conocimiento</button>
          </div>
          {visitedTabs.includes("meta") && <section hidden={tab !== "meta"} className="wa-connection-card" aria-label="Conexión de WhatsApp">
            <div className="wa-card-heading"><div className="wa-provider-icon wa-meta-provider"><MessageCircle size={20} /></div><div><h2>Conecta tu WhatsApp</h2><p>Autoriza tu cuenta directamente en la ventana segura de Meta.</p></div><span className="wa-connection-badge"><i /> {settings.metaConnected ? "Conectado" : settings.metaRegistrationPending ? "Casi listo" : "No conectado"}</span></div>
            <div className="wa-provider-callout"><ShieldCheck size={16} /><span>Inicia sesión en Meta, elige tu cuenta y autoriza WA Assist. No copies IDs ni tokens. Meta puede pedirte que verifiques el número.</span></div>
            {!metaConfig.ready && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Falta activar la conexión integrada</strong><p>La app de Meta debe tener configurado Embedded Signup y el servidor debe tener META_APP_ID, META_EMBEDDED_SIGNUP_CONFIG_ID, META_APP_SECRET y META_WEBHOOK_VERIFY_TOKEN.</p></div></div>}
            {settings.metaRegistrationPending && <form onSubmit={event => void registerPhone(event)} className="wa-pin-form"><label className="wa-form-field"><span className="wa-field-label">PIN de activación de WhatsApp</span><input value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6 dígitos" aria-label="PIN de activación de WhatsApp" /><span className="wa-field-hint">Meta requiere un PIN para registrar un número nuevo. Elígelo y consérvalo; WA Assist lo envía a Meta, pero no lo guarda.</span></label><button type="submit" className="wa-primary-button" disabled={savingPin || pin.length !== 6}>{savingPin ? "Activando…" : "Activar número"}</button></form>}
            {!settings.metaRegistrationPending && <div className="wa-card-actions"><button type="button" className="wa-primary-button" onClick={connectMeta} disabled={locked || connecting || !metaConfig.ready || !fbSdkReady}>{connecting ? "Conectando…" : fbSdkReady ? settings.metaConnected ? "Volver a conectar con Meta" : "Conectar con Meta" : "Preparando Meta…"}</button></div>}
            <div className="wa-disabled-reason">Los mensajes nuevos llegarán a la bandeja cuando Meta termine de activar el webhook.</div>
          </section>}
          {visitedTabs.includes("openrouter") && <div hidden={tab !== "openrouter"}><AgentProviders locked={locked} /></div>}
          {visitedTabs.includes("knowledge") && <div hidden={tab !== "knowledge"}><AgentKnowledge /></div>}
          <div className="wa-security-footnote"><LockKeyhole size={15} /><span>Las claves de Meta nunca se envían al navegador ni se piden en este formulario.</span></div>
        </div>
      </div>
    </WaAppShell>
  );
}

function loadMetaSdk(appId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const init = () => {
      if (!window.FB) return reject(new Error("Meta SDK unavailable"));
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: true, version: "v27.0" });
      resolve();
    };
    if (window.FB) return init();
    window.fbAsyncInit = init;
    let script = document.getElementById("facebook-jssdk") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "facebook-jssdk";
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      script.onerror = () => reject(new Error("Meta SDK failed to load"));
      document.head.appendChild(script);
    }
  });
}

function isMetaFacebookOrigin(origin: string): boolean {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === "facebook.com" || hostname.endsWith(".facebook.com");
  } catch {
    return false;
  }
}
