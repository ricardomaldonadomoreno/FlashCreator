export const OPENROUTER_MESSAGES_ENDPOINT = "https://openrouter.ai/api/v1/messages";
export const OPENROUTER_CHAT_COMPLETIONS_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export type OpenRouterProtocol = "messages" | "chat-completions";

export function alternateOpenRouterProtocol(protocol: OpenRouterProtocol): OpenRouterProtocol {
  return protocol === "messages" ? "chat-completions" : "messages";
}

export function openRouterEndpoint(protocol: OpenRouterProtocol): string {
  return protocol === "messages" ? OPENROUTER_MESSAGES_ENDPOINT : OPENROUTER_CHAT_COMPLETIONS_ENDPOINT;
}

export function buildOpenRouterMessagesRequest(payload: Record<string, any>, model: string): Record<string, any> {
  const { messages: rawMessages, system: existingSystem, ...requestFields } = payload;
  const messages = Array.isArray(rawMessages) ? rawMessages : [];
  const systemMessages = messages.filter((message: any) => message?.role === "system");
  const system = existingSystem ?? systemMessages
    .map((message: any) => message.content)
    .filter((content: unknown) => typeof content === "string" && content.trim())
    .join("\n\n");

  return {
    ...requestFields,
    model,
    ...(system ? { system } : {}),
    messages: messages.filter((message: any) => message?.role !== "system"),
    stream: false,
  };
}

export function buildOpenRouterChatCompletionsRequest(payload: Record<string, any>, model: string): Record<string, any> {
  const { messages: rawMessages, system: existingSystem, ...requestFields } = payload;
  const messages = Array.isArray(rawMessages) ? rawMessages : [];
  const systemMessages = messages.filter((message: any) => message?.role === "system");
  const system = existingSystem ?? systemMessages
    .map((message: any) => message.content)
    .filter((content: unknown) => typeof content === "string" && content.trim())
    .join("\n\n");

  return {
    ...requestFields,
    model,
    messages: [
      ...(system ? [{ role: "system", content: system }] : []),
      ...messages.filter((message: any) => message?.role !== "system"),
    ],
    stream: false,
  };
}

export function openRouterMessagesText(result: any): string {
  if (typeof result?.content === "string") return result.content;
  if (!Array.isArray(result?.content)) return "";
  return result.content
    .filter((block: any) => block?.type === "text" && typeof block.text === "string")
    .map((block: any) => block.text)
    .join("");
}

export function normalizeOpenRouterMessagesResponse(result: any): any {
  const raw = result && typeof result === "object" ? result : {};
  return {
    ...raw,
    choices: [{ message: { content: openRouterMessagesText(raw) } }],
  };
}

export function isOpenRouterProtocolUnsupported(status: number, result: any): boolean {
  if (status !== 400 && status !== 404) return false;
  const error = result?.error ?? {};
  const metadata = error?.metadata ?? {};
  const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error]
    .filter((value: unknown) => typeof value === "string")
    .join(" ")
    .toLowerCase();
  return /no endpoints found|endpoint.{0,50}(?:not found|not supported|unsupported|unavailable)|(?:not found|not supported|unsupported|unavailable).{0,50}endpoint|(?:messages|chat completions).{0,50}(?:not found|not supported|unsupported|unavailable)|(?:not found|not supported|unsupported|unavailable).{0,50}(?:messages|chat completions)/.test(detail);
}
