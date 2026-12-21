import { describe, expect, it } from "vitest";
import { isPublicIpAddress, validateOpenAICompatibleEndpoint } from "./openaiCompatible.js";

describe("custom OpenAI-compatible endpoint", () => {
  it("accepts a public HTTPS Chat Completions URL", () => {
    expect(validateOpenAICompatibleEndpoint("https://api.example.ai/v1/chat/completions")).toBe("https://api.example.ai/v1/chat/completions");
  });

  it.each([
    "http://api.example.ai/v1/chat/completions",
    "https://127.0.0.1/v1/chat/completions",
    "https://localhost/v1/chat/completions",
    "https://api.example.ai/v1/chat/completions?key=secret",
    "https://user:pass@api.example.ai/v1/chat/completions",
    "https://api.example.ai/v1/models",
  ])("rejects an unsafe or incompatible endpoint: %s", endpoint => {
    expect(() => validateOpenAICompatibleEndpoint(endpoint)).toThrow();
  });

  it("allows global addresses and rejects private, loopback and link-local addresses", () => {
    expect(isPublicIpAddress("8.8.8.8")).toBe(true);
    expect(isPublicIpAddress("2606:4700:4700::1111")).toBe(true);
    expect(isPublicIpAddress("10.0.0.5")).toBe(false);
    expect(isPublicIpAddress("127.0.0.1")).toBe(false);
    expect(isPublicIpAddress("169.254.169.254")).toBe(false);
    expect(isPublicIpAddress("::1")).toBe(false);
    expect(isPublicIpAddress("fc00::1")).toBe(false);
  });
});
