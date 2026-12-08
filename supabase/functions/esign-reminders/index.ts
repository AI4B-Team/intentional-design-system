import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { adminClient } from "../_shared/esign-auth.ts";
import { processOrgDue } from "../_shared/esign-processing.ts";
import { errorResponse, esignCorsHeaders, jsonResponse } from "../_shared/esign-http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: esignCorsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  const failure = authenticateCronRequest(req);
  if (failure) return new Response(await failure.text(), { status: failure.status, headers: esignCorsHeaders });
  try {
    const admin = adminClient();
    const organizations = new Set<string>();
    let after: string | null = null;
    for (;;) {
      let query = admin.from("esign_envelopes").select("id,organization_id").in("status", ["sent", "in_progress", "expired"]).order("id").limit(200);
      if (after) query = query.gt("id", after);
      const { data, error } = await query;
      if (error) throw error;
      for (const row of data ?? []) organizations.add(row.organization_id);
      if (!data || data.length < 200) break;
      after = data[data.length - 1]?.id ?? null;
      if (!after) break;
    }
    const results = [];
    for (const org of organizations) results.push({ organization_id: org, ...await processOrgDue(admin, req, org) });
    return jsonResponse({ ok: true, results });
  } catch (error) { return errorResponse(error); }
});
