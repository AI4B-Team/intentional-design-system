import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";
import { EsignError } from "./esign-http.ts";
import { sha256Hex } from "./esign-core.ts";

export type AdminClient = SupabaseClient;

export function adminClient(): AdminClient {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new EsignError(500, "server_not_configured");
  return createClient(url, serviceKey);
}

export async function authenticateSender(req: Request, organizationId: unknown) {
  if (typeof organizationId !== "string" || !/^[0-9a-f-]{36}$/i.test(organizationId)) {
    throw new EsignError(400, "organization_id_required");
  }
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) throw new EsignError(401, "unauthorized");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) throw new EsignError(500, "server_not_configured");
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data, error } = await userClient.auth.getClaims(authHeader.slice(7));
  const userId = data?.claims?.sub;
  if (error || !userId) throw new EsignError(401, "unauthorized");

  const admin = adminClient();
  const { data: membership, error: membershipError } = await admin
    .from("organization_members")
    .select("organization_id, role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (membershipError || !membership) throw new EsignError(403, "active_membership_required");
  return { admin, userId, organizationId, membership };
}

export async function senderEmail(admin: AdminClient, userId: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) return null;
  return data.user.email ?? null;
}

export async function requireInternalService(req: Request): Promise<void> {
  const expected = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const provided = req.headers.get("Authorization")?.replace(/^Bearer /, "");
  if (!expected || !provided) throw new EsignError(401, "unauthorized");
  const [expectedHash, providedHash] = await Promise.all([sha256Hex(expected), sha256Hex(provided)]);
  if (expectedHash.length !== providedHash.length) throw new EsignError(401, "unauthorized");
  let difference = 0;
  for (let i = 0; i < expectedHash.length; i++) difference |= expectedHash.charCodeAt(i) ^ providedHash.charCodeAt(i);
  if (difference !== 0) throw new EsignError(401, "unauthorized");
}
