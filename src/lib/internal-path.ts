/** `url` when it stays on this site (a path like "/buscar-trabajo"), else `fallback`. */
export function internalPath(url: string | null | undefined, fallback: string): string {
  if (!url?.startsWith("/")) return fallback;
  const base = "http://internal.invalid";
  try {
    const parsed = new URL(url, base);
    return parsed.origin === base ? `${parsed.pathname}${parsed.search}${parsed.hash}` : fallback;
  } catch {
    return fallback;
  }
}
