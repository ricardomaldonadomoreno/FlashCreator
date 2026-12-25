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
 * Modelos gratuitos aptos para chat, EN EL ORDEN EXACTO en que los manda
 * OpenRouter. Sin puntajes, sin primero/último para ningún modelo: la app
 * solo filtra gratuitos de chat y, si uno falla, salta al siguiente de la
 * lista tal como llegó. OpenRouter rota el catálogo por día, usuario y
 * región, así que el orden lo pone el proveedor, no esta app.
 */
export function selectDynamicFreeChatModels(models: any[], exclude: string[] = [], limit = 24): string[] {
  const excluded = new Set(exclude.filter(Boolean));
  return (Array.isArray(models) ? models : [])
    .filter(model => isFreeChatModel(model) && !isToolOnlyModel(model) && typeof model.id === "string" && !excluded.has(model.id))
    .slice(0, limit)
    .map(model => model.id);
}
