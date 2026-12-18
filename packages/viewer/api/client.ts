export type QueryParams = Record<string, string | number | boolean | string[] | null | undefined>;

function buildSearchParams(params: QueryParams): URLSearchParams {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue;
    if (typeof value === "boolean") {
      if (value) sp.set(key, "true");
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length > 0) sp.set(key, value.join(","));
      continue;
    }
    sp.set(key, String(value));
  }
  return sp;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, body: string) {
    super(`API error ${status}: ${body.slice(0, 200)}`);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiGet<T>(url: string, params: QueryParams): Promise<T> {
  const sp = buildSearchParams(params);
  const qs = sp.size > 0 ? `?${sp.toString()}` : "";
  const res = await fetch(`${url}${qs}`, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ApiError(res.status, body);
  }
  // BFF を経由せず SPA の index.html を掴むと 2xx の HTML が返る。
  // res.json() の "Unexpected token '<'" では原因が分からない。
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `API が JSON を返しませんでした (content-type: ${contentType || "なし"}, status: ${res.status}). ` +
        `url=${url} body=${body.slice(0, 120)}`
    );
  }
  return (await res.json()) as T;
}

export async function apiSend<T>(
  url: string,
  method: "PUT" | "DELETE",
  body?: unknown
): Promise<T | null> {
  const res = await fetch(url, {
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiError(res.status, text);
  }
  return res.status === 204 ? null : ((await res.json()) as T);
}
