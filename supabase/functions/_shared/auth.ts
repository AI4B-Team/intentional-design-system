import { createClient, type User } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Require a signed-in Supabase user on the request.
 *
 * verify_jwt = true only proves the bearer is *a* valid project JWT, and the
 * public anon/publishable key is one. This helper resolves the token to a real
 * auth user, so anonymous callers cannot reach paid AI / data endpoints.
 */
export async function requireUser(
  req: Request,
  corsHeaders: Record<string, string>,
): Promise<{ user: User; token: string } | { response: Response }> {
  const deny = (status: number, error: string) => ({
    response: new Response(JSON.stringify({ error }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    }),
  });

  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") ?? "");
  const token = match?.[1]?.trim();
  if (!token) return deny(401, "Unauthorized");

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return deny(500, "Server configuration error");

  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) return deny(401, "Unauthorized");

  return { user: data.user, token };
}
