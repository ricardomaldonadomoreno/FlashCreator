import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, Clock3, Edit3, KeyRound, PlugZap, Plus, Power, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";

type Provider = { id: string; provider: string; label: string; baseUrl: string; model: string; automaticFreeChain?: boolean; fallbackModels: string[]; fallbackFreeOnly: boolean; isActive: boolean; hasApiKey: boolean };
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
  const [editFallbackFreeOnly, setEditFallbackFreeOnly] = useState(true);
  const [modelSearch, setModelSearch] = useState("");
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ provider: "openrouter", label: "", apiKey: "", model: "", baseUrl: "" });
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testingModel, setTestingModel] = useState("");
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
  const isAutomatic = (provider: Provider | null | undefined) => Boolean(provider && provider.provider === "openrouter" && (provider.automaticFreeChain ?? provider.fallbackFreeOnly !== false));
  const activeAutomatic = isAutomatic(activeProvider);
  const checklist = [
    { label: "Proveedor activo", ok: Boolean(activeProvider), detail: activeProvider ? activeProvider.label : "Sin proveedor activo" },
    ...(activeAutomatic
      ? [{ label: "Cadena automática activa", ok: true, detail: "Automático: OpenRouter elegirá el modelo gratuito disponible" }]
      : [{ label: "Modelo definido", ok: Boolean(activeProvider?.model), detail: activeProvider?.model || "Falta elegir un modelo" }]),
    { label: "API key guardada", ok: Boolean(activeProvider?.hasApiKey), detail: activeProvider?.hasApiKey ? "Cifrada en el servidor" : "Sin clave guardada" },
  ];
  const connectionReady = checklist.every(item => item.ok);

  const testConnection = async () => {
    if (!activeProvider || testingConnection) return;
    setTestingConnection(true);
    setTestResult(null);
    setTestError(null);
    setTestingModel("");
    const automatic = isAutomatic(activeProvider);
    try {
      if (!automatic) {
        const result = await apiRequest<ConnectionTestResult>("/api/providers/test", { method: "POST", body: JSON.stringify({}) });
        setTestResult(result);
        toast.success("Conexión del agente verificada", { description: `${result.modelUsed} respondió en ${(result.latencyMs / 1000).toFixed(1)} s.` });
        return;
      }
      // Automático, uno por uno: la lista fresca se carga una sola vez y
      // cada candidato se manda SOLO al backend, que lo registra en
      // Supabase (agent_providers.model) antes de probarlo. Si falla, el
      // backend ya dejó registrado ese modelo y aquí se manda el
      // siguiente: nunca 15 llamadas a la vez ni en ráfaga.
      const { models } = await apiRequest<{ models: ModelOption[] }>(`/api/providers/${activeProvider.id}/models`);
      const freeModels = models.filter(model => model.isFree).map(model => model.id);
      if (freeModels.length === 0) throw new Error("La lista fresca de OpenRouter no trajo modelos gratuitos.");
      let lastMessage = "Ningún modelo gratuito respondió.";
      for (let index = 0; index < freeModels.length; index++) {
        const candidate = freeModels[index];
        setTestingModel(`${index + 1}/${freeModels.length} · ${candidate}`);
        const startedAt = Date.now();
        try {
          const result = await apiRequest<ConnectionTestResult>("/api/providers/test", { method: "POST", body: JSON.stringify({ model: candidate }) });
          setTestResult(result);
          setProviders(current => current.map(item => item.id === activeProvider.id ? { ...item, model: result.modelUsed } : item));
          toast.success("Conexión del agente verificada", { description: `${result.modelUsed} respondió en ${(result.latencyMs / 1000).toFixed(1)} s.` });
          return;
        } catch (error) {
          // Evidencia por intento: cuánto tardó ESTE modelo en responder o
          // rechazar, igual que midiendo una prueba manual a mano. Y pausa
          // antes del siguiente: sin ella los 15 intentos salían en ráfaga
          // dentro del mismo minuto y quemaban la cuota gratuita (20/min).
          const detail = error instanceof Error ? error.message : "sin respuesta";
          const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
          lastMessage = `${candidate}: ${detail} (${elapsed} s)`;
          setTestingModel(`✗ ${index + 1}/${freeModels.length} · ${candidate} — falló en ${elapsed} s`);
          if (index < freeModels.length - 1) await new Promise(resolve => setTimeout(resolve, 3000));
        }
      }
      throw new Error(`Ningún modelo gratuito respondió. Último fallo: ${lastMessage}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo probar la conexión.";
      setTestError({ message, at: new Date().toISOString() });
      toast.error("La conexión del agente falló", { description: message });
    } finally { setTestingConnection(false); setTestingModel(""); }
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
    setEditFallbackFreeOnly(provider.fallbackFreeOnly ?? true);
    setModelSearch("");
    setModels([]);
    // La lista se carga siempre al abrir: si la persona destilda la cadena
    // automática, el selector debe aparecer completo sin pasos extra.
    void loadModels(provider);
  };

  const toggleFreeOnly = (provider: Provider, checked: boolean) => {
    setEditFallbackFreeOnly(checked);
    // Al destildar se necesita la lista de modelos de pago disponibles:
    // se pide en el momento si todavía no está cargada.
    if (!checked && provider.provider === "openrouter" && models.length === 0 && !loadingModels) void loadModels(provider);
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
      setEditingId(result.provider.id); setEditModel(result.provider.model); setEditFallbackFreeOnly(true); setModelSearch(""); setModels([]);
      void loadModels(result.provider);
      toast.success("Proveedor guardado", { description: "La API key quedó cifrada y no volverá a mostrarse." });
    } catch (error) { toast.error("No se pudo guardar el proveedor", { description: error instanceof Error ? error.message : "Verifica la configuración." }); }
    finally { setSaving(false); }
  };

  const saveModel = async (provider: Provider) => {
    const automatic = provider.provider === "openrouter" && editFallbackFreeOnly;
    if (!automatic && !editModel.trim()) { toast.error("Selecciona o escribe un ID de modelo"); return; }
    try {
      const result = await apiRequest<{ provider: Provider }>(`/api/providers/${provider.id}`, { method: "PATCH", body: JSON.stringify({ isActive: true, ...(provider.provider === "openrouter" ? { fallbackFreeOnly: editFallbackFreeOnly, ...(automatic ? {} : { model: editModel.trim() }) } : { model: editModel.trim() }), ...(provider.provider === "openai-compatible" ? { baseUrl: editBaseUrl.trim() } : {}) }) });
      setProviders(current => current.map(item => item.id === result.provider.id ? result.provider : { ...item, isActive: false })); setEditingId("");
      toast.success(automatic ? "Cadena automática guardada y agente activado" : "Modelo guardado y agente activado", { description: automatic ? "Sin modelo fijo: se usarán los modelos gratuitos que OpenRouter envíe, en su orden, y se saltará sola al siguiente si uno falla." : undefined });
    } catch (error) { toast.error("No se pudo guardar la configuración", { description: error instanceof Error ? error.message : "Verifica el servidor." }); }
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
      {loading ? <p className="wa-field-hint">Cargando proveedores…</p> : providers.length === 0 ? <p className="wa-field-hint">Todavía no tienes proveedores configurados.</p> : <div className="wa-provider-list">{providers.map(provider => <div className={`wa-provider-row ${provider.isActive ? "is-active" : ""}`} key={provider.id}><div><strong>{provider.label}</strong><small>{providerOptions.find(([value]) => value === provider.provider)?.[1] ?? provider.provider} · {isAutomatic(provider) ? "Automático: OpenRouter elegirá el modelo gratuito disponible" : provider.model || "Modelo pendiente"}</small>{provider.provider === "openai-compatible" && <small>{provider.baseUrl}</small>}<span>API key guardada · cifrada</span>{isAutomatic(provider) && <small>Solo modelos gratuitos · cadena automática</small>}{editingId === provider.id && <div className="wa-provider-edit">
        {provider.provider === "openai-compatible" && <label className="wa-form-field"><span className="wa-field-label">URL HTTPS de Chat Completions</span><input type="url" value={editBaseUrl} onChange={event => setEditBaseUrl(event.target.value)} placeholder="https://api.example.com/v1/chat/completions" /></label>}
        {!(provider.provider === "openrouter" && editFallbackFreeOnly) && <>
          <div className="wa-provider-model-tools"><input value={modelSearch} onChange={event => setModelSearch(event.target.value)} placeholder="Buscar modelo por nombre o ID" aria-label="Buscar modelo" /><button type="button" className="wa-secondary-button" onClick={() => void loadModels(provider)} disabled={loadingModels}><RefreshCw size={13} /> {loadingModels ? "Cargando…" : "Actualizar lista"}</button></div>
          <div className="wa-model-list" role="listbox" aria-label="Seleccionar ID del modelo">{filteredModels.map(model => <button type="button" role="option" aria-selected={editModel === model.id} className={editModel === model.id ? "is-selected" : ""} key={model.id} onClick={() => setEditModel(model.id)}><span>{model.name}</span><span className="wa-model-id">{model.id}</span>{model.isFree && <span className="wa-model-free-tag">GRATIS</span>}</button>)}{!loadingModels && filteredModels.length === 0 && <p className="wa-field-hint">Sin modelos para mostrar. Pulsa «Actualizar lista» o escribe el ID exacto abajo.</p>}</div>
          <input value={editModel} onChange={event => setEditModel(event.target.value)} placeholder="También puedes escribir el ID exacto" aria-label="ID del modelo" />
        </>}
        {provider.provider === "openrouter" && editFallbackFreeOnly && <p className="wa-field-hint">Automático: OpenRouter elegirá el modelo gratuito disponible. No eliges ningún modelo fijo; la cadena se toma tal como OpenRouter la envíe y, si uno falla, se salta sola al siguiente.</p>}
        <button type="button" className="wa-primary-button" onClick={() => void saveModel(provider)} disabled={locked}>{provider.provider === "openrouter" && editFallbackFreeOnly ? "Guardar cadena automática y activar" : "Guardar modelo principal"}</button>
        {provider.provider === "openrouter" && <div className="wa-fallback-settings">
          <strong>Cadena automática de modelos gratuitos</strong>
          <p>OpenRouter rota sus modelos gratuitos por día, usuario y región. No eliges ningún modelo ni respaldos: en cada mensaje la app consulta el catálogo vigente, filtra solo los gratuitos aptos para chat en el orden exacto en que OpenRouter los manda y, si uno falla, salta sola al siguiente de esa lista. No se cambiará ante errores de clave.</p>
          <label className="wa-fallback-free-toggle"><input type="checkbox" checked={editFallbackFreeOnly} onChange={event => toggleFreeOnly(provider, event.target.checked)} />Usar solo modelos gratuitos <small>(recomendado)</small></label>
          {!editFallbackFreeOnly && <p className="wa-field-hint">Con esta opción apagada sí eliges un modelo a mano y los modelos de pago pueden generar cargos según tu cuenta de OpenRouter.</p>}
          {editFallbackFreeOnly && <p className="wa-field-hint">Con esta opción activa nunca se probará un modelo de pago ni un modelo fijo elegido a mano: si el catálogo no responde, no se inventa ningún modelo.</p>}
        </div>}
        {!(provider.provider === "openrouter" && editFallbackFreeOnly) && (loadingModels ? <small>Cargando modelos de OpenRouter…</small> : models.length > 0 ? <small>{filteredModels.length} modelos mostrados de {models.length}. Si no aparece uno, usa su ID exacto en el campo inferior.</small> : <small>Todavía no hay lista cargada. Pulsa «Actualizar lista».</small>)}
      </div>}</div><div className="wa-card-actions"><span className={provider.isActive ? "wa-status-connected" : "wa-status-pending"}>{provider.isActive ? "Activo" : "Inactivo"}</span>{!provider.isActive && <button type="button" className="wa-secondary-button" onClick={() => void activate(provider)} disabled={locked}><Power size={14} /> Activar</button>}<button type="button" className="wa-secondary-button" onClick={() => openModelEditor(provider)} disabled={locked}><Edit3 size={14} /> {isAutomatic(provider) ? "Cadena automática" : provider.model ? "Editar modelo" : "Seleccionar modelo"}</button><button type="button" className="wa-icon-button" onClick={() => void remove(provider)} disabled={locked} title="Eliminar proveedor" aria-label={`Eliminar ${provider.label}`}><Trash2 size={15} /></button></div></div>)}</div>}
      <div className="wa-card-actions"><button type="button" className="wa-primary-button" onClick={() => setShowForm(current => !current)} disabled={locked}><Plus size={15} /> {showForm ? "Cancelar" : "Agregar proveedor"}</button><Link href="/probaragente" className="wa-secondary-button"><Sparkles size={14} /> Probar agente</Link></div>
      {showForm && <form onSubmit={addProvider} className="wa-provider-add-form"><div className="wa-form-grid wa-openrouter-fields"><label className="wa-form-field"><span className="wa-field-label">Proveedor</span><select value={form.provider} onChange={event => setForm(current => ({ ...current, provider: event.target.value }))}>{providerOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>{form.provider === "openai-compatible" && <label className="wa-form-field"><span className="wa-field-label">URL HTTPS de Chat Completions</span><input type="url" required value={form.baseUrl} onChange={event => setForm(current => ({ ...current, baseUrl: event.target.value }))} placeholder="https://api.example.com/v1/chat/completions" /></label>}<label className="wa-form-field"><span className="wa-field-label">Nombre de la conexión</span><input required value={form.label} onChange={event => setForm(current => ({ ...current, label: event.target.value }))} placeholder="Ej. OpenRouter ventas" /></label><label className="wa-form-field"><span className="wa-field-label">API key</span><input required type="password" autoComplete="new-password" value={form.apiKey} onChange={event => setForm(current => ({ ...current, apiKey: event.target.value }))} placeholder="Pega la clave del proveedor" /></label>{form.provider !== "openrouter" && <label className="wa-form-field"><span className="wa-field-label">ID del modelo <small>(opcional)</small></span><input value={form.model} onChange={event => setForm(current => ({ ...current, model: event.target.value }))} placeholder="provider/model" /></label>}{form.provider === "openrouter" && <p className="wa-field-hint">OpenRouter se guarda en cadena automática de modelos gratuitos: sin modelo fijo que elegir.</p>}</div><button type="submit" className="wa-primary-button" disabled={saving}>{saving ? "Guardando…" : "Guardar proveedor"}</button></form>}
      <div className="wa-disabled-reason">Puedes guardar varias conexiones. Solo una queda activa como agente principal.</div>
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
        {activeAutomatic && <p className="wa-agent-status-note">Cadena automática de modelos gratuitos: no hay ningún modelo fijo elegido a mano. Se usan los gratuitos que OpenRouter envíe, en su orden, y se salta sola al siguiente si uno falla. Sin cargos.</p>}
        <div className="wa-agent-status-actions">
          <button type="button" className="wa-primary-button" onClick={() => void testConnection()} disabled={locked || !activeProvider || testingConnection}>{testingConnection ? <><RefreshCw size={14} className="wa-spin" /> Probando…</> : <><PlugZap size={14} /> Probar conexión</>}</button>
          {testingConnection && testingModel && <span className="wa-test-progress" role="status"><small>Probando modelo</small><strong>{testingModel}</strong></span>}
          <Link href="/probaragente" className="wa-secondary-button"><Sparkles size={14} /> Probar agente</Link>
        </div>
        {testResult && <div className="wa-agent-test-result is-ok" role="status"><Check size={15} /><span><strong>Conexión verificada</strong><small>{testResult.label} · {testResult.modelUsed} · {(testResult.latencyMs / 1000).toFixed(1)} s · respondió “{testResult.reply}”</small></span></div>}
        {testError && <div className="wa-agent-test-result is-error" role="alert"><CircleAlert size={15} /><span><strong>No se pudo conectar</strong><small>{testError.message}</small><small className="wa-agent-test-time"><Clock3 size={12} /> {new Date(testError.at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</small></span></div>}
        {!loading && !connectionReady && <p className="wa-field-hint">Completa el checklist para que la bandeja pueda pedir borradores a este proveedor.</p>}
      </div>
    </section>
  </>;
}
