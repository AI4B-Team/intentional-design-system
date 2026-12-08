import { GHL_BASE, GHL_VERSION, retryDelay } from "./core.ts";
export class GHLFailure extends Error {
  constructor(
    message: string,
    public status = 502,
    public retryAfter = 0,
  ) {
    super(message);
  }
}
// No provider response text is logged or returned: it may echo credentials or personal data.
export function provider(admin: any, token: string, locationId: string) {
  return async (
    path: string,
    method = "GET",
    body?: Record<string, unknown>,
  ) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: wait, error } = await admin.rpc("ghl_reserve_request", {
        p_location: locationId,
      });
      if (error)
        throw new GHLFailure("GHL rate-limit reservation unavailable", 503);
      if (wait === -1)
        throw new GHLFailure(
          "GHL daily request limit reached; retry tomorrow",
          429,
          86400,
        );
      if (wait > 20000)
        throw new GHLFailure(
          "GHL location is busy; queued for retry",
          429,
          Math.ceil(wait / 1000),
        );
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      let response: Response;
      try {
        response = await fetch(`${GHL_BASE}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            Version: GHL_VERSION,
            "Content-Type": "application/json",
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        throw new GHLFailure(
          "GHL request timed out or could not connect",
          503,
          30,
        );
      }
      if (response.status === 429) {
        const delay = retryDelay(response.headers.get("Retry-After"), attempt);
        if (delay > 5000 || attempt === 2)
          throw new GHLFailure(
            "GHL rate limit reached; retry queued",
            429,
            Math.ceil(delay / 1000),
          );
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (!response.ok)
        throw new GHLFailure(
          response.status === 401 || response.status === 403
            ? "GHL rejected access; check token, location and required scopes"
            : `GHL returned HTTP ${response.status}`,
          response.status === 429 ? 429 : 502,
          response.status >= 500 ? 30 : 0,
        );
      const text = await response.text();
      try {
        return text ? JSON.parse(text) : {};
      } catch {
        throw new GHLFailure("GHL returned an invalid response");
      }
    }
    throw new GHLFailure("GHL rate limit reached", 429, 30);
  };
}
