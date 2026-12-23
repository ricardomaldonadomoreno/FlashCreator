import { FormEvent, useEffect, useState } from "react";
import { CircleAlert, MessageCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";
import { useSettings } from "./settings-context";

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

const emptyMetaConfig: MetaSignupConfig = { ready: false, appId: "", configId: "" };

export default function WhatsappSettings() {
  const { settings, locked, refreshSettings } = useSettings();
  const [metaConfig, setMetaConfig] = useState(emptyMetaConfig);
  const [connecting, setConnecting] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [pin, setPin] = useState("");
  const [fbSdkReady, setFbSdkReady] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<MetaSignupConfig>("/api/meta/config").then(setMetaConfig).catch(() => undefined);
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
    <section className="wa-connection-card" aria-label="Conexión de WhatsApp">
      <div className="wa-card-heading"><div className="wa-provider-icon wa-meta-provider"><MessageCircle size={20} /></div><div><h2>Conecta tu WhatsApp</h2><p>Autoriza tu cuenta directamente en la ventana segura de Meta.</p></div><span className="wa-connection-badge"><i /> {settings.metaConnected ? "Conectado" : settings.metaRegistrationPending ? "Casi listo" : "No conectado"}</span></div>
      <div className="wa-provider-callout"><ShieldCheck size={16} /><span>Inicia sesión en Meta, elige tu cuenta y autoriza WA Assist. No copies IDs ni tokens. Meta puede pedirte que verifiques el número.</span></div>
      {!metaConfig.ready && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Falta activar la conexión integrada</strong><p>La app de Meta debe tener configurado Embedded Signup y el servidor debe tener META_APP_ID, META_EMBEDDED_SIGNUP_CONFIG_ID, META_APP_SECRET y META_WEBHOOK_VERIFY_TOKEN.</p></div></div>}
      {settings.metaRegistrationPending && <form onSubmit={event => void registerPhone(event)} className="wa-pin-form"><label className="wa-form-field"><span className="wa-field-label">PIN de activación de WhatsApp</span><input value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6 dígitos" aria-label="PIN de activación de WhatsApp" /><span className="wa-field-hint">Meta requiere un PIN para registrar un número nuevo. Elígelo y consérvalo; WA Assist lo envía a Meta, pero no lo guarda.</span></label><button type="submit" className="wa-primary-button" disabled={savingPin || pin.length !== 6}>{savingPin ? "Activando…" : "Activar número"}</button></form>}
      {!settings.metaRegistrationPending && <div className="wa-card-actions"><button type="button" className="wa-primary-button" onClick={connectMeta} disabled={locked || connecting || !metaConfig.ready || !fbSdkReady}>{connecting ? "Conectando…" : fbSdkReady ? settings.metaConnected ? "Volver a conectar con Meta" : "Conectar con Meta" : "Preparando Meta…"}</button></div>}
      <div className="wa-disabled-reason">Los mensajes nuevos llegarán a la bandeja cuando Meta termine de activar el webhook.</div>
    </section>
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
