import { supabase } from "@/integrations/supabase/client";
import { getActiveOrganizationId } from "@/lib/activeOrganization";

export interface AttomComp {
  source_id: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  latitude: number | null;
  longitude: number | null;
  distance_miles: number | null;
  property_type: string | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  sale_price: number | null;
  sale_date: string | null;
  sale_type: string | null;
  price_per_sqft: number | null;
  source: string;
}

export type CompsPull =
  | { status: "ok"; comps: AttomComp[] }
  | { status: "not_configured" }
  | { status: "error"; message: string };

/** Pull real recorded sales from ATTOM. Never returns invented comps. */
export async function pullSoldComps(params: {
  latitude?: number | null;
  longitude?: number | null;
  postalcode?: string | null;
  radius?: number;
  months?: number;
}): Promise<CompsPull> {
  const { data, error } = await supabase.functions.invoke("attom-api", {
    body: { action: "comps", ...params, latitude: params.latitude ?? undefined, longitude: params.longitude ?? undefined, postalcode: params.postalcode ?? undefined },
  });
  if (error) return { status: "error", message: error.message };
  if (data?.code === "not_configured") return { status: "not_configured" };
  if (!data?.success) return { status: "error", message: data?.error || "Comps lookup failed" };
  return { status: "ok", comps: (data.data || []) as AttomComp[] };
}

/** Record a comp search in comp_searches with real summary numbers. */
export async function saveCompSearch(input: {
  subjectPropertyId?: string | null;
  address: string;
  city?: string;
  state?: string;
  zip?: string;
  params: Record<string, unknown>;
  comps: { sale_price: number | null; price_per_sqft: number | null }[];
}) {
  const { data: u } = await supabase.auth.getUser();
  const orgId = getActiveOrganizationId();
  if (!u.user || !orgId) return;
  const prices = input.comps.map((c) => c.sale_price).filter((n): n is number => !!n);
  const ppsf = input.comps.map((c) => c.price_per_sqft).filter((n): n is number => !!n);
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((s, n) => s + n, 0) / a.length) : null);
  await supabase.from("comp_searches").insert({
    user_id: u.user.id,
    organization_id: orgId,
    subject_property_id: input.subjectPropertyId || null,
    subject_address: input.address,
    subject_city: input.city || null,
    subject_state: input.state || null,
    subject_zip: input.zip || null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    search_params: input.params as any,
    comps_found: input.comps.length,
    avg_sale_price: avg(prices),
    avg_price_per_sqft: avg(ppsf),
  });
}

/** Store pulled comps for a subject property so every screen reads the same rows. */
export async function storeCompsForProperty(propertyId: string, comps: AttomComp[]) {
  const { data: u } = await supabase.auth.getUser();
  const orgId = getActiveOrganizationId();
  if (!u.user || !orgId || !comps.length) return 0;
  const { data: existing } = await supabase.from("comps").select("source_id").eq("subject_property_id", propertyId).eq("source", "attom");
  const have = new Set((existing || []).map((r) => r.source_id));
  const rows = comps
    .filter((c) => c.address && !(c.source_id && have.has(c.source_id)))
    .map(({ price_per_sqft: _ppsf, ...c }) => ({ ...c, address: c.address!, user_id: u.user!.id, organization_id: orgId, subject_property_id: propertyId }));
  if (!rows.length) return 0;
  const { error } = await supabase.from("comps").insert(rows);
  if (error) throw error;
  return rows.length;
}
