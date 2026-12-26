import { describe, expect, it } from "vitest";
import { hasAudioOutput, isAutomaticFreeChain, isFreeChatModel, isTextOnlyChatModel, isToolOnlyModel, openRouterTextChatModelsUrl, resolveOpenRouterChain, selectDynamicFreeChatModels } from "./openrouterModels.js";

describe("OpenRouter text chat model filtering", () => {
  it("requests models that expose the chat completions endpoint", () => {
    const url = new URL(openRouterTextChatModelsUrl());
    expect(url.origin).toBe("https://openrouter.ai");
    expect(url.pathname).toBe("/api/v1/models");
    expect(url.searchParams.get("endpoints")).toBe("/api/v1/chat/completions");
  });

  it("allows text-only chat models", () => {
    expect(isTextOnlyChatModel({ id: "openai/gpt-4o-mini", architecture: { output_modalities: ["text"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(true);
  });

  it("allows multimodal chat models that can output text, like other chat clients do", () => {
    expect(isTextOnlyChatModel({ id: "google/gemini-2.0-flash-001", architecture: { output_modalities: ["text", "image"], input_modalities: ["text", "image"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(true);
    expect(isTextOnlyChatModel({ id: "some/model", architecture: { output_modalities: ["text", "audio"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(true);
  });

  it("allows chat models without output modality metadata, but rejects non-text outputs", () => {
    expect(isTextOnlyChatModel({ id: "unknown/model", endpoints: ["/api/v1/chat/completions"] })).toBe(true);
    expect(isTextOnlyChatModel({ id: "image/model", architecture: { output_modalities: ["image"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(false);
    expect(isTextOnlyChatModel({ id: "audio/model", architecture: { output_modalities: ["audio"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(false);
  });

  it("rejects models that do not serve Chat Completions", () => {
    expect(isTextOnlyChatModel({ id: "text/model", architecture: { output_modalities: ["text"] }, endpoints: ["/api/v1/audio/speech"] })).toBe(false);
  });

  const chat = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    pricing: { prompt: "0", completion: "0" },
    architecture: { output_modalities: ["text"] },
    endpoints: ["/api/v1/chat/completions"],
    supported_parameters: ["temperature", "max_tokens"],
    context_length: 200000,
    ...overrides,
  });

  it("detects free chat models dynamically from pricing, including multimodal ones that output text", () => {
    expect(isFreeChatModel(chat("vendor/free-model"))).toBe(true);
    expect(isFreeChatModel(chat("vendor/multi", { architecture: { output_modalities: ["text", "image", "audio"] } }))).toBe(true);
    expect(isFreeChatModel(chat("vendor/paid", { pricing: { prompt: "0.000001", completion: "0" } }))).toBe(false);
    expect(isFreeChatModel(chat("vendor/image-only", { architecture: { output_modalities: ["image"] } }))).toBe(false);
  });

  it("does not treat per-request priced models as free even when prompt/completion are 0", () => {
    // Modelos de música/otros: prompt y completion en 0 pero cobran por solicitud.
    expect(isFreeChatModel(chat("vendor/per-request", { pricing: { prompt: "0", completion: "0", request: "0.1" } }))).toBe(false);
    expect(isFreeChatModel(chat("vendor/per-request-free", { pricing: { prompt: "0", completion: "0", request: "0" } }))).toBe(true);
  });

  it("detects audio output from architecture metadata, without fixed IDs", () => {
    expect(hasAudioOutput(chat("vendor/music", { architecture: { output_modalities: ["text", "audio"] } }))).toBe(true);
    expect(hasAudioOutput(chat("vendor/chat"))).toBe(false);
    expect(hasAudioOutput({ id: "vendor/unknown" })).toBe(false);
  });

  it("detects tool-only models by supported parameters, never by hardcoded IDs", () => {
    expect(isToolOnlyModel(chat("any/tool-model", { supported_parameters: ["tools", "tool_choice"] }))).toBe(true);
    expect(isToolOnlyModel(chat("any/chat-model", { supported_parameters: ["tools", "temperature"] }))).toBe(false);
    expect(isToolOnlyModel(chat("any/no-params", { supported_parameters: [] }))).toBe(false);
  });

  it("builds the dynamic free chain from the current catalog only, with no fixed IDs", () => {
    const catalog = [
      chat("vendor/paid", { pricing: { prompt: "1", completion: "1" } }),
      chat("vendor/per-request", { pricing: { prompt: "0", completion: "0", request: "0.1" }, context_length: 1048576 }),
      chat("vendor/tool-only", { supported_parameters: ["tools", "tool_choice"] }),
      chat("vendor/free-b"),
      chat("vendor/free-a", { context_length: 1000000 }),
      chat("vendor/image-only", { architecture: { output_modalities: ["image"] } }),
      chat("vendor/multi-free", { architecture: { output_modalities: ["text", "audio"] } }),
    ];
    const chain = selectDynamicFreeChatModels(catalog, []);
    expect(chain).not.toContain("vendor/paid");
    expect(chain).not.toContain("vendor/per-request");
    // Sin exclusión por metadatos de herramientas: un gratuito «toolcall»
    // que responde chat normal entra en la cadena fresca tal como lo manda
    // OpenRouter. Si no sirviera para chat, el salto automático lo descarta
    // en vivo; la app no lo veta de antemano.
    expect(chain).toContain("vendor/tool-only");
    expect(chain).not.toContain("vendor/image-only");
    expect(chain).toContain("vendor/free-a");
    expect(chain).toContain("vendor/free-b");
    expect(chain).toContain("vendor/multi-free");
    // Sin orden impuesto por la app: la cadena conserva el orden exacto en
    // que OpenRouter manda el catálogo (free-b llegó antes que free-a en
    // esta prueba, aunque free-a tenga más contexto). Ningún modelo va
    // primero o último por decisión nuestra.
    expect(chain.indexOf("vendor/tool-only")).toBeLessThan(chain.indexOf("vendor/free-b"));
    expect(chain.indexOf("vendor/free-b")).toBeLessThan(chain.indexOf("vendor/free-a"));
    expect(chain.indexOf("vendor/free-a")).toBeLessThan(chain.indexOf("vendor/multi-free"));

    // El router gratuito tampoco recibe trato especial: queda donde el
    // catálogo lo pone, ni primero ni último por decisión de la app.
    const withRouter = selectDynamicFreeChatModels([chat("openrouter/free"), ...catalog], []);
    expect(withRouter[0]).toBe("openrouter/free");
    expect(withRouter.indexOf("openrouter/free")).toBeLessThan(withRouter.indexOf("vendor/free-b"));
    const routerAtEnd = selectDynamicFreeChatModels([...catalog, chat("openrouter/free")], []);
    expect(routerAtEnd[routerAtEnd.length - 1]).toBe("openrouter/free");
    expect(withRouter).toContain("vendor/free-a");
    expect(selectDynamicFreeChatModels(catalog, ["vendor/free-a"])).not.toContain("vendor/free-a");
    // Sin tope fijado por la app: la cadena incluye TODOS los gratuitos
    // aptos que manda OpenRouter; el tamaño lo define el proveedor.
    expect(chain).toHaveLength(4);
    const bigCatalog = Array.from({ length: 40 }, (_item, index) => chat(`vendor/free-${index}`));
    expect(selectDynamicFreeChatModels(bigCatalog, [])).toHaveLength(40);
  });

  it("returns an empty chain when the catalog has no usable free chat models", () => {
    expect(selectDynamicFreeChatModels([], [])).toEqual([]);
    expect(selectDynamicFreeChatModels([chat("vendor/paid", { pricing: { prompt: "2", completion: "2" } })], [])).toEqual([]);
  });

  it("automatic mode starts from the first fresh free model OpenRouter sends when nothing working is backed up yet", () => {
    const catalog = [chat("vendor/free-b"), chat("vendor/free-a"), chat("vendor/paid", { pricing: { prompt: "1", completion: "1" } })];
    const withoutSaved = resolveOpenRouterChain({ provider: "openrouter", model: "", fallback_models: [], fallback_free_only: true }, catalog);
    expect(withoutSaved).toEqual({ model: "vendor/free-b", fallbackModels: ["vendor/free-a"] });
    // Un valor guardado que ya no está en el catálogo fresco no se usa.
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/gone", fallback_models: [], fallback_free_only: true }, catalog)).toEqual(withoutSaved);
    // Un valor guardado de pago tampoco arranca la cadena automática.
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/paid", fallback_models: [], fallback_free_only: true }, catalog)).toEqual(withoutSaved);
    // Si el catálogo no responde, no se inventa ningún modelo fijo.
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/free-a", fallback_models: [], fallback_free_only: true }, null)).toEqual({ model: "", fallbackModels: [] });
    expect(isAutomaticFreeChain({ provider: "openrouter", fallback_free_only: true })).toBe(true);
    expect(isAutomaticFreeChain({ provider: "openrouter", fallback_free_only: false })).toBe(false);
    expect(isAutomaticFreeChain({ provider: "openai", fallback_free_only: true })).toBe(false);
  });

  it("automatic mode resumes from the last working free model the backend backed up, and a failure there still walks the fresh list", () => {
    const catalog = [chat("vendor/free-1"), chat("vendor/free-2"), chat("vendor/free-3"), chat("vendor/free-4")];
    // El último gratuito que respondió en automático (free-3, respaldado
    // en Supabase por el backend) va primero sin que el usuario lo vea ni
    // lo elija; el resto de la lista fresca queda detrás en orden, sin
    // duplicarlo y sin descartar a nadie: si free-3 falla, la misma
    // llamada sigue con los siguientes de la lista fresca y el backend
    // respalda el siguiente que sí funcione.
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/free-3", fallback_models: [], fallback_free_only: true }, catalog))
      .toEqual({ model: "vendor/free-3", fallbackModels: ["vendor/free-4", "vendor/free-1", "vendor/free-2"] });
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/free-1", fallback_models: [], fallback_free_only: true }, catalog))
      .toEqual({ model: "vendor/free-1", fallbackModels: ["vendor/free-2", "vendor/free-3", "vendor/free-4"] });
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/free-4", fallback_models: [], fallback_free_only: true }, catalog))
      .toEqual({ model: "vendor/free-4", fallbackModels: ["vendor/free-1", "vendor/free-2", "vendor/free-3"] });
    // Recién tildado el toggle no hay respaldo automático todavía: arranca
    // desde la primera opción gratuita fresca, sin modelo fijo a la vista.
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "", fallback_models: [], fallback_free_only: true }, catalog))
      .toEqual({ model: "vendor/free-1", fallbackModels: ["vendor/free-2", "vendor/free-3", "vendor/free-4"] });
  });

  it("manual OpenRouter mode puts the chosen model first and the fresh catalog behind it, in OpenRouter order", () => {
    const catalog = [
      chat("vendor/paid-a", { pricing: { prompt: "1", completion: "1" } }),
      chat("vendor/free-b"),
      chat("vendor/chosen", { pricing: { prompt: "1", completion: "1" } }),
      chat("vendor/image-only", { architecture: { output_modalities: ["image"] } }),
      chat("vendor/tool-only", { supported_parameters: ["tools", "tool_choice"] }),
      chat("vendor/paid-c", { pricing: { prompt: "2", completion: "2" } }),
    ];
    // El elegido va primero aunque en el catálogo venga tercero; detrás
    // queda el resto tal como lo manda OpenRouter (pagos y gratuitos
    // mezclados), sin el elegido duplicado y sin no-texto. Los «toolcall»
    // tampoco se vetan: entran como respaldo fresco.
    // La lista guardada en la base se ignora: nada viejo persiste.
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/chosen", fallback_models: ["vendor/old-backup"], fallback_free_only: false }, catalog))
      .toEqual({ model: "vendor/chosen", fallbackModels: ["vendor/paid-a", "vendor/free-b", "vendor/tool-only", "vendor/paid-c"] });
    // Si el catálogo fresco no responde, queda solo el elegido (sin inventar respaldos).
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "vendor/chosen", fallback_models: ["vendor/old-backup"], fallback_free_only: false }, null))
      .toEqual({ model: "vendor/chosen", fallbackModels: [] });
    expect(resolveOpenRouterChain({ provider: "openrouter", model: "", fallback_models: [], fallback_free_only: false }, catalog))
      .toEqual({ model: "", fallbackModels: [] });
  });

  it("legacy mode keeps the saved model and saved fallbacks for non-automatic providers", () => {
    expect(resolveOpenRouterChain({ provider: "openai", model: "gpt-x", fallback_models: ["gpt-backup"], fallback_free_only: true }, [])).toEqual({ model: "gpt-x", fallbackModels: ["gpt-backup"] });
    expect(resolveOpenRouterChain({ provider: "openai", model: "gpt-x", fallback_models: [], fallback_free_only: true }, [])).toEqual({ model: "gpt-x", fallbackModels: [] });
  });
});
