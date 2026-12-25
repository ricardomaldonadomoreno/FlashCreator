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

function modelScore(model: any): number {
  let score = 0;
  // El router gratuito de OpenRouter (openrouter/free) va siempre primero:
  // es el propio enrutador de OpenRouter, que rota entre modelos gratuitos
  // del lado del proveedor, y es el único candidato presente a diario sin
  // depender de que un modelo concreto no se agote. Se detecta por su
  // prefijo de router, no por una lista de modelos concretos.
  if (typeof model?.id === "string" && model.id.startsWith("openrouter/")) score += 100;
  // Salida solo de texto primero: los multimodales con audio quedan al
  // final de la cadena automática porque OpenRouter suele rechazarlos
  // para chat de texto aunque el catálogo los marque con salida de texto.
  const modalities = model?.architecture?.output_modalities;
  if (Array.isArray(modalities) && modalities.length === 1 && modalities[0] === "text") score += 10;
  if (hasAudioOutput(model)) score -= 10;
  const context = Number(model?.context_length ?? model?.top_provider?.context_length ?? 0);
  if (context >= 128000) score += 3;
  else if (context >= 32000) score += 2;
  else if (context > 0) score += 1;
  const params = Array.isArray(model?.supported_parameters) ? model.supported_parameters : [];
  if (params.includes("temperature") && params.includes("max_tokens")) score += 2;
  return score;
}

/**
 * Elige modelos gratuitos aptos para chat desde el catálogo vigente.
 * No depende de IDs escritos a mano: OpenRouter rota el catálogo
 * gratuito por día, usuario y región.
 */
export function selectDynamicFreeChatModels(models: any[], exclude: string[] = [], limit = 24): string[] {
  const excluded = new Set(exclude.filter(Boolean));
  return (Array.isArray(models) ? models : [])
    .filter(model => isFreeChatModel(model) && !isToolOnlyModel(model) && typeof model.id === "string" && !excluded.has(model.id))
    .sort((a, b) => modelScore(b) - modelScore(a) || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map(model => model.id);
}
