import { describe, expect, it } from "vitest";
import { isTextOnlyChatModel, openRouterTextChatModelsUrl } from "./openrouterModels.js";

describe("OpenRouter text chat model filtering", () => {
  it("requests only text output models that expose the chat completions endpoint", () => {
    const url = new URL(openRouterTextChatModelsUrl());
    expect(url.origin).toBe("https://openrouter.ai");
    expect(url.pathname).toBe("/api/v1/models");
    expect(url.searchParams.get("output_modalities")).toBe("text");
    expect(url.searchParams.get("endpoints")).toBe("/api/v1/chat/completions");
  });

  it("allows a model whose only output modality is text", () => {
    expect(isTextOnlyChatModel({ id: "openai/gpt-4o-mini", architecture: { output_modalities: ["text"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(true);
  });

  it("rejects audio-capable models even when they also advertise text output", () => {
    expect(isTextOnlyChatModel({ id: "google/lyria-3-clip-preview", architecture: { output_modalities: ["text", "audio"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(false);
  });

  it("rejects models without explicit text-only output metadata", () => {
    expect(isTextOnlyChatModel({ id: "unknown/model", endpoints: ["/api/v1/chat/completions"] })).toBe(false);
    expect(isTextOnlyChatModel({ id: "image/model", architecture: { output_modalities: ["image"] }, endpoints: ["/api/v1/chat/completions"] })).toBe(false);
  });

  it("rejects text-only models that do not serve Chat Completions", () => {
    expect(isTextOnlyChatModel({ id: "text/model", architecture: { output_modalities: ["text"] }, endpoints: ["/api/v1/audio/speech"] })).toBe(false);
  });
});
