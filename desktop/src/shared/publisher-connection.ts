export type PublisherConnectionStatus = "disconnected" | "connecting" | "connected" | "error";

export interface PublisherConnectionView {
  status: PublisherConnectionStatus;
  message: string;
  studioTabDetected: boolean | null;
}

export function hasTikTokStudioTabInList(markdown: string): boolean {
  return markdown.split(/\r?\n/u).some((line) => {
    if (!/^\s*-\s*\d+:/u.test(line)) return false;
    const linkStart = line.lastIndexOf("](");
    if (linkStart < 0) return false;
    const linkEnd = line.indexOf(")", linkStart + 2);
    if (linkEnd < 0) return false;

    try {
      const url = new URL(line.slice(linkStart + 2, linkEnd));
      const approvedTikTokHost = url.hostname === "tiktok.com" || url.hostname === "www.tiktok.com";
      const studioRoute = /^\/tiktokstudio(?:\/|$)/iu.test(url.pathname);
      return url.protocol === "https:" && !url.username && !url.password && approvedTikTokHost && studioRoute;
    } catch {
      return false;
    }
  });
}
