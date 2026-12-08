export const esignCorsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export class EsignError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.name = "EsignError";
    this.status = status;
    this.code = code;
  }
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...esignCorsHeaders, "Content-Type": "application/json" },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof EsignError) {
    return jsonResponse({ error: error.code, message: error.message }, error.status);
  }
  console.error("Unexpected e-signature error", error);
  return jsonResponse({ error: "internal_error" }, 500);
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwarded || req.headers.get("cf-connecting-ip") || "unknown").slice(0, 200);
}

export function userAgent(req: Request): string {
  return (req.headers.get("user-agent") || "unknown").slice(0, 1000);
}

export function appOrigin(req: Request): string {
  const configured = Deno.env.get("PUBLIC_APP_URL")?.trim() || Deno.env.get("APP_URL")?.trim();
  const requestOrigin = req.headers.get("origin")?.trim();
  const candidate = configured || requestOrigin || new URL(req.url).origin;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Invalid protocol");
    return url.origin;
  } catch {
    throw new EsignError(500, "app_url_not_configured");
  }
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
