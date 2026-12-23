import { describe, expect, it } from "vitest";
import { isModelLimitError } from "./openrouterFallback.js";

describe("OpenRouter automatic model fallback", () => {
  it("falls back for model rate limits and free-model quotas", () => {
    expect(isModelLimitError(429, { error: { message: "Rate limit exceeded for this model" } })).toBe(true);
    expect(isModelLimitError(429, { error: { message: "Daily free model quota exceeded" } })).toBe(true);
    expect(isModelLimitError(429, { error: { metadata: { raw: "Rate limit exceeded: free-models-per-day" } } })).toBe(true);
  });

  it("does not fall back on insufficient account credits or account-wide limits", () => {
    expect(isModelLimitError(429, { error: { message: "Account quota limit exceeded" } })).toBe(false);
    expect(isModelLimitError(429, { error: { message: "Insufficient credits" } })).toBe(false);
    expect(isModelLimitError(429, { error: { message: "Rate limit exceeded for this API key" } })).toBe(false);
    expect(isModelLimitError(429, { error: { message: "Too many requests" } })).toBe(false);
    expect(isModelLimitError(402, { error: { message: "Rate limit exceeded" } })).toBe(false);
  });

  it("does not fall back on invalid requests, credentials, or ambiguous errors", () => {
    expect(isModelLimitError(400, { error: { message: "Invalid request" } })).toBe(false);
    expect(isModelLimitError(401, { error: { message: "Invalid API key" } })).toBe(false);
    expect(isModelLimitError(429, { error: { message: "Request failed" } })).toBe(false);
  });
});
