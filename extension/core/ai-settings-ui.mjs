import { requestNativeAgent } from "./native-agent-client.mjs";

const byId = (id) => document.getElementById(id);

export function initializeAiSettingsUi() {
  const elements = {
    toggle: byId("ai-config-toggle"),
    form: byId("ai-config-form"),
    provider: byId("ai-provider"),
    model: byId("ai-model"),
    loadModels: byId("ai-load-models"),
    apiKey: byId("ai-api-key"),
    retry: byId("ai-retry-host"),
    save: byId("ai-save"),
    test: byId("ai-test"),
    clear: byId("ai-clear"),
    status: byId("ai-status"),
  };
  if (Object.values(elements).some((element) => !element)) return;

  let hostReady = false;
  let hasApiKey = false;
  let configured = false;
  let busy = false;

  function setStatus(message, state = "info") {
    elements.status.textContent = message;
    elements.status.dataset.state = state;
  }

  function setModelOptions(models = [], selectedId = elements.model.value) {
    elements.model.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Selecciona un modelo";
    elements.model.append(placeholder);

    const ids = new Set();
    for (const model of models) {
      if (!model || typeof model.id !== "string" || ids.has(model.id)) continue;
      ids.add(model.id);
      const option = document.createElement("option");
      option.value = model.id;
      const suffix = model.vision ? " · visión" : " · texto";
      option.textContent = `${String(model.name || model.id).slice(0, 90)}${suffix}`;
      elements.model.append(option);
    }

    if (selectedId && !ids.has(selectedId)) {
      const saved = document.createElement("option");
      saved.value = selectedId;
      saved.textContent = `${selectedId} · guardado`;
      elements.model.append(saved);
    }
    elements.model.value = selectedId || "";
  }

  function syncButtons() {
    elements.save.disabled = busy || !hostReady;
    elements.retry.disabled = busy;
    elements.loadModels.disabled = busy || !hostReady || !hasApiKey;
    elements.test.disabled = busy || !hostReady || !configured;
    elements.clear.disabled = busy || !hostReady || !hasApiKey;
    elements.provider.disabled = busy;
    elements.model.disabled = busy;
    elements.apiKey.disabled = busy;
  }

  async function refreshStatus() {
    try {
      await requestNativeAgent("host.hello", {}, { timeoutMs: 5_000 });
      const result = await requestNativeAgent("ai.status", {}, { timeoutMs: 8_000 });
      hostReady = true;
      hasApiKey = result.hasApiKey === true;
      configured = result.configured === true;
      elements.status.removeAttribute("title");
      if (result.provider === "openrouter") elements.provider.value = "openrouter";
      if (typeof result.model === "string" && result.model) setModelOptions([], result.model);
      setStatus(configured
        ? `OpenRouter listo · ${result.model}. La clave no se muestra en la extensión.`
        : hasApiKey
          ? "Clave guardada localmente. Carga el catálogo y selecciona un modelo."
          : "Host local conectado. Agrega tu clave de OpenRouter.", "success");
    } catch (error) {
      hostReady = false;
      hasApiKey = false;
      configured = false;
      setStatus("Host local no conectado. La clave no se guardará en Chrome; instala primero el componente local de Flash Creator.", "error");
      elements.status.title = String(error?.message || "");
    }
    syncButtons();
  }

  elements.toggle.addEventListener("click", () => {
    const open = elements.form.hidden;
    elements.form.hidden = !open;
    elements.toggle.textContent = open ? "Cerrar configuración" : "Configurar agente de IA";
    if (!open) elements.apiKey.value = "";
  });

  elements.retry.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    syncButtons();
    setStatus("Comprobando el host local…");
    try {
      await refreshStatus();
    } finally {
      busy = false;
      syncButtons();
    }
  });

  elements.loadModels.addEventListener("click", async () => {
    if (busy || !hasApiKey) return;
    busy = true;
    syncButtons();
    setStatus("Consultando el catálogo de modelos de OpenRouter…");
    try {
      const selectedId = elements.model.value;
      const result = await requestNativeAgent("ai.models", {}, { timeoutMs: 30_000 });
      const models = Array.isArray(result.models) ? result.models : [];
      setModelOptions(models, selectedId);
      const visionCount = models.filter((model) => model.vision).length;
      setStatus(`Catálogo cargado: ${models.length} modelos de chat; ${visionCount} aceptan imágenes. Elige uno y guarda.`, "success");
    } catch (error) {
      setStatus(error.message || "No se pudo cargar el catálogo de modelos.", "error");
    } finally {
      busy = false;
      syncButtons();
    }
  });

  elements.save.addEventListener("click", async () => {
    if (busy) return;
    const apiKey = elements.apiKey.value.trim();
    const model = elements.model.value;
    if (!apiKey && !model) {
      setStatus("Pega tu clave de OpenRouter para guardarla en el host local.", "error");
      elements.apiKey.focus();
      return;
    }

    busy = true;
    syncButtons();
    setStatus("Guardando la configuración en el equipo…");
    try {
      const type = apiKey ? "ai.save" : "ai.update";
      const payload = { provider: elements.provider.value, model };
      if (apiKey) payload.apiKey = apiKey;
      const result = await requestNativeAgent(type, payload, { timeoutMs: 10_000 });
      hasApiKey = result.hasApiKey === true;
      configured = result.configured === true;
      elements.apiKey.value = "";
      setStatus(configured
        ? "Configuración guardada en el equipo. La clave no quedó almacenada en Chrome ni en la web."
        : "Clave guardada en el equipo. Ahora carga el catálogo y selecciona un modelo.", "success");
    } catch (error) {
      setStatus(`${error.message || "No se pudo guardar la configuración local."} La clave se retiró del formulario; vuelve a ingresarla si deseas reintentar.`, "error");
    } finally {
      elements.apiKey.value = "";
      busy = false;
      syncButtons();
    }
  });

  elements.test.addEventListener("click", async () => {
    if (busy || !configured) return;
    busy = true;
    syncButtons();
    setStatus("Probando OpenRouter con una solicitud de texto breve…");
    try {
      const result = await requestNativeAgent("ai.test", {}, { timeoutMs: 35_000 });
      setStatus(`Conexión correcta · ${result.model} · ${result.latencyMs} ms. La prueba pudo consumir unos pocos tokens.`, "success");
    } catch (error) {
      setStatus(error.message || "No se pudo probar la conexión con OpenRouter.", "error");
    } finally {
      busy = false;
      syncButtons();
    }
  });

  elements.clear.addEventListener("click", async () => {
    if (busy || !hasApiKey) return;
    if (!window.confirm("¿Borrar del equipo la clave y la configuración de OpenRouter?")) return;
    busy = true;
    syncButtons();
    try {
      await requestNativeAgent("ai.clear", {}, { timeoutMs: 10_000 });
      hasApiKey = false;
      configured = false;
      elements.apiKey.value = "";
      setStatus("Clave y configuración borradas del equipo.", "success");
    } catch (error) {
      setStatus(error.message || "No se pudo borrar la configuración local.", "error");
    } finally {
      busy = false;
      syncButtons();
    }
  });

  void refreshStatus();
}
