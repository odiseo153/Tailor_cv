import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** True for addresses a server-side fetch must never reach (loopback, private, link-local, metadata). */
export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^::ffff:/, "");
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  return ip === "::" || ip === "::1" || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip);
}

async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http(s) links");
  if (url.username || url.password) throw new Error("Links with credentials are not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((entry) => entry.address);
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new Error("The link points to a private address");
  return url;
}

/** The body as text, reading no more than about `maxChars` bytes (the rest is never downloaded). */
async function readCapped(response: Response, maxChars: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (text.length < maxChars) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => undefined);
  return text.slice(0, maxChars);
}

/**
 * GET of a public web page, checking every redirect hop against private addresses (SSRF).
 * Returns the final status and the first `maxChars` characters of the body (200 K by default).
 */
export async function fetchPublicPage(
  raw: string,
  timeoutMs = 10_000,
  maxChars = 200_000,
): Promise<{ status: number; url: string; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url = await assertPublicUrl(raw);
    for (let hop = 0; hop < 5; hop++) {
      const response = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; TailorCV link check)", Accept: "text/html,*/*" },
      });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        url = await assertPublicUrl(new URL(location, url).toString());
        continue;
      }
      const text = await readCapped(response, maxChars);
      return { status: response.status, url: url.toString(), text };
    }
    throw new Error("Too many redirects");
  } finally {
    clearTimeout(timer);
  }
}
