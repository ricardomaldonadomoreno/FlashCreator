import { describe, expect, it } from "vitest";
import { isModelLimitError, modelHopDelayMs, shouldTryNextModel, shouldTryNextModelMode } from "./openrouterFallback.js";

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

  it("tries the next model on routing 404, generic provider 429, and 5xx", () => {
    expect(shouldTryNextModel(404, { error: { message: "No endpoints found that can handle the requested parameters. To learn more about provider routing, visit: https://openrouter.ai/docs/guides/routing/provider-selection" } })).toBe(true);
    expect(shouldTryNextModel(429, { error: { message: "Provider returned error" } })).toBe(true);
    expect(shouldTryNextModel(429, { error: { message: "Rate limit exceeded for this model" } })).toBe(true);
    expect(shouldTryNextModel(503, { error: { message: "Service unavailable" } })).toBe(true);
  });

  it("does not advance on account, billing, credential, or bad-request errors", () => {
    expect(shouldTryNextModel(429, { error: { message: "Insufficient credits" } })).toBe(false);
    expect(shouldTryNextModel(429, { error: { message: "Account quota limit exceeded" } })).toBe(false);
    expect(shouldTryNextModel(400, { error: { message: "Invalid request" } })).toBe(false);
    expect(shouldTryNextModel(401, { error: { message: "Invalid API key" } })).toBe(false);
    expect(shouldTryNextModel(404, { error: { message: "Resource not found" } })).toBe(false);
  });

  it("tries the next model when a specific model rejects the request shape", () => {
    expect(shouldTryNextModel(400, { error: { message: "The toolcall model requires a non-empty 'tools' array; it can only respond with a tool choice" } })).toBe(true);
    expect(shouldTryNextModel(400, { error: { message: "This model does not support temperature" } })).toBe(true);
  });

  it("advances on free-model daily quota errors (402/429) but not on real billing blocks", () => {
    expect(isModelLimitError(402, { error: { message: "Daily free model quota exceeded" } })).toBe(true);
    expect(isModelLimitError(402, { error: { message: "Free model limit reached for this model today" } })).toBe(true);
    expect(isModelLimitError(429, { error: { message: "Free models per day limit exceeded" } })).toBe(true);
    expect(shouldTryNextModel(402, { error: { message: "Payment required: daily free limit for this model" } })).toBe(true);
    expect(shouldTryNextModel(402, { error: { message: "Insufficient credits" } })).toBe(false);
    expect(isModelLimitError(402, { error: { message: "Insufficient credits" } })).toBe(false);
    expect(isModelLimitError(402, { error: { message: "Account billing limit exceeded" } })).toBe(false);
  });

  it("advances past the free router credit-budget error to a concrete free model", () => {
    // Error real del router gratuito en cuentas sin créditos: presupuesta
    // la ventana completa (256000 tokens) contra el saldo disponible.
    const routerError = { error: { message: "This request requires more credits, or fewer max_tokens. You requested up to 256000 tokens, but can only afford 5002. To increase, visit https://openrouter.ai/settings/credits and upgrade to a paid account" } };
    expect(shouldTryNextModel(402, routerError)).toBe(true);
  });

  it("in automatic free chain mode advances on any model-owned error, but manual mode keeps the strict classification", () => {
    // 400 genérico de un modelo concreto: en automático se salta al
    // siguiente gratuito fresco; en manual se mantiene el corte estricto.
    expect(shouldTryNextModelMode(400, { error: { message: "Provider returned error" } }, true)).toBe(true);
    expect(shouldTryNextModelMode(400, { error: { message: "Provider returned error" } }, false)).toBe(false);
    expect(shouldTryNextModelMode(400, { error: {} }, true)).toBe(true);
    expect(shouldTryNextModelMode(400, { error: {} }, false)).toBe(false);
    expect(shouldTryNextModelMode(404, { error: { message: "Model unavailable right now" } }, true)).toBe(true);
    expect(shouldTryNextModelMode(404, { error: { message: "Model unavailable right now" } }, false)).toBe(false);
    expect(shouldTryNextModelMode(422, { error: { message: "Unprocessable entity for this model" } }, true)).toBe(true);
    // Lo que afecta a todos los modelos por igual sí corta en ambos modos.
    expect(shouldTryNextModelMode(400, { error: { message: "Invalid API key" } }, true)).toBe(false);
    expect(shouldTryNextModelMode(401, { error: { message: "Unauthorized" } }, true)).toBe(false);
    expect(shouldTryNextModelMode(429, { error: { message: "Insufficient credits" } }, true)).toBe(false);
    expect(shouldTryNextModelMode(429, { error: { message: "Account quota limit exceeded" } }, true)).toBe(false);
  });

  it("spaces the hop to the next free model only after a 429 in automatic mode", () => {
    // Sin Retry-After: 1 s para no entrar en ráfaga contra el límite por
    // minuto de la cuenta gratuita.
    expect(modelHopDelayMs(429, null, true)).toBe(1000);
    // Con Retry-After: se respeta, con techo de 15 s.
    expect(modelHopDelayMs(429, "3", true)).toBe(3000);
    expect(modelHopDelayMs(429, "120", true)).toBe(15000);
    // Otros errores saltan al instante; en manual nunca se espera.
    expect(modelHopDelayMs(500, "3", true)).toBe(0);
    expect(modelHopDelayMs(400, null, true)).toBe(0);
    expect(modelHopDelayMs(429, "3", false)).toBe(0);
  });
});
