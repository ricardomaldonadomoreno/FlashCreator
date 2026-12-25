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
    if (!detail) return false;
    if (/invalid api key|invalid.{0,20}key|unauthorized|authentication|insufficient credits|billing|payment required/.test(detail)) return false;
    return /toolcall|tools?\b|modalit|not supported|unsupported|does not support|only respond|requires a non-empty|no endpoints|not available|context length|maximum context|too many tokens|invalid.{0,30}(?:parameter|model)|model.{0,30}(?:not found|invalid|unavailable)/.test(detail);
  }
  return false;
}
