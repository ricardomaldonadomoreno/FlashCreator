export const MESSAGES_ENDPOINT = "/api/v1/messages";
export const CHAT_COMPLETIONS_ENDPOINT = "/api/v1/chat/completions";

export function openRouterTextChatModelsUrl(): string {
  const query = new URLSearchParams({ output_modalities: "text" });
  return `https://openrouter.ai/api/v1/models?${query}`;
}

export function isTextOnlyChatModel(model: any): boolean {
  if (typeof model?.id !== "string") return false;
  const endpoints = model?.endpoints;
  const servesSupportedChatProtocol = !Array.isArray(endpoints) || endpoints.includes(MESSAGES_ENDPOINT) || endpoints.includes(CHAT_COMPLETIONS_ENDPOINT);
  if (!servesSupportedChatProtocol) return false;
  const outputModalities = model?.architecture?.output_modalities;
  if (!Array.isArray(outputModalities) || outputModalities.length === 0) return true;
  return outputModalities.includes("text");
}

export function isFreeChatModel(model: any): boolean {
  if (!isTextOnlyChatModel(model)) return false;
  const pricing = model?.pricing ?? {};
  // Ojo: algunos modelos cobran por solicitud (pricing.request) aunque
  // prompt/completion digan 0, como los generadores de música. Esos NO
  // son gratuitos para chat: cualquier precio distinto de cero descarta.
  return Object.values(pricing).every((value: any) => Number(value) === 0);
}

/**
 * Modelos cuya salida incluye audio. Pueden aparecer en la lista general
 * de modelos de texto (como en otros clientes), pero OpenRouter los
 * rechaza al generar chat de texto, así que nunca deben encabezar la
 * cadena automática de gratuitos.
 */
export function hasAudioOutput(model: any): boolean {
  const outputs = model?.architecture?.output_modalities;
  return Array.isArray(outputs) && outputs.includes("audio");
}

// ponytail: helper conservado solo para sus tests; la cadena automática ya
// no lo usa para vetar modelos (el salto en vivo descarta al que no sirve).
export function isToolOnlyModel(model: any): boolean {
  const params = Array.isArray(model?.supported_parameters) ? model.supported_parameters : [];
  return params.length > 0 && params.every((param: string) => param === "tools" || param === "tool_choice");
}

/**
 * Modelos gratuitos de texto, EN EL ORDEN EXACTO en que los manda
 * OpenRouter. Sin puntajes, sin primero/último para ningún modelo: la app
 * solo filtra gratuitos con salida de texto y, si uno falla, salta al
 * siguiente de la lista tal como llegó, sin cortar la lista en ningún
 * número: el tamaño de la cadena lo define OpenRouter, no esta app.
 */
export function selectDynamicFreeChatModels(models: any[], exclude: string[] = []): string[] {
  const excluded = new Set(exclude.filter(Boolean));
  return (Array.isArray(models) ? models : [])
    .filter(model => isFreeChatModel(model) && typeof model.id === "string" && !excluded.has(model.id))
    .map(model => model.id);
}

/**
 * Modo automático de OpenRouter: activo cuando el proveedor es OpenRouter
 * y la opción «Cadena automática de modelos gratuitos» está tildada
 * (fallback_free_only !== false). En este modo no hay modelo principal
 * elegido a mano ni punto de arranque guardado: cada llamada pide el
 * catálogo vigente, filtra solo gratuitos aptos para chat y prueba desde
 * el primero de esa lista fresca; si falla, salta al siguiente. El campo
 * `provider.model` no manda en automático: lo único que se guarda de la
 * cadena es el último modelo que respondió, solo como registro.
 */
export function isAutomaticFreeChain(provider: any): boolean {
  return provider?.provider === "openrouter" && provider?.fallback_free_only !== false;
}

/**
 * Resuelve el modelo inicial y la cadena de respaldo de una llamada.
 *
 * - Automático (OpenRouter con el toggle tildado): la cadena es la lista
 *   de gratuitos de texto tal como la manda OpenRouter, en su orden
 *   exacto, arrancando siempre desde el primero de la lista fresca. El
 *   `provider.model` guardado se ignora por completo en este modo: nada
 *   de arrancar desde un modelo persistido, porque si ese modelo está
 *   caído o sin cuota, la llamada quemaría su presupuesto probándolo
 *   primero en cada mensaje. Si el catálogo no responde o no hay
 *   gratuitos, la cadena queda vacía: no se inventa ningún modelo fijo.
 * - Manual (OpenRouter con el toggle apagado): el modelo que eligió el
 *   usuario va primero; detrás va el resto del catálogo fresco de
 *   OpenRouter (todos los modelos de texto que OpenRouter envíe en ese
 *   momento, gratuitos y de pago mezclados en su orden exacto), sin
 *   guardar esa lista en la base. Si el elegido falla, la llamada salta
 *   sola al siguiente de esa lista fresca.
 * - Otros proveedores: comportamiento legacy (modelo guardado y sus
 *   respaldos guardados), sin catálogo de OpenRouter.
 */
export function resolveOpenRouterChain(provider: any, catalog: any[] | null): { model: string; fallbackModels: string[] } {
  const preferred = typeof provider?.model === "string" ? provider.model.trim() : "";
  if (isAutomaticFreeChain(provider)) {
    if (!Array.isArray(catalog)) return { model: "", fallbackModels: [] };
    const dynamic = selectDynamicFreeChatModels(catalog, []);
    if (dynamic.length === 0) return { model: "", fallbackModels: [] };
    return { model: dynamic[0], fallbackModels: dynamic.slice(1) };
  }
  if (provider?.provider !== "openrouter") {
    const saved = Array.isArray(provider?.fallback_models) ? provider.fallback_models.filter((item: any) => typeof item === "string" && item.trim()) : [];
    return { model: preferred, fallbackModels: saved };
  }
  // Manual de OpenRouter: elegido primero, resto del catálogo fresco detrás.
  // No se usa ninguna lista guardada en la base: la cadena se arma en cada
  // llamada desde lo que OpenRouter envíe en ese momento, en su orden.
  if (!preferred) return { model: "", fallbackModels: [] };
  if (!Array.isArray(catalog)) return { model: preferred, fallbackModels: [] };
  const rest = catalog
    .filter((model: any) => typeof model?.id === "string" && model.id !== preferred && isTextOnlyChatModel(model))
    .map((model: any) => model.id as string);
  return { model: preferred, fallbackModels: [...new Set(rest)] };
}
