import { useEffect, useState } from "react";
import WaAppShell from "@/components/WaAppShell";
import PublicChatSettings from "@/components/PublicChatSettings";
import WebChatEmbed from "@/components/WebChatEmbed";
import { apiRequest, supabase } from "@/lib/supabase";
import { getPublicChatUrl } from "@/lib/publicChat";
import { useSettings, SettingsContext, emptySettings, type SettingsResponse } from "./settings/settings-context";

export type PublicConfig = { publicSlug: string | null; publicChatEnabled: boolean; publicDisplayName: string };

function WebChatPageInner() {
  const { locked } = useSettings();
  const [publicConfig, setPublicConfig] = useState<PublicConfig | null>(null);

  const loadPublicPath = () => {
    if (!supabase) return;
    void apiRequest<PublicConfig>("/api/agent-config/public")
      .then(config => setPublicConfig(config))
      .catch(() => setPublicConfig(null));
  };

  useEffect(() => { loadPublicPath(); }, []);

  const publicPath = publicConfig?.publicChatEnabled && publicConfig.publicSlug ? `/chat/${publicConfig.publicSlug}` : null;
  const publicUrl = publicPath ? getPublicChatUrl(publicPath) : "";
  const displayName = publicConfig?.publicDisplayName?.trim() || "Nuestro agente";

  return (
    <div className="wa-settings-page">
      <div className="wa-settings-content">
        <div className="wa-settings-heading">
          <div className="wa-settings-kicker">CHAT WEB</div>
          <h1>Tu agente en una página web</h1>
          <p>Configura aquí el enlace público de tu chat. Tus visitantes escriben sin cuenta y el agente responde con tu conocimiento.</p>
        </div>
        <PublicChatSettings
          locked={locked}
          config={publicConfig}
          loading={Boolean(supabase) && publicConfig === null}
          onSaved={setPublicConfig}
        />
        {publicPath && <WebChatEmbed publicUrl={publicUrl} displayName={displayName} />}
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
