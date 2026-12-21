import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

const blockedAddresses = { ipv4: new BlockList(), ipv6: new BlockList() };
for (const [network, prefix, family] of [
  ["0.0.0.0", 8, "ipv4"], ["10.0.0.0", 8, "ipv4"], ["100.64.0.0", 10, "ipv4"],
  ["127.0.0.0", 8, "ipv4"], ["169.254.0.0", 16, "ipv4"], ["172.16.0.0", 12, "ipv4"],
  ["192.0.0.0", 24, "ipv4"], ["192.0.2.0", 24, "ipv4"], ["192.88.99.0", 24, "ipv4"],
  ["192.168.0.0", 16, "ipv4"], ["198.18.0.0", 15, "ipv4"], ["198.51.100.0", 24, "ipv4"],
  ["203.0.113.0", 24, "ipv4"], ["224.0.0.0", 4, "ipv4"], ["240.0.0.0", 4, "ipv4"],
  ["::", 128, "ipv6"], ["::1", 128, "ipv6"], ["::ffff:0:0", 96, "ipv6"],
  ["64:ff9b::", 96, "ipv6"], ["64:ff9b:1::", 48, "ipv6"], ["100::", 64, "ipv6"],
  ["2001::", 23, "ipv6"], ["2001:db8::", 32, "ipv6"], ["2002::", 16, "ipv6"],
  ["fc00::", 7, "ipv6"], ["fe80::", 10, "ipv6"], ["ff00::", 8, "ipv6"],
] as const) {
  blockedAddresses[family].addSubnet(network, prefix, family);
}

export function isPublicIpAddress(address: string): boolean {
  const version = isIP(address);
  const family = version === 4 ? "ipv4" : "ipv6";
  return version !== 0 && !blockedAddresses[family].check(address, family);
}

export function validateOpenAICompatibleEndpoint(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("La URL del endpoint no es válida.");
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const hostnameWithoutBrackets = hostname.replace(/^\[|\]$/g, "");
  if (
    url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
    isIP(hostnameWithoutBrackets) || hostname === "localhost" || hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") || hostname.endsWith(".internal") || hostname.endsWith(".test") ||
    !url.pathname.replace(/\/+$/, "").endsWith("/chat/completions")
  ) {
    throw new Error("Usa una URL HTTPS pública que termine en /chat/completions, sin credenciales ni parámetros.");
  }

  return url.toString();
}

export async function requestOpenAICompatible(endpoint: string, apiKey: string, payload: Record<string, unknown>): Promise<Response> {
  const url = new URL(validateOpenAICompatibleEndpoint(endpoint));
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicIpAddress(address))) {
    throw new Error("El endpoint debe resolver únicamente a direcciones públicas.");
  }
  const address = addresses[0];

  return new Promise((resolve, reject) => {
    const req = httpsRequest(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      lookup: ((_hostname: string, options: any, callback: any) => {
        if (options?.all) callback(null, [address]);
        else callback(null, address.address, address.family);
      }) as any,
      timeout: 30_000,
    }, response => {
      const chunks: Buffer[] = [];
      response.on("data", chunk => chunks.push(Buffer.from(chunk)));
      response.on("end", () => {
        const headers = new Headers();
        const contentType = response.headers["content-type"];
        if (contentType) headers.set("content-type", Array.isArray(contentType) ? contentType.join(", ") : contentType);
        resolve(new Response(Buffer.concat(chunks), { status: response.statusCode ?? 502, headers }));
      });
      response.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("El proveedor tardó demasiado en responder.")));
    req.on("error", reject);
    req.end(JSON.stringify(payload));
  });
}
