export function isModelLimitError(status: number, result: any): boolean {
  if (status !== 429 && status !== 402) return false;
  const error = result?.error ?? {};
  const metadata = error?.metadata ?? {};
  const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
  if (!detail) return false;
  // Pago real de la cuenta: no avanzar (todos los modelos de pago fallarían igual).
  if (/insufficient credits|insufficient balance|account.{0,30}(?:credit|budget|quota|limit)|(?:credit|budget|quota|limit).{0,30}account|billing/.test(detail)) return false;
  // Cuota gratuita por modelo/día: sí avanzar al siguiente modelo gratuito.
  if (/free[-_ ]?models?[-_ ]?(?:per|limit|quota)|free.{0,40}(?:rate[ -]?limit|quota|usage limit|daily limit)|daily.{0,30}(?:free|model).{0,30}(?:limit|quota)|model.{0,40}(?:rate[ -]?limit|quota|usage limit)|(?:rate[ -]?limit|quota|usage limit).{0,40}model|payment required.{0,40}free|free.{0,40}payment required/.test(detail)) return true;
  if (status === 402) return false;
  return /model.{0,40}(?:rate[ -]?limit|quota|usage limit)|(?:rate[ -]?limit|quota|usage limit).{0,40}model|free[-_ ]models?[-_ ]per[-_ ](?:day|hour|minute)|free.{0,40}(?:rate[ -]?limit|quota|usage limit)|(?:rate[ -]?limit|quota|usage limit).{0,40}free|daily.{0,30}(?:free|model).{0,30}(?:limit|quota)/.test(detail);
}

export function shouldTryNextModel(status: number, result: any): boolean {
  return shouldTryNextModelMode(status, result, false);
}

/**
 * En la cadena automática de gratuitos manda OpenRouter: si un modelo
 * responde cualquier error propio (cuota, proveedor caído, modalidad,
 * parámetros que no acepta, respuesta vacía del proveedor, etc.) se
 * salta al siguiente de la lista fresca. Solo cortan los errores que
 * afectarían a todos los modelos por igual: API key inválida,
 * autenticación y bloqueos de cuenta/créditos. En modo manual se
 * mantiene la clasificación estricta anterior.
 */
export function shouldTryNextModelMode(status: number, result: any, automaticFreeChain: boolean): boolean {
  if (isModelLimitError(status, result)) return true;
  if (status === 402) {
    // 402 por presupuesto de tokens contra los créditos de la cuenta
    // («requires more credits, or fewer max_tokens… can only afford N»):
    // típico del router gratuito, que presupuesta la ventana completa.
    // Un modelo gratuito concreto sí responde, así que se salta a él.
    const error = result?.error ?? {};
    const metadata = error?.metadata ?? {};
    const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
    if (/max_tokens|can only afford|fewer max/.test(detail)) return true;
    // 402 sin detalle de cuota gratuita suele ser límite de gasto de la cuenta:
    // avanzar solo si el mensaje apunta a un modelo gratuito concreto.
    return /free/.test(detail) && !/insufficient credits|insufficient balance|account|billing/.test(detail);
  }
  if (status >= 500 && status < 600) return true;
  if (status === 404) {
    const error = result?.error ?? {};
    const metadata = error?.metadata ?? {};
    const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
    if (automaticFreeChain && !/invalid api key|invalid.{0,20}key|unauthorized|authentication|insufficient credits|billing/.test(detail)) return true;
    return detail.includes("no endpoints found") || detail.includes("no available") || detail.includes("not available") || detail.includes("provider routing") || detail.includes("can handle the requested parameters");
  }
  if (status === 429) {
    const error = result?.error ?? {};
    const metadata = error?.metadata ?? {};
    const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
    if (!detail) return true;
    // Cuenta o clave: ahí sí cortar, porque todos los modelos fallarían igual.
    if (/insufficient credits|insufficient balance|account.{0,30}(?:credit|budget|quota|limit)|(?:credit|budget|quota|limit).{0,30}account|billing|invalid api key|invalid.{0,20}key|unauthorized|authentication/.test(detail)) return false;
    // 429 genérico del proveedor ("Provider returned error", rate limit del
    // modelo, etc.): avanzar al siguiente modelo gratuito de la cadena.
    return true;
  }
  if (status === 400) {
    const error = result?.error ?? {};
    const metadata = error?.metadata ?? {};
    const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
    if (!detail) return automaticFreeChain;
    if (/invalid api key|invalid.{0,20}key|unauthorized|authentication|insufficient credits|billing|payment required/.test(detail)) return false;
    // Cadena automática: cualquier otro 400 es de este modelo concreto
    // (parámetros, modalidad, proveedor que lo rechaza, etc.), así que se
    // salta al siguiente gratuito en vez de cortar en el primero.
    if (automaticFreeChain) return true;
    return /toolcall|tools?\b|modalit|not supported|unsupported|does not support|only respond|requires a non-empty|no endpoints|not available|context length|maximum context|too many tokens|invalid.{0,30}(?:parameter|model)|model.{0,30}(?:not found|invalid|unavailable)/.test(detail);
  }
  if (automaticFreeChain && status >= 400 && status < 500) {
    const error = result?.error ?? {};
    const metadata = error?.metadata ?? {};
    const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
    if (/invalid api key|invalid.{0,20}key|unauthorized|authentication|insufficient credits|insufficient balance|account.{0,30}(?:credit|budget|quota|limit)|(?:credit|budget|quota|limit).{0,30}account|billing/.test(detail)) return false;
    return true;
  }
  return false;
}

/**
 * Espera antes de saltar al siguiente modelo tras un 429 en la cadena
 * automática. OpenRouter puede mandar `Retry-After` (segundos): se
 * respeta tal cual, con techo de 15 s para no quemar el presupuesto de
 * la función. Sin cabecera, 1 s entre modelos: saltar en ráfaga golpea
 * el límite por minuto de la cuenta gratuita y ningún modelo alcanza a
 * responder. Solo aplica a 429 en modo automático; cualquier otro fallo
 * salta al instante al siguiente modelo de la lista fresca.
 */
export function modelHopDelayMs(status: number, retryAfter: string | null, automaticFreeChain: boolean): number {
  if (!automaticFreeChain || status !== 429) return 0;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 15000);
  return 1000;
}
