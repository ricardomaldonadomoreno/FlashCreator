import { afterEach, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { decryptSecret, encryptSecret } from "./crypto";
import { canAdvanceStatus, hashVerifyToken, isWithinCustomerCareWindow, verifyMetaSignature, verifyWebhookToken } from "./meta";

afterEach(() => { delete process.env.WAASSIST_ENCRYPTION_KEY; });

describe("WA Assist security primitives", () => {
  it("encrypts secrets with authenticated encryption and decrypts them", () => {
    process.env.WAASSIST_ENCRYPTION_KEY = "11".repeat(32);
    const encrypted = encryptSecret("meta-token-private");
    expect(encrypted).not.toContain("meta-token-private");
    expect(decryptSecret(encrypted)).toBe("meta-token-private");
  });

  it("rejects ciphertext tampering", () => {
    process.env.WAASSIST_ENCRYPTION_KEY = "22".repeat(32);
    const encrypted = encryptSecret("secret-value");
    const parts = encrypted.split(".");
    parts[3] = `${parts[3].slice(0, -1)}A`;
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });

  it("validates Meta HMAC over the exact raw request bytes", () => {
    const body = Buffer.from('{"object":"whatsapp_business_account"}');
    const signature = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, signature, "app-secret")).toBe(true);
    expect(verifyMetaSignature(body, signature, "wrong-secret")).toBe(false);
    expect(verifyMetaSignature(body, undefined, "app-secret")).toBe(false);
  });

  it("stores only a hash of the webhook verify token and compares it", () => {
    const hash = hashVerifyToken("a-long-verification-token");
    expect(hash).not.toContain("a-long-verification-token");
    expect(verifyWebhookToken("a-long-verification-token", hash)).toBe(true);
    expect(verifyWebhookToken("wrong", hash)).toBe(false);
  });

  it("never regresses delivery states or overwrites failed", () => {
    expect(canAdvanceStatus("sent", "delivered")).toBe(true);
    expect(canAdvanceStatus("delivered", "read")).toBe(true);
    expect(canAdvanceStatus("read", "sent")).toBe(false);
    expect(canAdvanceStatus("delivered", "failed")).toBe(false);
    expect(canAdvanceStatus("failed", "delivered")).toBe(false);
    expect(canAdvanceStatus("sent", "failed")).toBe(true);
  });

  it("allows free-form messages only within the previous 24 hours", () => {
    const now = Date.parse("2026-12-17T12:00:00.000Z");
    expect(isWithinCustomerCareWindow("2026-12-17T00:00:00.000Z", now)).toBe(true);
    expect(isWithinCustomerCareWindow("2026-12-16T11:59:59.000Z", now)).toBe(false);
    expect(isWithinCustomerCareWindow("2026-12-17T13:00:00.000Z", now)).toBe(false);
    expect(isWithinCustomerCareWindow(null, now)).toBe(false);
  });
});
