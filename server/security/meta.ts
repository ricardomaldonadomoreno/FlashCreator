import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type DeliveryStatus = "pending" | "sent" | "delivered" | "read" | "played" | "failed" | "received";
const STATUS_RANK: Record<DeliveryStatus, number> = {
  pending: -1, sent: 0, delivered: 1, read: 2, played: 3, failed: 4, received: 5,
};

function constantTimeHexEqual(expected: string, actual: string): boolean {
  if (!/^[0-9a-f]+$/i.test(expected) || !/^[0-9a-f]+$/i.test(actual)) return false;
  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(actual, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

export function verifyMetaSignature(rawBody: Buffer, signatureHeader: string | undefined, appSecret: string): boolean {
  const prefix = "sha256=";
  if (!signatureHeader?.startsWith(prefix) || !appSecret) return false;
  const digest = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  return constantTimeHexEqual(digest, signatureHeader.slice(prefix.length));
}

export function hashVerifyToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyWebhookToken(candidate: string, storedHash: string): boolean {
  return constantTimeHexEqual(hashVerifyToken(candidate), storedHash);
}

export function canAdvanceStatus(current: DeliveryStatus, next: DeliveryStatus): boolean {
  if (current === "failed" || current === "played" || current === "received") return false;
  if (!(current in STATUS_RANK) || !(next in STATUS_RANK)) return false;
  if (next === "failed") return current === "pending" || current === "sent";
  return STATUS_RANK[next] > STATUS_RANK[current];
}

export function isWithinCustomerCareWindow(lastInboundAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastInboundAt) return false;
  const timestamp = Date.parse(lastInboundAt);
  const age = now - timestamp;
  return Number.isFinite(timestamp) && age >= 0 && age < 24 * 60 * 60 * 1000;
}
