/** Browser-side JSON requests to the app's own API, with one error shape for every caller. */

type RequestOptions = { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown };

export async function requestJson<T = unknown>(url: string, { method = "GET", body }: RequestOptions = {}): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
  return payload as T;
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
