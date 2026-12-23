export function isModelLimitError(status: number, result: any): boolean {
  if (status !== 429) return false;
  const error = result?.error ?? {};
  const metadata = error?.metadata ?? {};
  const detail = [error?.message, metadata?.raw, metadata?.provider_message, metadata?.error].filter(value => typeof value === "string").join(" ").toLowerCase();
  if (!detail) return false;
  if (/insufficient credits|account.{0,30}(?:credit|budget|quota|limit)|(?:credit|budget|quota|limit).{0,30}account|billing|payment required/.test(detail)) return false;
  return /model.{0,40}(?:rate[ -]?limit|quota|usage limit)|(?:rate[ -]?limit|quota|usage limit).{0,40}model|free[-_ ]models?[-_ ]per[-_ ](?:day|hour|minute)|free.{0,40}(?:rate[ -]?limit|quota|usage limit)|(?:rate[ -]?limit|quota|usage limit).{0,40}free|daily.{0,30}(?:free|model).{0,30}(?:limit|quota)/.test(detail);
}
