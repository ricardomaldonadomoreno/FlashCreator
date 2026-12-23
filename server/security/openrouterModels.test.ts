import { describe, expect, it } from "vitest";
import { isTextOnlyChatModel, openRouterTextChatModelsUrl } from "./openrouterModels.js";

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
});
