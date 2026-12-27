import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { isPublicIpAddress } from "./openaiCompatible.js";

const MAX_BYTES = 1_000_000;
const MAX_FILES = 6;
const MAX_TOTAL_CHARS = 24_000;
const ALLOWED_HOSTS = new Set(["github.com", "raw.githubusercontent.com", "api.github.com"]);
const TEXT_SUFFIXES = /\.(md|markdown|txt)$/i;
const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;

export type GithubRepoRef = { owner: string; repo: string; ref: string; path: string };
export type GithubTextFile = { path: string; text: string };

function pinnedRequest(url: URL, headers: Record<string, string>): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }> {
  return (async () => {
    const addresses = await lookup(url.hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(({ address }) => !isPublicIpAddress(address))) {
      throw new Error("El enlace de GitHub debe resolver únicamente a direcciones públicas.");
    }
    const pinned = addresses[0];
    return new Promise((resolve, reject) => {
      const request = httpsRequest(url, {
        method: "GET",
        headers: { "User-Agent": "WA-Assist-KnowledgeImporter/1.0", Accept: headers.Accept ?? "text/plain;q=0.9", ...headers },
        lookup: ((_hostname: string, options: any, callback: any) => {
          if (options?.all) callback(null, [pinned]);
          else callback(null, pinned.address, pinned.family);
        }) as any,
        timeout: 10_000,
      }, response => {
        const chunks: Buffer[] = [];
        const responseHeaders = response.headers as Record<string, string | string[] | undefined>;
        response.on("data", (chunk: Buffer | string) => {
          const buffer = Buffer.from(chunk);
          if (Buffer.concat(chunks).length + buffer.length > MAX_BYTES) {
            request.destroy(new Error("El archivo de GitHub supera el límite de tamaño permitido (1 MB)."));
            return;
          }
          chunks.push(buffer);
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 502, headers: responseHeaders, body: Buffer.concat(chunks) }));
        response.on("error", reject);
      });
      request.on("timeout", () => request.destroy(new Error("GitHub tardó demasiado en responder.")));
      request.on("error", reject);
      request.end();
    });
  })();
}

/** Acepta: repo, blob, raw, árbol/carpeta, README y api.github.com contents. Solo hosts públicos de GitHub. */
export function parseGithubUrl(value: string): GithubRepoRef {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error("Pega un enlace válido de GitHub (github.com)."); }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || isIP(hostname) || !ALLOWED_HOSTS.has(hostname)) {
    throw new Error("Solo se pueden leer repositorios públicos de github.com (sin credenciales ni puertos especiales).");
  }
  const segments = url.pathname.split("/").filter(Boolean).map(segment => decodeURIComponent(segment));

  if (hostname === "api.github.com") {
    // /repos/{owner}/{repo}/contents/{path}?ref=
    if (segments[0] !== "repos" || !segments[1] || !segments[2] || segments[3] !== "contents" || !segments[4]) {
      throw new Error("Usa la URL de un archivo o carpeta del repositorio en github.com.");
    }
    const [owner, repo] = [segments[1], segments[2]];
    assertRepoParts(owner, repo);
    return { owner, repo, ref: url.searchParams.get("ref") || "HEAD", path: segments.slice(4).join("/") };
  }
  if (hostname === "raw.githubusercontent.com") {
    if (segments.length < 4) throw new Error("Usa la URL completa de un archivo raw de GitHub.");
    const [owner, repo, ref, ...rest] = segments;
    assertRepoParts(owner, repo);
    if (!ref || !rest.length) throw new Error("Usa la URL completa de un archivo raw de GitHub.");
    return { owner, repo, ref, path: rest.join("/") };
  }
  if (segments.length < 2) throw new Error("Usa la URL de un repositorio, archivo o carpeta en github.com.");
  const [owner, repo, ...rest] = segments;
  assertRepoParts(owner, repo);
  if (!rest.length) return { owner, repo, ref: "HEAD", path: "README.md" };
  if (rest[0] === "blob" || rest[0] === "tree") {
    if (rest.length < 3) throw new Error("Usa la URL de un archivo o carpeta dentro del repositorio.");
    return { owner, repo, ref: rest[1], path: rest.slice(2).join("/") };
  }
  if (rest[0] === "raw") {
    if (rest.length < 3) throw new Error("Usa la URL completa de un archivo raw de GitHub.");
    return { owner, repo, ref: rest[1], path: rest.slice(2).join("/") };
  }
  if (rest[0] === "resolve") {
    if (rest.length < 3) throw new Error("Usa la URL de un archivo dentro del repositorio.");
    return { owner, repo, ref: rest[1], path: rest.slice(2).join("/") };
  }
  throw new Error("Usa la URL de un repositorio, archivo o carpeta en github.com.");
}

