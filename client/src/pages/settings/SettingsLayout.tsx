import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, BookOpen, ChevronRight, CircleAlert, LockKeyhole, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import WaAppShell from "@/components/WaAppShell";
import { apiRequest, supabase } from "@/lib/supabase";
import { SettingsContext, emptySettings, type SettingsResponse } from "./settings-context";

type Props = { children: ReactNode };

export default function SettingsLayout({ children }: Props) {
  const [location] = useLocation();
  const section = location.startsWith("/ajustes/agente") ? "agente" : location.startsWith("/ajustes/conocimiento") ? "conocimiento" : "whatsapp";
  const [settings, setSettings] = useState(emptySettings);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [loadError, setLoadError] = useState("");
  const locked = !supabase || loading || Boolean(loadError) || !settings.secureStorageReady;

  const refreshSettings = async () => setSettings(await apiRequest<SettingsResponse>("/api/settings"));

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<SettingsResponse>("/api/settings")
      .then(setSettings)
      .catch(error => setLoadError(error instanceof Error ? error.message : "No se pudo cargar la configuración."))
      .finally(() => setLoading(false));
  }, []);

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
            <Link href="/ajustes/whatsapp" className={`wa-setup-step ${section === "whatsapp" ? "is-current" : ""}`}><span>02</span><div><strong>WhatsApp</strong><small>Meta Cloud API</small></div></Link>
            <ChevronRight size={16} className="wa-step-chevron" />
            <Link href="/ajustes/agente" className={`wa-setup-step ${section === "agente" ? "is-current" : ""}`}><span>03</span><div><strong>Asistente</strong><small>OpenRouter</small></div></Link>
          </div>
          {!supabase && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Vista de demostración</strong><p>Configura las variables de Supabase en Vercel para habilitar inicio de sesión y almacenamiento seguro.</p></div></div>}
          {loadError && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>No se pudo consultar Supabase</strong><p>{loadError}</p></div></div>}
          {supabase && !loading && !loadError && !settings.secureStorageReady && <div className="wa-setup-warning"><span className="wa-warning-icon"><CircleAlert size={17} /></span><div><strong>Falta preparar el cifrado del servidor</strong><p>Define WAASSIST_ENCRYPTION_KEY en Vercel antes de conectar servicios.</p></div></div>}
          {loading && <p className="wa-field-hint">Cargando la configuración segura…</p>}

          <nav className="wa-settings-tabs" aria-label="Secciones de ajustes">
            <Link href="/ajustes/whatsapp" aria-current={section === "whatsapp" ? "page" : undefined} className={section === "whatsapp" ? "is-active" : ""}><MessageCircle size={17} /> WhatsApp <span className={settings.metaConnected ? "wa-status-connected" : "wa-status-pending"}>{settings.metaConnected ? "Conectado" : settings.metaRegistrationPending ? "Activación pendiente" : "Pendiente"}</span></Link>
            <Link href="/ajustes/agente" aria-current={section === "agente" ? "page" : undefined} className={section === "agente" ? "is-active" : ""}><Sparkles size={17} /> Agente</Link>
            <Link href="/ajustes/conocimiento" aria-current={section === "conocimiento" ? "page" : undefined} className={section === "conocimiento" ? "is-active" : ""}><BookOpen size={17} /> Conocimiento</Link>
          </nav>
          <SettingsContext.Provider value={{ settings, loading, loadError, locked, refreshSettings }}>{children}</SettingsContext.Provider>
          <div className="wa-security-footnote"><LockKeyhole size={15} /><span>Las claves de Meta nunca se envían al navegador ni se piden en este formulario.</span></div>
        </div>
      </div>
    </WaAppShell>
  );
}
