import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { isPublicIpAddress } from "./openaiCompatible.js";

const MAX_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;
const blockedHostSuffixes = [".localhost", ".local", ".internal", ".test"];

type DownloadedPage = { status: number; headers: Record<string, string | string[] | undefined>; body: Buffer };

export function validatePublicWebPageUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Pega un enlace web válido que comience con https://."); }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || isIP(hostname) || hostname === "localhost" || blockedHostSuffixes.some(suffix => hostname.endsWith(suffix))) {
    throw new Error("Solo se pueden leer enlaces HTTPS públicos, sin credenciales ni puertos especiales.");
  }
  return url;
}

async function download(url: URL): Promise<DownloadedPage> {
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicIpAddress(address))) {
    throw new Error("El enlace debe resolver únicamente a direcciones públicas.");
  }
  const pinned = addresses[0];
  return new Promise((resolve, reject) => {
    const request = httpsRequest(url, {
      method: "GET",
      headers: { Accept: "text/html,text/plain;q=0.9", "User-Agent": "WA-Assist-KnowledgeImporter/1.0" },
      lookup: ((_hostname: string, options: any, callback: any) => {
        if (options?.all) callback(null, [pinned]);
        else callback(null, pinned.address, pinned.family);
      }) as any,
      timeout: 10_000,
    }, response => {
      const chunks: Buffer[] = [];
      let size = 0;
      const headers = response.headers as Record<string, string | string[] | undefined>;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.from(chunk);
        size += buffer.length;
        if (size > MAX_BYTES) {
          request.destroy(new Error("La página supera el límite de tamaño permitido (1 MB)."));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => resolve({ status: response.statusCode ?? 502, headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new Error("La página tardó demasiado en responder.")));
    request.on("error", reject);
    request.end();
  });
}

export async function readPublicWebPage(value: string): Promise<{ url: string; text: string }> {
  const page = await fetchReadablePage(value);
  return { url: page.url, text: page.text };
}

async function fetchReadablePage(value: string): Promise<{ url: string; text: string; html: string }> {
  let current = validatePublicWebPageUrl(value);
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
    const response = await download(current);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      if (typeof location !== "string" || redirect === MAX_REDIRECTS) throw new Error("La página redirigió demasiadas veces o no proporcionó un destino válido.");
      current = validatePublicWebPageUrl(new URL(location, current).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`No se pudo leer el enlace (HTTP ${response.status}).`);
    const contentType = String(response.headers["content-type"] ?? "").toLowerCase();
    if (!contentType.includes("text/html") && !contentType.includes("text/plain")) throw new Error("El enlace no contiene una página HTML o texto legible.");
    const html = response.body.toString("utf8");
    return { url: current.toString(), text: extractReadableText(html, contentType), html };
  }
  throw new Error("No se pudo leer el enlace.");
}

const NON_PAGE_SUFFIXES = /\.(png|jpe?g|gif|svg|webp|ico|css|js|pdf|zip|mp[34]|mov)(\?.*)?$/i;

export function extractInternalLinks(content: string, baseUrl: string): string[] {
  let base: URL;
  try { base = new URL(baseUrl); } catch { return []; }
  const seen = new Set<string>();
  const links: string[] = [];
  const pattern = /href\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    const rawHref = decodeEntities(match[1]).trim();
    if (!rawHref || rawHref.startsWith("#") || /^(javascript|mailto|tel|data):/i.test(rawHref)) continue;
    let resolved: URL;
    try { resolved = new URL(rawHref, base); } catch { continue; }
    resolved.hash = "";
    if (resolved.hostname.toLowerCase() !== base.hostname.toLowerCase()) continue;
    if (NON_PAGE_SUFFIXES.test(resolved.pathname)) continue;
    if (resolved.pathname.includes("/_/") || /\/(login|signin|sign-in|accounts?|logout)(\/|$)/i.test(resolved.pathname)) continue;
    let validated: URL;
    try { validated = validatePublicWebPageUrl(resolved.toString()); } catch { continue; }
    const href = validated.toString();
    if (seen.has(href)) continue;
    seen.add(href);
    links.push(href);
  }
  return links;
}

function subpagePriority(url: string, baseUrl: string): number {
  let score = 0;
  try {
    const path = decodeURIComponent(new URL(url).pathname).toLowerCase();
    const basePath = decodeURIComponent(new URL(baseUrl).pathname).toLowerCase().replace(/\/$/, "");
    const extra = basePath && path.startsWith(basePath) ? path.slice(basePath.length) : path;
    const segments = extra.split("/").filter(Boolean);
    score += segments.length * 3;
    if (/(curso|product|producto|tienda|shop|catalog|cat[aá]logo|servicio|programa|clase|precio|price|comprar|buy|plan|membres)/.test(extra)) score += 10;
    if (/(contact|about|acerca|inicio|home|blog|politica|privacy|terminos|faq|pregunta)/.test(extra)) score -= 4;
    if (segments.length === 0) score -= 20;
  } catch { score -= 20; }
  return score;
}

export async function readPublicWebPageWithSubpages(value: string, options: { maxSubpages?: number; maxChars?: number } = {}): Promise<{ url: string; text: string; subpagesVisited: string[] }> {
  const maxSubpages = Math.min(6, Math.max(0, options.maxSubpages ?? 4));
  const maxChars = options.maxChars ?? 18_000;
  const first = await fetchReadablePage(value);
  const parts = [first.text];
  const subpagesVisited: string[] = [];
  if (maxSubpages > 0) {
    const candidates = extractInternalLinks(first.html, first.url)
      .filter(link => link !== first.url)
      .map((link, index) => ({ link, index, score: subpagePriority(link, first.url) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, maxSubpages)
      .map(entry => entry.link);
    for (const link of candidates) {
      if (parts.join("\n\n").length >= maxChars) break;
      try {
        const sub = await fetchReadablePage(link);
        if (sub.text.trim().length < 80) continue;
        subpagesVisited.push(sub.url);
        parts.push(`--- Página: ${sub.url} ---\n${sub.text}`);
      } catch { /* una subpágina ilegible no invalida la página principal */ }
    }
  }
  return { url: first.url, text: parts.join("\n\n").slice(0, maxChars), subpagesVisited };
}

export function extractReadableText(content: string, contentType = "text/html"): string {
  if (contentType.includes("text/plain")) return decodeEntities(content).replace(/\s+/g, " ").trim();
  const title = content.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "";
  const description = content.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i)?.[1] ??
    content.match(/<meta\b[^>]*content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i)?.[1] ?? "";
  const body = content
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities([title, description, body].filter(Boolean).join("\n")).replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const hex = entity[1]?.toLowerCase() === "x";
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      try { return String.fromCodePoint(code); } catch { return match; }
    }
    return named[entity.toLowerCase()] ?? match;
  });
}