function assertRepoParts(owner: string, repo: string) {
  if (!NAME_PATTERN.test(owner) || !NAME_PATTERN.test(repo) || owner === "." || owner === ".." || repo === "." || repo === "..") {
    throw new Error("El enlace de GitHub no tiene un propietario/repositorio válido.");
  }
}

export function isGithubTextPath(path: string): boolean {
  return TEXT_SUFFIXES.test(path);
}

function assertSafeRepoPath(path: string) {
  const segments = path.split("/").filter(Boolean);
  if (!segments.length || segments.some(segment => segment === "." || segment === ".." || segment.includes("\\"))) {
    throw new Error("La ruta dentro del repositorio no es válida.");
  }
  return segments.join("/");
}

async function fetchGithubJson(url: URL): Promise<any> {
  const response = await pinnedRequest(url, { Accept: "application/vnd.github+json" });
  if (response.status === 404) throw new Error("No se encontró ese archivo o carpeta en GitHub. Revisa que el repo sea público y que la ruta exista.");
  if (response.status === 403) throw new Error("GitHub limitó la lectura pública (403). Inténtalo de nuevo en unos minutos.");
  if (response.status < 200 || response.status >= 300) throw new Error(`No se pudo leer GitHub (HTTP ${response.status}).`);
  try { return JSON.parse(response.body.toString("utf8")); } catch { throw new Error("GitHub no devolvió una respuesta válida."); }
}

async function fetchRawText(owner: string, repo: string, ref: string, path: string): Promise<string> {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const url = new URL(`https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/${encodedPath}`);
  const response = await pinnedRequest(url, { Accept: "text/plain;q=0.9" });
  if (response.status === 404) throw new Error(`No se encontró “${path}” en GitHub.`);
  if (response.status < 200 || response.status >= 300) throw new Error(`No se pudo leer “${path}” de GitHub (HTTP ${response.status}).`);
  return response.body.toString("utf8");
}

export async function readGithubTextFiles(value: string, options: { maxFiles?: number; maxChars?: number } = {}): Promise<{ sourceUrl: string; files: GithubTextFile[]; text: string }> {
  const maxFiles = Math.min(MAX_FILES, Math.max(1, options.maxFiles ?? MAX_FILES));
  const maxChars = options.maxChars ?? MAX_TOTAL_CHARS;
  const refInfo = parseGithubUrl(value);
  const path = assertSafeRepoPath(refInfo.path);
  const apiBase = `https://api.github.com/repos/${encodeURIComponent(refInfo.owner)}/${encodeURIComponent(refInfo.repo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(refInfo.ref)}`;
  const listing = await fetchGithubJson(new URL(apiBase));

  const files: GithubTextFile[] = [];
  const pushFile = async (filePath: string) => {
    if (files.length >= maxFiles) return;
    if (!isGithubTextPath(filePath)) return;
    const safePath = assertSafeRepoPath(filePath);
    const text = await fetchRawText(refInfo.owner, refInfo.repo, refInfo.ref, safePath);
    if (text.trim()) files.push({ path: safePath, text: text.slice(0, maxChars) });
  };

  if (Array.isArray(listing)) {
    const entries = listing.filter((entry: any) => entry?.type === "file" && typeof entry.path === "string" && isGithubTextPath(entry.path));
    entries.sort((a: any, b: any) => {
      const rank = (entryPath: string) => /^readme(\.(md|markdown|txt))?$/i.test(entryPath.split("/").pop() ?? "") ? 0 : 1;
      return rank(a.path) - rank(b.path) || a.path.localeCompare(b.path);
    });
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (files.reduce((sum, file) => sum + file.text.length, 0) >= maxChars) break;
      await pushFile(entry.path);
    }
  } else if (listing && typeof listing === "object" && listing.type === "file" && typeof listing.path === "string") {
    if (!isGithubTextPath(listing.path)) throw new Error("Ese archivo no es de texto legible (.md, .markdown o .txt).");
    await pushFile(listing.path);
  } else {
    throw new Error("Esa ruta de GitHub no es un archivo ni una carpeta legible.");
  }

  if (!files.length) throw new Error("No encontré archivos .md/.txt legibles en esa ruta de GitHub.");
  const text = files.map(file => `--- Archivo: ${file.path} ---\n${file.text}`).join("\n\n").slice(0, maxChars);
  return { sourceUrl: `https://github.com/${refInfo.owner}/${refInfo.repo}`, files: files.map(file => ({ path: file.path, text: file.text.slice(0, 20000) })), text };
}

export function isGithubUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && ["github.com", "raw.githubusercontent.com", "api.github.com"].includes(url.hostname.toLowerCase());
  } catch { return false; }
}
