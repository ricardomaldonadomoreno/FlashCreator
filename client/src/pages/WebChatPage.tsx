import { useEffect, useState } from "react";
import { Globe } from "lucide-react";
import WaAppShell from "@/components/WaAppShell";
import PublicChatSettings from "@/components/PublicChatSettings";
import { apiRequest, supabase } from "@/lib/supabase";
import { useSettings, SettingsContext, emptySettings, type SettingsResponse } from "./settings/settings-context";

type PublicConfig = { publicSlug: string | null; publicChatEnabled: boolean; publicDisplayName: string };

function WebChatPageInner() {
  const { locked } = useSettings();
  const [publicPath, setPublicPath] = useState<string | null>(null);

  const loadPublicPath = () => {
    if (!supabase) return;
    void apiRequest<PublicConfig>("/api/agent-config/public")
      .then(config => setPublicPath(config.publicChatEnabled && config.publicSlug ? `/chat/${config.publicSlug}` : null))
      .catch(() => setPublicPath(null));
  };

  useEffect(() => { loadPublicPath(); }, []);

  return (
    <div className="wa-settings-page">
      <div className="wa-settings-content">
        <div className="wa-settings-heading">
          <div className="wa-settings-kicker">CHAT WEB</div>
          <h1>Tu agente en una página web</h1>
          <p>Configura aquí el enlace público de tu chat. Tus visitantes escriben sin cuenta y el agente responde con tu conocimiento.</p>
        </div>
        <PublicChatSettings locked={locked} onSaved={loadPublicPath} />
        {publicPath && (
          <section className="wa-connection-card" aria-label="Vista previa de tu chat web">
            <div className="wa-card-heading">
              <div className="wa-provider-icon wa-openrouter-provider"><Globe size={20} /></div>
              <div><h2>Así lo ven tus visitantes</h2><p>Abre tu enlace público en una ventana nueva para comprobarlo como visitante.</p></div>
            </div>
            <div className="wa-card-actions">
              <a className="wa-primary-button" href={publicPath} target="_blank" rel="noreferrer">Abrir mi chat público</a>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default function WebChatPage() {
  const [settings, setSettings] = useState<SettingsResponse>(emptySettings);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    void apiRequest<SettingsResponse>("/api/settings")
      .then(setSettings)
      .catch(error => setLoadError(error instanceof Error ? error.message : "No se pudo cargar la configuración."))
      .finally(() => setLoading(false));
  }, []);

  const locked = !supabase || loading || Boolean(loadError) || !settings.secureStorageReady;
  const refreshSettings = async () => setSettings(await apiRequest<SettingsResponse>("/api/settings"));

  return (
    <WaAppShell>
      <SettingsContext.Provider value={{ settings, loading, loadError, locked, refreshSettings }}>
        <WebChatPageInner />
      </SettingsContext.Provider>
    </WaAppShell>
  );
}
