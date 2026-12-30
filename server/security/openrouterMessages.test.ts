import { describe, expect, it } from "vitest";
import { buildOpenRouterChatCompletionsRequest, buildOpenRouterMessagesRequest, isOpenRouterProtocolUnsupported, normalizeOpenRouterMessagesResponse, openRouterMessagesText } from "./openrouterMessages.js";

describe("OpenRouter Messages request adapter", () => {
  it("moves system instructions out of messages and preserves conversational turns", () => {
    const request = buildOpenRouterMessagesRequest({
      temperature: 0.5,
      messages: [
        { role: "system", content: "Sigue las instrucciones del negocio." },
        { role: "user", content: "Hola" },
        { role: "assistant", content: "¿En qué puedo ayudarte?" },
        { role: "user", content: "Quiero información" },
      ],
    }, "vendor/model");

    expect(request).toEqual({
      temperature: 0.5,
      model: "vendor/model",
      system: "Sigue las instrucciones del negocio.",
      messages: [
        { role: "user", content: "Hola" },
        { role: "assistant", content: "¿En qué puedo ayudarte?" },
        { role: "user", content: "Quiero información" },
      ],
      stream: false,
    });
  });

  it("joins multiple system messages and preserves provided max_tokens without inventing a cap", () => {
    const request = buildOpenRouterMessagesRequest({
      max_tokens: 128,
      messages: [
        { role: "system", content: "Primera instrucción." },
        { role: "system", content: "Segunda instrucción." },
        { role: "user", content: "Hola" },
      ],
    }, "vendor/model");

    expect(request.system).toBe("Primera instrucción.\n\nSegunda instrucción.");
    expect(request.max_tokens).toBe(128);
    expect(request.messages).toEqual([{ role: "user", content: "Hola" }]);

    const withoutOutputLimit = buildOpenRouterMessagesRequest({ messages: [{ role: "user", content: "Hola" }] }, "vendor/model");
    expect(withoutOutputLimit).not.toHaveProperty("max_tokens");
  });

  it("preserves a top-level system value and other request options", () => {
    const request = buildOpenRouterMessagesRequest({
      system: "Instrucción existente",
      temperature: 0,
      messages: [{ role: "system", content: "No duplicar" }, { role: "user", content: "ping" }],
    }, "vendor/model");

    expect(request.system).toBe("Instrucción existente");
    expect(request.temperature).toBe(0);
    expect(request.messages).toEqual([{ role: "user", content: "ping" }]);
  });

  it("extracts only text blocks from the Messages response and normalizes the internal result", () => {
    const response = {
      id: "msg_example",
      model: "vendor/model",
      content: [
        { type: "text", text: "Hola" },
        { type: "thinking", thinking: "razonamiento interno" },
        { type: "text", text: " ¿En qué puedo ayudarte?" },
        { type: "tool_use", name: "example" },
      ],
      usage: { input_tokens: 4, output_tokens: 8 },
    };

    expect(openRouterMessagesText(response)).toBe("Hola ¿En qué puedo ayudarte?");
    expect(normalizeOpenRouterMessagesResponse(response)).toEqual({
      ...response,
      choices: [{ message: { content: "Hola ¿En qué puedo ayudarte?" } }],
    });
  });

  it("returns an empty string when the response has no text blocks", () => {
    expect(openRouterMessagesText({ content: [{ type: "tool_use", name: "example" }] })).toBe("");
  });

  it("keeps system instructions and history in the Chat Completions messages array", () => {
    const request = buildOpenRouterChatCompletionsRequest({
      temperature: 0.5,
      messages: [
        { role: "system", content: "Instrucción del negocio." },
        { role: "user", content: "Hola" },
        { role: "assistant", content: "¡Hola!" },
      ],
    }, "vendor/chat-only");

    expect(request).toEqual({
      temperature: 0.5,
      model: "vendor/chat-only",
      messages: [
        { role: "system", content: "Instrucción del negocio." },
        { role: "user", content: "Hola" },
        { role: "assistant", content: "¡Hola!" },
      ],
      stream: false,
    });
  });

  it("detects explicit endpoint incompatibility but does not retry provider or account errors", () => {
    expect(isOpenRouterProtocolUnsupported(404, { error: { message: "No endpoints found that can handle the requested parameters" } })).toBe(true);
    expect(isOpenRouterProtocolUnsupported(400, { error: { message: "Messages endpoint is not supported by this model" } })).toBe(true);
    expect(isOpenRouterProtocolUnsupported(401, { error: { message: "Invalid API key" } })).toBe(false);
    expect(isOpenRouterProtocolUnsupported(429, { error: { message: "Rate limit exceeded" } })).toBe(false);
    expect(isOpenRouterProtocolUnsupported(400, { error: { message: "Invalid API key" } })).toBe(false);
  });
});
