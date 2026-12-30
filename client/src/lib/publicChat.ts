const configuredOrigin = typeof import.meta.env.VITE_PUBLIC_CHAT_ORIGIN === "string"
  ? import.meta.env.VITE_PUBLIC_CHAT_ORIGIN.trim()
  : "";

function validOrigin(value: string) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function getPublicChatOrigin() {
  return validOrigin(configuredOrigin) || window.location.origin;
}

export function getPublicChatUrl(path: string) {
  return new URL(path, `${getPublicChatOrigin()}/`).toString();
}
