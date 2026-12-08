import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const ATTOM_API_KEY = Deno.env.get("ATTOM_API_KEY");
const BASE_URL = "https://api.gateway.attomdata.com/propertyapi/v1.0.0";

interface AttomRequestBody {
  action: "property" | "avm" | "test" | "comps" | "status";
  address1?: string;
  address2?: string;
  propertyId?: string;
  latitude?: number;
  longitude?: number;
  postalcode?: string;
  radius?: number;
  months?: number;
}

const ymd = (d: Date) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;

// Real recorded sales near a point (or in a ZIP) from ATTOM's sale snapshot.
async function fetchSoldComps(body: AttomRequestBody) {
  const months = Math.min(Math.max(body.months || 6, 1), 24);
  const start = new Date();
  start.setMonth(start.getMonth() - months);
  const params = new URLSearchParams({
    startsalesearchdate: ymd(start),
    endsalesearchdate: ymd(new Date()),
    pagesize: "50",
    minsaleamt: "10000",
  });
  if (body.latitude != null && body.longitude != null) {
    params.set("latitude", String(body.latitude));
    params.set("longitude", String(body.longitude));
    params.set("radius", String(Math.min(Math.max(body.radius || 1, 0.25), 10)));
  } else if (body.postalcode) {
    params.set("postalcode", body.postalcode);
  } else {
    throw new Error("latitude/longitude or postalcode is required");
  }
  const res = await fetch(`${BASE_URL}/sale/snapshot?${params}`, {
    headers: { Accept: "application/json", apikey: ATTOM_API_KEY || "" },
  });
  if (res.status === 400 || res.status === 404) return [];
  if (!res.ok) throw new Error(`ATTOM comps error: ${res.status}`);
  const data = await res.json();
  // deno-lint-ignore no-explicit-any
  return (data.property || []).map((p: any) => {
    const sqft = p.building?.size?.universalsize || p.building?.size?.livingsize || null;
    const price = p.sale?.amount?.saleamt || null;
    return {
      source_id: p.identifier?.attomId ? String(p.identifier.attomId) : null,
      address: p.address?.line1 || p.address?.oneLine || null,
      city: p.address?.locality || null,
      state: p.address?.countrySubd || null,
      zip: p.address?.postal1 || null,
      latitude: p.location?.latitude ? parseFloat(p.location.latitude) : null,
      longitude: p.location?.longitude ? parseFloat(p.location.longitude) : null,
      distance_miles: p.location?.distance != null ? Number(p.location.distance) : null,
      property_type: p.summary?.proptype || p.summary?.propclass || null,
      beds: p.building?.rooms?.beds ?? null,
      baths: p.building?.rooms?.bathstotal ?? null,
      sqft,
      year_built: p.summary?.yearbuilt || null,
      sale_price: price,
      sale_date: p.sale?.saleTransDate || p.sale?.amount?.salerecdate || null,
      sale_type: p.sale?.amount?.saletranstype || null,
      price_per_sqft: price && sqft ? Math.round(price / sqft) : null,
      source: "attom",
    };
  });
}

function mapAttomToProperty(data: any) {
  const prop = data.property?.[0] || data;
  const identifier = prop.identifier || {};
  const location = prop.location || {};
  const summary = prop.summary || {};
  const building = prop.building || {};
  const lot = prop.lot || {};
  const assessment = prop.assessment || {};
  const sale = prop.sale || {};
  const owner = prop.owner || {};

  // Calculate baths
  const bathsFull = building.rooms?.bathsFull || 0;
  const bathsHalf = building.rooms?.bathsHalf || 0;
  const totalBaths = bathsFull + (bathsHalf * 0.5);

  return {
    attom_id: identifier.attomId,
    apn: identifier.apn,
    fips: identifier.fips,
    latitude: location.latitude ? parseFloat(location.latitude) : null,
    longitude: location.longitude ? parseFloat(location.longitude) : null,
    property_type: summary.propType || "SFH",
    beds: building.rooms?.beds || null,
    baths: totalBaths || null,
    sqft: building.size?.livingSize || building.size?.bldgSize || null,
    lot_size: lot.lotSize1 || null,
    year_built: summary.yearBuilt || null,
    owner_name: [owner.owner1?.firstNameAndMi, owner.owner1?.lastName].filter(Boolean).join(" ") || null,
    owner_mailing_address: owner.mailingAddressOneLine || null,
    last_sale_date: sale.saleTransDate || null,
    last_sale_price: sale.amount?.saleAmt || null,
    assessed_value: assessment.assessed?.assdTotalValue || null,
    tax_amount: assessment.tax?.taxAmt || null,
    last_data_pull: new Date().toISOString(),
  };
}

async function fetchPropertyByAddress(address1: string, address2: string) {
  const url = `${BASE_URL}/property/expandedprofile?address1=${encodeURIComponent(address1)}&address2=${encodeURIComponent(address2)}`;
  
  const response = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "apikey": ATTOM_API_KEY || "",
    },
  });

  if (!response.ok) {
    const text = await response.text();
    console.error("ATTOM API error:", response.status, text);
    throw new Error(`Property not found: ${response.status}`);
  }

  return await response.json();
}

async function fetchAVM(address1: string, address2: string) {
  const url = `${BASE_URL}/valuation/homeequity?address1=${encodeURIComponent(address1)}&address2=${encodeURIComponent(address2)}`;
  
  const response = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "apikey": ATTOM_API_KEY || "",
    },
  });

  if (!response.ok) {
    console.error("ATTOM AVM error:", response.status);
    return null;
  }

  const data = await response.json();
  const avm = data.property?.[0]?.avm;
  
  if (!avm) return null;

  return {
    value: avm.amount?.value || null,
    high: avm.amount?.high || null,
    low: avm.amount?.low || null,
    confidence: avm.amount?.valueRange || null,
  };
}

async function testConnection() {
  // Test with a known address
  const url = `${BASE_URL}/property/address?postalcode=90210&maxrecords=1`;
  
  const response = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "apikey": ATTOM_API_KEY || "",
    },
  });

  return response.ok;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireUser(req, corsHeaders);
  if ("response" in auth) return auth.response;

  try {
    // Only signed-in app users may use the paid data provider
    const authHeader = req.headers.get("Authorization") || "";
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await supa.auth.getUser();
    if (!userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body: AttomRequestBody = await req.json();

    if (body.action === "status") {
      return new Response(JSON.stringify({ configured: !!ATTOM_API_KEY }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (!ATTOM_API_KEY) {
      return new Response(
        JSON.stringify({ error: "ATTOM API key not configured", code: "not_configured" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (body.action === "comps") {
      const comps = await fetchSoldComps(body);
      return new Response(JSON.stringify({ success: true, data: comps }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (body.action === "test") {
      const success = await testConnection();
      return new Response(
        JSON.stringify({ success, message: success ? "Connection successful" : "Connection failed" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (body.action === "property") {
      if (!body.address1 || !body.address2) {
        return new Response(
          JSON.stringify({ error: "address1 and address2 are required" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const rawData = await fetchPropertyByAddress(body.address1, body.address2);
      const mapped = mapAttomToProperty(rawData);

      return new Response(
        JSON.stringify({ success: true, data: mapped, raw: rawData }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (body.action === "avm") {
      if (!body.address1 || !body.address2) {
        return new Response(
          JSON.stringify({ error: "address1 and address2 are required" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const avm = await fetchAVM(body.address1, body.address2);

      if (!avm) {
        return new Response(
          JSON.stringify({ success: false, error: "AVM not available for this property" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({ success: true, data: avm }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: "Invalid action" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: unknown) {
    console.error("Error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
