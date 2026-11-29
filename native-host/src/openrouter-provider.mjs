const OPENROUTER_API = "https://openrouter.ai/api/v1";
const MAX_KEY_CHARS = 512;
const MAX_MODEL_CHARS = 200;

export function validateOpenRouterKey(value) {
  const apiKey = typeof value === "string" ? value.trim() : "";
  if (!apiKey || apiKey.length > MAX_KEY_CHARS || /[\r\n\0]/.test(apiKey)) {
    throw new TypeError("La clave de OpenRouter no es válida.");
  }
  return apiKey;
}

export function validateOpenRouterModel(value, { optional = false } = {}) {
  const model = typeof value === "string" ? value.trim() : "";
  if (optional && !model) return "";
  if (!model || model.length > MAX_MODEL_CHARS || /[\r\n\0]/.test(model)) {
    throw new TypeError("Selecciona un identificador de modelo válido.");
  }
  return model;
}

export function validateOpenRouterConfig(config) {
  if (!config || typeof config !== "object") throw new TypeError("Completa la configuración de IA.");
  return {
    apiKey: validateOpenRouterKey(config.apiKey),
    model: validateOpenRouterModel(config.model),
  };
}

async function providerError(response, apiKey, fallback) {
  const body = await response.json().catch(() => null);
  const message = typeof body?.error?.message === "string" ? body.error.message : fallback;
  const error = new Error(message.replaceAll(apiKey, "[clave oculta]").slice(0, 300));
  error.code = response.status === 401 ? "invalid_key"
    : response.status === 402 ? "insufficient_credits"
    : response.status === 404 ? "model_unavailable"
    : response.status === 429 ? "rate_limited"
    : "provider_error";
  return error;
}

export async function listOpenRouterModels(apiKeyValue, {
  fetchImpl = globalThis.fetch,
  timeoutMs = 25_000,
  limit = 200,
} = {}) {
  const apiKey = validateOpenRouterKey(apiKeyValue);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${OPENROUTER_API}/models?limit=500`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!response.ok) throw await providerError(response, apiKey, "OpenRouter no pudo cargar el catálogo de modelos.");
    const body = await response.json();
    const models = Array.isArray(body?.data) ? body.data : [];
    return models
      .filter((model) => typeof model?.id === "string"
        && (Array.isArray(model.endpoints) ? model.endpoints.includes("/api/v1/chat/completions") : true))
      .slice(0, Math.max(1, Math.min(250, limit)))
      .map((model) => ({
        id: model.id.slice(0, MAX_MODEL_CHARS),
        name: (typeof model.name === "string" ? model.name : model.id).slice(0, 120),
        vision: Array.isArray(model.architecture?.input_modalities)
          && model.architecture.input_modalities.includes("image"),
      }));
  } catch (error) {
    if (error?.name === "AbortError") {
      const timeoutError = new Error("La carga del catálogo superó el límite de espera.");
      timeoutError.code = "provider_timeout";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function testOpenRouterConnection(config, {
  fetchImpl = globalThis.fetch,
  timeoutMs = 25_000,
} = {}) {
  const { apiKey, model } = validateOpenRouterConfig(config);
  if (typeof fetchImpl !== "function") throw new Error("Este host no dispone de fetch.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetchImpl(`${OPENROUTER_API}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-OpenRouter-Title": "Flash Creator",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Responde solamente: OK" }],
        max_tokens: 4,
        temperature: 0,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) throw await providerError(response, apiKey, "OpenRouter rechazó la solicitud.");

    const result = await response.json();
    const content = result?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      const error = new Error("El proveedor respondió, pero no devolvió texto de prueba.");
      error.code = "invalid_provider_response";
      throw error;
    }
    return {
      ok: true,
      provider: "openrouter",
      model: typeof result.model === "string" ? result.model : model,
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  } catch (error) {
    if (error?.name === "AbortError") {
      const timeoutError = new Error("La prueba de conexión superó el límite de espera.");
      timeoutError.code = "provider_timeout";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export const openRouterEndpoint = `${OPENROUTER_API}/chat/completions`;
