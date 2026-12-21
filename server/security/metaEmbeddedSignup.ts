export type MetaSignupSession = { phoneNumberId: string; wabaId: string };

export function parseMetaSignupSession(value: unknown): MetaSignupSession | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  const phoneNumberId = typeof data.phone_number_id === "string" ? data.phone_number_id : "";
  const accountIds = Array.isArray(data.messaging_account_ids) ? data.messaging_account_ids : [];
  const wabaId = typeof accountIds[0] === "string" ? accountIds[0] : typeof data.waba_id === "string" ? data.waba_id : "";
  if (!/^\d{1,32}$/.test(phoneNumberId) || !/^\d{1,32}$/.test(wabaId)) return null;
  return { phoneNumberId, wabaId };
}

export function isMetaFacebookOrigin(origin: string): boolean {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === "facebook.com" || hostname.endsWith(".facebook.com");
  } catch {
    return false;
  }
}
