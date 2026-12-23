import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, Clock3, Edit3, KeyRound, PlugZap, Plus, Power, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";

type Provider = { id: string; provider: string; label: string; baseUrl: string; model: string; fallbackModels: string[]; fallbackFreeOnly: boolean; isActive: boolean; hasApiKey: boolean };
type ModelOption = { id: string; name: string; contextLength: number | null; isFree: boolean };
type ConnectionTestResult = { ok: true; provider: string; label: string; modelUsed: string; latencyMs: number; reply: string };
type ConnectionTestError = { message: string; at: string };
type Props = { locked: boolean };
const providerOptions = [["openrouter", "OpenRouter"], ["openai", "OpenAI / GPT"], ["anthropic", "Anthropic / Claude"], ["google", "Google / Gemini"], ["groq", "Groq"], ["deepseek", "DeepSeek"], ["mistral", "Mistral"], ["together", "Together AI"], ["xai", "xAI"], ["openai-compatible", "API compatible con OpenAI"]] as const;

export default function AgentProviders({ locked }: Props) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editModel, setEditModel] = useState("");
  const [editBaseUrl, setEditBaseUrl] = useState("");
  const [editFallbackModels, setEditFallbackModels] = useState<string[]>([]);
  const [editFallbackFreeOnly, setEditFallbackFreeOnly] = useState(true);
  const [modelSearch, setModelSearch] = useState("");
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [savingFallbacks, setSavingFallbacks] = useState(false);
  const [form, setForm] = useState({ provider: "openrouter", label: "", apiKey: "", model: "", baseUrl: "" });
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testError, setTestError] = useState<ConnectionTestError | null>(null);

  const loadProviders = async () => {
    if (!supabase) return;
    try {
      const result = await apiRequest<{ providers: Provider[] }>("/api/providers");
      setProviders(result.providers);
    } catch (error) {
      toast.error("No se pudieron cargar los proveedores", { description: error instanceof Error ? error.message : "Revisa el servidor." });
    } finally { setLoading(false); }
  };
  useEffect(() => { void loadProviders(); }, []);

  const activeProvider = providers.find(provider => provider.isActive) ?? null;
  const providerName = (provider: Provider) => providerOptions.find(([value]) => value === provider.provider)?.[1] ?? provider.provider;
  const checklist = [
    { label: "Proveedor activo", ok: Boolean(activeProvider), detail: activeProvider ? activeProvider.label : "Sin proveedor activo" },
    { label: "Modelo definido", ok: Boolean(activeProvider?.model), detail: activeProvider?.model || "Falta elegir un modelo" },
    { label: "API key guardada", ok: Boolean(activeProvider?.hasApiKey), detail: activeProvider?.hasApiKey ? "Cifrada en el servidor" : "Sin clave guardada" },
  ];
  const connectionReady = checklist.every(item => item.ok);

  const testConnection = async () => {
    if (!activeProvider || testingConnection) return;
    setTestingConnection(true);
    setTestResult(null);
    setTestError(null);
    try {
      const result = await apiRequest<ConnectionTestResult>("/api/providers/test", { method: "POST", body: JSON.stringify({}) });
      setTestResult(result);
      toast.success("Conexión del agente verificada", { description: `${result.modelUsed} respondió en ${(result.latencyMs / 1000).toFixed(1)} s.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo probar la conexión.";
      setTestError({ message, at: new Date().toISOString() });
      toast.error("La conexión del agente falló", { description: message });
    } finally { setTestingConnection(false); }
  };

  const loadModels = async (provider: Provider) => {
    if (provider.provider !== "openrouter") {
      toast.info("La lista automática está disponible por ahora para OpenRouter.");
      return;
    }
    setLoadingModels(true);
    try {
      const result = await apiRequest<{ models: ModelOption[] }>(`/api/providers/${provider.id}/models`);
      setModels(result.models);
      toast.success(`${result.models.length} modelos disponibles`);
    } catch (error) {
      toast.error("No se pudo cargar la lista de modelos", { description: error instanceof Error ? error.message : "Revisa la API key." });
    } finally { setLoadingModels(false); }
  };

  const openModelEditor = (provider: Provider) => {
    setEditingId(provider.id);
    setEditModel(provider.model);
    setEditBaseUrl(provider.baseUrl);
    setEditFallbackModels(provider.fallbackModels ?? []);
    setEditFallbackFreeOnly(provider.fallbackFreeOnly ?? true);
    setModelSearch("");
    setModels([]);
    void loadModels(provider);
  };

  const filteredModels = useMemo(() => {
    const query = modelSearch.trim().toLowerCase();
    if (!query) return models;
    return models.filter(model => `${model.id} ${model.name}`.toLowerCase().includes(query));
  }, [models, modelSearch]);

  const addProvider = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try {
      const result = await apiRequest<{ provider: Provider }>("/api/providers", { method: "POST", body: JSON.stringify({ ...form, isActive: providers.length === 0 }) });
      setProviders(current => [result.provider, ...current.map(item => ({ ...item, isActive: result.provider.isActive ? false : item.isActive }))]);
      setForm({ provider: "openrouter", label: "", apiKey: "", model: "", baseUrl: "" }); setShowForm(false);
      setEditingId(result.provider.id); setEditModel(result.provider.model); setEditFallbackModels([]); setEditFallbackFreeOnly(true); setModelSearch(""); setModels([]);
      void loadModels(result.provider);
      toast.success("Proveedor guardado", { description: "La API key quedó cifrada y no volverá a mostrarse." });
    } catch (error) { toast.error("No se pudo guardar el proveedor", { description: error instanceof Error ? error.message : "Verifica la configuración." }); }
    finally { setSaving(false); }
  };

  const saveModel = async (provider: Provider) => {
    if (!editModel.trim()) { toast.error("Selecciona o escribe un ID de modelo"); return; }
    try {
      const result = await apiRequest<{ provider: Provider }>(`/api/providers/${provider.id}`, { method: "PATCH", body: JSON.stringify({ model: editModel.trim(), isActive: true, ...(provider.provider === "openai-compatible" ? { baseUrl: editBaseUrl.trim() } : {}) }) });
      setProviders(current => current.map(item => item.id === result.provider.id ? result.provider : { ...item, isActive: false })); setEditingId("");
      toast.success("Modelo guardado y agente activado");
    } catch (error) { toast.error("No se pudo guardar el modelo", { description: error instanceof Error ? error.message : "Verifica el servidor." }); }
  };

  const saveFallbacks = async (provider: Provider) => {
    setSavingFallbacks(true);
    try {
      const result = await apiRequest<{ provider: Provider }>(`/api/providers/${provider.id}`, { method: "PATCH", body: JSON.stringify({ fallbackModels: editFallbackModels, fallbackFreeOnly: editFallbackFreeOnly }) });
      setProviders(current => current.map(item => item.id === result.provider.id ? result.provider : item));
      setEditFallbackModels(result.provider.fallbackModels ?? []);
      toast.success("Respaldo automático guardado", { description: `${result.provider.fallbackModels?.length ?? 0} modelos en orden de prioridad.` });
    } catch (error) { toast.error("No se pudieron guardar los respaldos", { description: error instanceof Error ? error.message : "Verifica la configuración." }); }
    finally { setSavingFallbacks(false); }
  };

  const toggleFallback = (modelId: string, checked: boolean) => {
    setEditFallbackModels(current => {
      if (!checked) return current.filter(id => id !== modelId);
      if (current.length >= 3) { toast.info("Puedes elegir hasta tres modelos de respaldo."); return current; }
      return [...current, modelId];
    });
  };

  const activate = async (provider: Provider) => {
    try {
      const result = await apiRequest<{ provider: Provider }>(`/api/providers/${provider.id}`, { method: "PATCH", body: JSON.stringify({ isActive: true }) });
      setProviders(current => current.map(item => ({ ...item, isActive: item.id === result.provider.id })));
      toast.success("Agente activo", { description: `${provider.label} será utilizado para los borradores.` });
    } catch (error) { toast.error("No se pudo activar el proveedor", { description: error instanceof Error ? error.message : "Verifica el servidor." }); }
  };

  const remove = async (provider: Provider) => {
    if (!window.confirm(`¿Eliminar ${provider.label}?`)) return;
    try { await apiRequest(`/api/providers/${provider.id}`, { method: "DELETE" }); setProviders(current => current.filter(item => item.id !== provider.id)); toast.success("Proveedor eliminado"); }
    catch (error) { toast.error("No se pudo eliminar el proveedor", { description: error instanceof Error ? error.message : "Verifica el servidor." }); }
  };

  return <>
    <section className="wa-connection-card" aria-label="Conexiones de agentes de IA">
      <div className="wa-card-heading"><div className="wa-provider-icon wa-openrouter-provider"><Sparkles size={20} /></div><div><h2>Parte 1 · Conexión del agente</h2><p>Administra tus proveedores y activa uno para preparar respuestas.</p></div></div>
      <div className="wa-provider-callout wa-ai-callout"><KeyRound size={16} /><span>Las API keys se cifran en el servidor. Después de guardar, la clave queda activa en segundo plano y nunca vuelve a mostrarse.</span></div>
      <div className="wa-agent-status" aria-label="Estado del agente">
        <div className="wa-agent-status-head">
          <div>
            <strong>Estado del agente</strong>
            <span>{loading ? "Revisando tu conexión…" : connectionReady ? "Listo para generar borradores" : "Falta completar la conexión"}</span>
          </div>
          <span className={`wa-agent-status-badge ${connectionReady ? "is-ready" : "is-pending"}`}><i />{connectionReady ? "Conectado" : "Incompleto"}</span>
        </div>
        <ul className="wa-agent-checklist">
          {checklist.map(item => <li key={item.label} className={item.ok ? "is-ok" : "is-missing"}><span className="wa-agent-check-icon">{item.ok ? <Check size={13} /> : <CircleAlert size={13} />}</span><span><strong>{item.label}</strong><small>{item.detail}</small></span></li>)}
        </ul>
        {activeProvider?.provider === "openrouter" && (activeProvider.fallbackModels?.length ?? 0) > 0 && <p className="wa-agent-status-note">Respaldo automático: {activeProvider.fallbackModels.length} modelo{activeProvider.fallbackModels.length === 1 ? "" : "s"} se probará si el principal llega a su límite.</p>}
        <div className="wa-agent-status-actions">
          <button type="button" className="wa-primary-button" onClick={() => void testConnection()} disabled={locked || !activeProvider || testingConnection}>{testingConnection ? <><RefreshCw size={14} className="wa-spin" /> Probando…</> : <><PlugZap size={14} /> Probar conexión</>}</button>
          <Link href="/probaragente" className="wa-secondary-button"><Sparkles size={14} /> Probar agente</Link>
        </div>
        {testResult && <div className="wa-agent-test-result is-ok" role="status"><Check size={15} /><span><strong>Conexión verificada</strong><small>{testResult.label} · {testResult.modelUsed} · {(testResult.latencyMs / 1000).toFixed(1)} s · respondió “{testResult.reply}”</small></span></div>}
        {testError && <div className="wa-agent-test-result is-error" role="alert"><CircleAlert size={15} /><span><strong>No se pudo conectar</strong><small>{testError.message}</small><small className="wa-agent-test-time"><Clock3 size={12} /> {new Date(testError.at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</small></span></div>}
        {!loading && !connectionReady && <p className="wa-field-hint">Completa el checklist para que la bandeja pueda pedir borradores a este proveedor.</p>}
      </div>
      {loading ? <p className="wa-field-hint">Cargando proveedores…</p> : providers.length === 0 ? <p className="wa-field-hint">Todavía no tienes proveedores configurados.</p> : <div className="wa-provider-list">{providers.map(provider => <div className={`wa-provider-row ${provider.isActive ? "is-active" : ""}`} key={provider.id}><div><strong>{provider.label}</strong><small>{providerOptions.find(([value]) => value === provider.provider)?.[1] ?? provider.provider} · {provider.model || "Modelo pendiente"}</small>{provider.provider === "openai-compatible" && <small>{provider.baseUrl}</small>}<span>API key guardada · cifrada</span>{provider.provider === "openrouter" && (provider.fallbackModels?.length ?? 0) > 0 && <small>{provider.fallbackModels.length} modelos de respaldo configurados</small>}{editingId === provider.id && <div className="wa-provider-edit">
        {provider.provider === "openai-compatible" && <label className="wa-form-field"><span className="wa-field-label">URL HTTPS de Chat Completions</span><input type="url" value={editBaseUrl} onChange={event => setEditBaseUrl(event.target.value)} placeholder="https://api.example.com/v1/chat/completions" /></label>}
        <div className="wa-provider-model-tools"><input value={modelSearch} onChange={event => setModelSearch(event.target.value)} placeholder="Buscar modelo por nombre o ID" aria-label="Buscar modelo" /><button type="button" className="wa-secondary-button" onClick={() => void loadModels(provider)} disabled={loadingModels}><RefreshCw size={13} /> {loadingModels ? "Cargando…" : "Actualizar lista"}</button></div>
        <select value={editModel} onChange={event => setEditModel(event.target.value)} aria-label="Seleccionar ID del modelo"><option value="">Selecciona un modelo disponible</option>{filteredModels.map(model => <option value={model.id} key={model.id}>{model.isFree ? "[GRATIS] " : ""}{model.name} · {model.id}</option>)}</select>
        <input value={editModel} onChange={event => setEditModel(event.target.value)} placeholder="También puedes escribir el ID exacto" aria-label="ID del modelo" />
        <button type="button" className="wa-primary-button" onClick={() => void saveModel(provider)} disabled={locked}>Guardar modelo principal</button>
        {provider.provider === "openrouter" && <div className="wa-fallback-settings">
          <strong>Respaldo automático</strong>
          <p>Si el modelo principal devuelve un límite temporal de uso, probará estos modelos en orden. No se cambiará ante errores de clave ni de créditos generales.</p>
          <label className="wa-fallback-free-toggle"><input type="checkbox" checked={editFallbackFreeOnly} onChange={event => { const checked = event.target.checked; setEditFallbackFreeOnly(checked); if (checked) setEditFallbackModels(current => current.filter(id => models.find(model => model.id === id)?.isFree)); }} />Usar solo modelos gratuitos <small>(recomendado)</small></label>
          {!editFallbackFreeOnly && <p className="wa-field-hint">Los modelos de pago pueden generar cargos según tu cuenta de OpenRouter.</p>}
          <div className="wa-fallback-model-list" style={{ maxHeight: 260, overflowY: "auto" }}>
            {filteredModels.filter(model => model.id !== editModel && (!editFallbackFreeOnly || model.isFree)).map(model => {
              const checked = editFallbackModels.includes(model.id);
              return <label key={model.id} className="wa-fallback-option"><input type="checkbox" checked={checked} disabled={!checked && editFallbackModels.length >= 3} onChange={event => toggleFallback(model.id, event.target.checked)} /><span>{model.isFree ? "[GRATIS] " : ""}{model.name}</span><small>{model.id}</small></label>;
            })}
            {!loadingModels && filteredModels.length === 0 && <small>Carga o busca modelos para elegir respaldos.</small>}
          </div>
          <small>Seleccionados: {editFallbackModels.length}/3. El orden de selección es el orden de intento.</small>
          <button type="button" className="wa-secondary-button" onClick={() => void saveFallbacks(provider)} disabled={locked || savingFallbacks || loadingModels}>{savingFallbacks ? "Guardando…" : "Guardar configuración de respaldo"}</button>
        </div>}
        {models.length > 0 && <small>{filteredModels.length} modelos mostrados de {models.length}. Si no aparece uno, usa su ID exacto en el campo inferior.</small>}
      </div>}</div><div className="wa-card-actions"><span className={provider.isActive ? "wa-status-connected" : "wa-status-pending"}>{provider.isActive ? "Activo" : "Inactivo"}</span>{!provider.isActive && <button type="button" className="wa-secondary-button" onClick={() => void activate(provider)} disabled={locked}><Power size={14} /> Activar</button>}<button type="button" className="wa-secondary-button" onClick={() => openModelEditor(provider)} disabled={locked}><Edit3 size={14} /> {provider.model ? "Editar modelo" : "Seleccionar modelo"}</button><button type="button" className="wa-icon-button" onClick={() => void remove(provider)} disabled={locked} title="Eliminar proveedor" aria-label={`Eliminar ${provider.label}`}><Trash2 size={15} /></button></div></div>)}</div>}
      <div className="wa-card-actions"><button type="button" className="wa-primary-button" onClick={() => setShowForm(current => !current)} disabled={locked}><Plus size={15} /> {showForm ? "Cancelar" : "Agregar proveedor"}</button><Link href="/probaragente" className="wa-secondary-button"><Sparkles size={14} /> Probar agente</Link></div>
      {showForm && <form onSubmit={addProvider} className="wa-provider-add-form"><div className="wa-form-grid wa-openrouter-fields"><label className="wa-form-field"><span className="wa-field-label">Proveedor</span><select value={form.provider} onChange={event => setForm(current => ({ ...current, provider: event.target.value }))}>{providerOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>{form.provider === "openai-compatible" && <label className="wa-form-field"><span className="wa-field-label">URL HTTPS de Chat Completions</span><input type="url" required value={form.baseUrl} onChange={event => setForm(current => ({ ...current, baseUrl: event.target.value }))} placeholder="https://api.example.com/v1/chat/completions" /></label>}<label className="wa-form-field"><span className="wa-field-label">Nombre de la conexión</span><input required value={form.label} onChange={event => setForm(current => ({ ...current, label: event.target.value }))} placeholder="Ej. OpenRouter ventas" /></label><label className="wa-form-field"><span className="wa-field-label">API key</span><input required type="password" autoComplete="new-password" value={form.apiKey} onChange={event => setForm(current => ({ ...current, apiKey: event.target.value }))} placeholder="Pega la clave del proveedor" /></label><label className="wa-form-field"><span className="wa-field-label">ID del modelo <small>(opcional)</small></span><input value={form.model} onChange={event => setForm(current => ({ ...current, model: event.target.value }))} placeholder="provider/model" /></label></div><button type="submit" className="wa-primary-button" disabled={saving}>{saving ? "Guardando…" : "Guardar proveedor"}</button></form>}
      <div className="wa-disabled-reason">Puedes guardar varias conexiones. Solo una queda activa como agente principal.</div>
    </section>
  </>;
}
