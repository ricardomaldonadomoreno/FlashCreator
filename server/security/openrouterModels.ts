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
