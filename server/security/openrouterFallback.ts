export function isModelLimitError(status: number, result: any): boolean {
  if (status !== 429) return false;
  const error = result?.error ?? {};
  const metadata = error?.metadata ?? {};
  const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
  if (!detail) return false;
  if (/insufficient credits|account.{0,30}(?:credit|budget|quota|limit)|(?:credit|budget|quota|limit).{0,30}account|billing|payment required/.test(detail)) return false;
  return /model.{0,40}(?:rate[ -]?limit|quota|usage limit)|(?:rate[ -]?limit|quota|usage limit).{0,40}model|free[-_ ]models?[-_ ]per[-_ ](?:day|hour|minute)|free.{0,40}(?:rate[ -]?limit|quota|usage limit)|(?:rate[ -]?limit|quota|usage limit).{0,40}free|daily.{0,30}(?:free|model).{0,30}(?:limit|quota)/.test(detail);
}

export function shouldTryNextModel(status: number, result: any): boolean {
  if (isModelLimitError(status, result)) return true;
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
    if (/insufficient credits|account.{0,30}(?:credit|budget|quota|limit)|(?:credit|budget|quota|limit).{0,30}account|billing|payment required|invalid api key|invalid.{0,20}key|unauthorized|authentication/.test(detail)) return false;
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
