export const NATIVE_AGENT_HOST = "com.flashcreator.agent";

export function requestNativeAgent(type, payload = {}, { timeoutMs = 30_000 } = {}) {
  if (typeof type !== "string" || !/^[a-z.]{3,60}$/.test(type)) {
    return Promise.reject(new TypeError("La operación del agente no es válida."));
  }
  if (!globalThis.chrome?.runtime?.connectNative) {
    return Promise.reject(new Error("Chrome no ofrece Native Messaging en este contexto."));
  }

  return new Promise((resolve, reject) => {
    let port;
    try {
      port = chrome.runtime.connectNative(NATIVE_AGENT_HOST);
    } catch {
      reject(new Error("No se pudo iniciar el host local de Flash Creator."));
      return;
    }

    const id = crypto.randomUUID();
    let settled = false;
    const timer = setTimeout(() => finish(new Error("El host local no respondió a tiempo.")), timeoutMs);

    function finish(error, response) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      port.onMessage.removeListener(onMessage);
      port.onDisconnect.removeListener(onDisconnect);
      try { port.disconnect(); } catch {}
      if (error) reject(error);
      else if (response?.ok) resolve(response);
      else reject(new Error(response?.error?.message || "El host local rechazó la solicitud."));
    }

    function onMessage(response) {
      if (response?.id !== id) return;
      finish(null, response);
    }

    function onDisconnect() {
      const detail = chrome.runtime.lastError?.message;
      finish(new Error(detail
        ? `No está instalado o configurado el host local de Flash Creator: ${detail}`
        : "El host local cerró la conexión antes de responder."));
    }

    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(onDisconnect);
    try {
      port.postMessage({ id, type, ...payload });
    } catch {
      finish(new Error("No se pudo enviar la solicitud al host local."));
    }
  });
}
