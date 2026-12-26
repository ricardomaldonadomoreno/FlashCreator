const CHAT_COMPLETIONS_ENDPOINT = "/api/v1/chat/completions";

export function openRouterTextChatModelsUrl(): string {
  const query = new URLSearchParams({ endpoints: CHAT_COMPLETIONS_ENDPOINT });
  return `https://openrouter.ai/api/v1/models?${query}`;
}

export function isTextOnlyChatModel(model: any): boolean {
  if (typeof model?.id !== "string") return false;
  const endpoints = model?.endpoints;
  const servesChat = !Array.isArray(endpoints) || endpoints.includes(CHAT_COMPLETIONS_ENDPOINT);
  if (!servesChat) return false;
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

/**
 * Modelos que solo aceptan herramientas y no conversación normal.
 * Se detectan por sus parámetros soportados, sin fijar IDs concretos,
 * porque el catálogo gratuito rota a diario.
 */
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
 * OpenRouter rota el catálogo por día, usuario y región, así que el orden
 * lo pone el proveedor, no esta app. No se excluye ningún modelo por
 * metadatos de herramientas, salvo los tool-only puros (solo aceptan
 * `tools`/`tool_choice`, sin ningún parámetro de chat): no pueden
 * responder un chat normal y quemarían el primer intento de la cadena.
 */
export function selectDynamicFreeChatModels(models: any[], exclude: string[] = []): string[] {
  const excluded = new Set(exclude.filter(Boolean));
  return (Array.isArray(models) ? models : [])
    .filter(model => isFreeChatModel(model) && !isToolOnlyModel(model) && typeof model.id === "string" && !excluded.has(model.id))
    .map(model => model.id);
}

/**
 * Modo automático de OpenRouter: activo cuando el proveedor es OpenRouter
 * y la opción «Cadena automática de modelos gratuitos» está tildada
 * (fallback_free_only !== false). En este modo no hay modelo principal
 * elegido a mano: el único filtro válido es ese toggle. El backend
 * consulta el catálogo vigente de OpenRouter en cada llamada, filtra
 * solo gratuitos en el orden exacto recibido. El campo `provider.model`
 * guarda, de forma interna, el último gratuito que respondió bien en
 * modo automático (lo respalda el backend tras cada éxito): es el
 * modelo operativo de esta cuenta. La próxima llamada arranca desde
 * ahí si sigue en el catálogo fresco; si no hay ninguno respaldado, o
 * ya no está en la lista, arranca desde la primera opción gratuita
 * fresca. Solo se salta a otro modelo cuando el operativo falla, y el
 * siguiente que responda pasa a ser el nuevo operativo guardado.
 */
export function isAutomaticFreeChain(provider: any): boolean {
  return provider?.provider === "openrouter" && provider?.fallback_free_only !== false;
}

/**
 * Resuelve el modelo inicial y la cadena de respaldo de una llamada.
 *
 * - Manual (OpenRouter con el toggle apagado): el modelo que eligió el
 *   usuario va primero; detrás va el resto del catálogo fresco de
 *   OpenRouter (todos los modelos de texto que OpenRouter envíe en ese
 *   momento, gratuitos y de pago mezclados en su orden exacto), sin
 *   guardar esa lista en la base. Si el elegido falla, la llamada salta
 *   sola al siguiente de esa lista fresca.
 * - Automático (OpenRouter con el toggle tildado): la cadena es la lista
 *   de modelos gratuitos de texto tal como la manda OpenRouter, en su
 *   orden exacto, sin que el usuario elija ninguno. Si hay un modelo
 *   operativo respaldado por el backend (el último gratuito automático
 *   que respondió bien) y sigue en esa lista fresca, la llamada arranca
 *   desde ahí sin volver a probar los anteriores; el resto de la lista
 *   fresca queda detrás en orden, sin duplicarlo ni recortar a nadie.
 *   Si no hay operativo respaldado, o ya no está en el catálogo, arranca
 *   desde la primera opción gratuita fresca. Solo hay salto de modelo
 *   cuando el que se está probando falla. Si el catálogo no responde o
 *   no hay gratuitos, no se inventa ningún modelo fijo: la cadena queda
 *   vacía.
 * - Otros proveedores: comportamiento legacy (modelo guardado y sus
 *   respaldos guardados), sin catálogo de OpenRouter.
 */
export function resolveOpenRouterChain(provider: any, catalog: any[] | null): { model: string; fallbackModels: string[] } {
  const preferred = typeof provider?.model === "string" ? provider.model.trim() : "";
  if (isAutomaticFreeChain(provider)) {
    if (!Array.isArray(catalog)) return { model: "", fallbackModels: [] };
    const dynamic = selectDynamicFreeChatModels(catalog, []);
    if (dynamic.length === 0) return { model: "", fallbackModels: [] };
    // El operativo guardado (último gratuito automático que respondió
    // bien) va primero si sigue en la lista fresca; detrás queda el
    // resto en el orden exacto de OpenRouter, sin duplicarlo. Si no hay
    // operativo respaldado, o ya salió del catálogo, se arranca desde la
    // primera opción gratuita fresca. Nada se descarta: si el operativo
    // falla, la misma llamada sigue con los siguientes de la lista.
    const startIndex = preferred ? dynamic.indexOf(preferred) : -1;
    if (startIndex < 0) return { model: dynamic[0], fallbackModels: dynamic.slice(1) };
    return { model: preferred, fallbackModels: [...dynamic.slice(startIndex + 1), ...dynamic.slice(0, startIndex)] };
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
