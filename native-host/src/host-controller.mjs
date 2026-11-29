import { listOpenRouterModels, testOpenRouterConnection, validateOpenRouterKey, validateOpenRouterModel } from "./openrouter-provider.mjs";

const SAFE_REQUEST_ID = /^[A-Za-z0-9_-]{1,80}$/;

function requestId(value) {
  return typeof value === "string" && SAFE_REQUEST_ID.test(value) ? value : null;
}

function publicError(error) {
  return {
    code: typeof error?.code === "string" ? error.code : "request_failed",
    message: typeof error?.publicMessage === "string"
      ? error.publicMessage.slice(0, 300)
      : typeof error?.message === "string" ? error.message.slice(0, 300) : "No se pudo completar la solicitud.",
  };
}

export function createHostController({ secretStore, settingsStore, testConnection = testOpenRouterConnection, listModels = listOpenRouterModels }) {
  if (!secretStore || !settingsStore) throw new TypeError("Faltan almacenes locales para el host.");

  return async function handle(request) {
    const id = requestId(request?.id);
    if (!id || typeof request?.type !== "string") {
      return { id, ok: false, error: { code: "invalid_request", message: "La solicitud local no es válida." } };
    }

    try {
      if (request.type === "host.hello") {
        return { id, ok: true, hostVersion: "0.1.0", capabilities: ["ai.config", "ai.models", "ai.test"] };
      }

      if (request.type === "ai.status") {
        const settings = await settingsStore.read();
        const hasApiKey = Boolean(await secretStore.get());
        return {
          id,
          ok: true,
          provider: settings.provider,
          model: settings.model,
          hasApiKey,
          configured: Boolean(settings.provider && settings.model && hasApiKey),
        };
      }

      if (request.type === "ai.save") {
        if (request.provider !== "openrouter") throw Object.assign(new Error("Por ahora se admite OpenRouter; otros servicios compatibles se añadirán después."), { code: "unsupported_provider" });
        const apiKey = validateOpenRouterKey(request.apiKey);
        const settings = await settingsStore.read();
        const model = validateOpenRouterModel(request.model, { optional: true }) || settings.model;
        await secretStore.set(apiKey);
        await settingsStore.write({ provider: "openrouter", model });
        return { id, ok: true, provider: "openrouter", model, hasApiKey: true, configured: Boolean(model) };
      }

      if (request.type === "ai.update") {
        if (request.provider !== "openrouter") throw Object.assign(new Error("Por ahora se admite OpenRouter; otros servicios compatibles se añadirán después."), { code: "unsupported_provider" });
        const model = validateOpenRouterModel(request.model);
        const hasApiKey = Boolean(await secretStore.get());
        if (!hasApiKey) return { id, ok: false, error: { code: "not_configured", message: "Agrega una clave de OpenRouter antes de guardar el modelo." } };
        await settingsStore.write({ provider: "openrouter", model });
        return { id, ok: true, provider: "openrouter", model, hasApiKey: true, configured: true };
      }

      if (request.type === "ai.models") {
        const settings = await settingsStore.read();
        const apiKey = await secretStore.get();
        if (settings.provider !== "openrouter" || !apiKey) {
          return { id, ok: false, error: { code: "not_configured", message: "Guarda primero una clave de OpenRouter." } };
        }
        return { id, ok: true, models: await listModels(apiKey) };
      }

      if (request.type === "ai.test") {
        const settings = await settingsStore.read();
        const apiKey = await secretStore.get();
        if (!settings.provider || !settings.model || !apiKey) {
          return { id, ok: false, error: { code: "not_configured", message: "Guarda primero la clave y el modelo de IA." } };
        }
        const result = await testConnection({ apiKey, model: settings.model });
        return { id, ok: true, ...result };
      }

      if (request.type === "ai.clear") {
        await secretStore.delete();
        await settingsStore.write({ provider: null, model: "" });
        return { id, ok: true, configured: false, hasApiKey: false };
      }

      return { id, ok: false, error: { code: "unknown_request", message: "El host no reconoce esta operación." } };
    } catch (error) {
      return { id, ok: false, error: publicError(error) };
    }
  };
}
