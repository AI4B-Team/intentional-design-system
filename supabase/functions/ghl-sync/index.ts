import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2.120.0/cors";
import { z } from "npm:zod@3";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { MAX_BODY_BYTES, LEAD_FIELDS, canManage } from "./core.ts";
import { GHLFailure, provider } from "./provider.ts";
import { queueService } from "./queue.ts";
const id = z.string().uuid();
const externalId = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[\w-]+$/);
const schema = z
  .object({
    action: z.enum([
      "connect",
      "disconnect",
      "test_connection",
      "update_settings",
      "list_pipelines",
      "list_custom_fields",
      "sync_property",
      "sync_contact",
      "bulk_sync",
      "retry",
      "retry_all_failed",
      "drain_queue",
      "batch_status",
      "sync_appointment",
      "trigger_workflow",
    ]),
    organization_id: id.optional(),
    token: z.string().trim().min(10).max(4096).optional(),
    location_id: externalId.optional(),
    property_id: id.optional(),
    record_id: id.optional(),
    record_type: z.enum(["property", "deal_source"]).default("property"),
    properties: z.array(id).min(1).max(500).optional(),
    appointment_id: id.optional(),
    workflow_id: externalId.optional(),
    batch_id: id.optional(),
    field_mappings: z.record(z.string().max(120)).optional(),
    settings: z
      .object({
        auto_push: z.boolean().optional(),
        create_opportunity: z.boolean().optional(),
        pipeline_id: externalId.or(z.literal("")).optional(),
        pipeline_stage_id: externalId.or(z.literal("")).optional(),
        calendar_id: externalId.or(z.literal("")).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
const metadata =
  "id,organization_id,user_id,location_id,account_name,is_active,has_token,token_last4,settings,field_mappings,last_sync_at,updated_at,ghl_calendar_id";
const reply = (data: unknown, status = 200, retry = 0) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...(retry ? { "Retry-After": String(retry) } : {}),
    },
  });
function requireValue<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new GHLFailure(message, 400);
  return value;
}
async function check(result: any) {
  if (result.error) throw new GHLFailure("GHL data operation failed", 503);
  return result.data;
}
function table(type: string) {
  return type === "property" ? "properties" : "deal_sources";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    if (Number(req.headers.get("Content-Length") || 0) > MAX_BODY_BYTES)
      return reply({ error: "Request too large" }, 413);
    // Read a bounded stream, not an unbounded req.json().
    const reader = req.body?.getReader();
    let bytes = 0;
    const parts: Uint8Array[] = [];
    if (reader) {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.length;
        if (bytes > MAX_BODY_BYTES) {
          await reader.cancel();
          return reply({ error: "Request too large" }, 413);
        }
        parts.push(chunk.value);
      }
    }
    const joined = new Uint8Array(bytes);
    let offset = 0;
    for (const part of parts) {
      joined.set(part, offset);
      offset += part.length;
    }
    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(joined));
    } catch {
      return reply({ error: "Invalid JSON" }, 400);
    }
    const parsed = schema.safeParse(input);
    if (!parsed.success)
      return reply({ error: "Invalid GHL request parameters" }, 400);
    const body = parsed.data;
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key)
      return reply({ error: "Server configuration unavailable" }, 503);
    const admin = createClient(url, key);
    const cron = body.action === "drain_queue" && !body.organization_id;
    let userId = "";
    const orgId = body.organization_id || "";
    let role = "";
    if (cron) {
      const denial = authenticateCronRequest(req);
      if (denial)
        return reply({ error: "Unauthorized scheduler" }, denial.status);
    } else {
      if (!orgId) return reply({ error: "Choose a workspace" }, 400);
      const bearer = req.headers.get("Authorization");
      if (!bearer?.startsWith("Bearer "))
        return reply({ error: "Unauthorized" }, 401);
      const { data, error } = await admin.auth.getClaims(bearer.slice(7));
      if (error || !data?.claims?.sub)
        return reply({ error: "Unauthorized" }, 401);
      userId = data.claims.sub;
      const membership = await check(
        await admin
          .from("organization_members")
          .select("role")
          .eq("organization_id", orgId)
          .eq("user_id", userId)
          .eq("status", "active")
          .maybeSingle(),
      );
      if (!membership) return reply({ error: "Workspace access denied" }, 403);
      role = membership.role;
      if (
        ["connect", "disconnect", "update_settings"].includes(body.action) &&
        !canManage(role)
      )
        return reply(
          {
            error:
              "Only workspace owners and admins can change GHL connections",
          },
          403,
        );
    }
    async function connectionFor(org: string) {
      return await check(
        await admin
          .from("ghl_connections")
          .select(metadata)
          .eq("organization_id", org)
          .order("is_active", { ascending: false })
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      );
    }
    async function clientFor(connection: any) {
      if (
        !connection?.is_active ||
        !connection.has_token ||
        !connection.location_id
      )
        throw new GHLFailure(
          "Connect GHL in Settings before pushing leads",
          409,
        );
      const secret = await check(
        await admin
          .from("ghl_connection_secrets")
          .select("private_token")
          .eq("organization_id", connection.organization_id)
          .maybeSingle(),
      );
      if (!secret?.private_token)
        throw new GHLFailure("Replace the GHL token in Settings", 409);
      return provider(admin, secret.private_token, connection.location_id);
    }
    const { enqueue, drain } = queueService(
      admin,
      orgId,
      userId,
      connectionFor,
      clientFor,
    );
    if (body.action === "drain_queue")
      return reply({
        success: true,
        ...(await drain(cron ? undefined : orgId)),
      });
    if (body.action === "connect") {
      const token = requireValue(
        body.token,
        "Private Integration token required",
      );
      const location = requireValue(body.location_id, "Location ID required");
      const result = await provider(
        admin,
        token,
        location,
      )(`/locations/${encodeURIComponent(location)}`);
      if (!result.location?.id || result.location.id !== location)
        throw new GHLFailure("GHL location could not be verified");
      await check(
        await admin.rpc("ghl_save_connection", {
          p_org: orgId,
          p_user: userId,
          p_token: token,
          p_location: location,
          p_name: String(result.location.name || location).slice(0, 255),
        }),
      );
      return reply({ success: true, connection: await connectionFor(orgId) });
    }
    if (body.action === "disconnect") {
      await check(await admin.rpc("ghl_disconnect", { p_org: orgId }));
      return reply({ success: true });
    }
    const connection = await connectionFor(orgId);
    const request = await clientFor(connection);
    if (body.action === "test_connection") {
      const result = await request(
        `/locations/${encodeURIComponent(connection.location_id)}`,
      );
      return reply({
        success: true,
        message: "GHL connection verified",
        account_name: result.location?.name,
      });
    }
    if (body.action === "list_pipelines") {
      const result = await request(
        `/opportunities/pipelines?locationId=${encodeURIComponent(connection.location_id)}`,
      );
      return reply({
        pipelines: (result.pipelines || []).map((p: any) => ({
          id: p.id,
          name: p.name,
          stages: (p.stages || []).map((s: any) => ({
            id: s.id,
            name: s.name,
          })),
        })),
      });
    }
    if (body.action === "list_custom_fields") {
      const result = await request(
        `/locations/${encodeURIComponent(connection.location_id)}/customFields`,
      );
      return reply({
        customFields: (result.customFields || []).map((f: any) => ({
          id: f.id,
          name: f.name,
          dataType: f.dataType,
        })),
      });
    }
    if (body.action === "update_settings") {
      const settings = { ...connection.settings, ...body.settings };
      if (
        settings.auto_push &&
        Deno.env.get("GHL_QUEUE_SCHEDULER_READY") !== "true"
      )
        throw new GHLFailure(
          "Automatic push requires secure queue scheduler provisioning; manual push is available",
          409,
        );
      const mappings = body.field_mappings || connection.field_mappings || {};
      if (
        Object.keys(mappings).some((k) => !LEAD_FIELDS.includes(k)) ||
        Object.values(mappings).some(
          (v) =>
            ![
              "none",
              "firstName",
              "lastName",
              "email",
              "phone",
              "address1",
              "city",
              "state",
              "postalCode",
            ].includes(String(v)) && !/^custom:[\w-]{1,100}$/.test(String(v)),
        )
      )
        throw new GHLFailure("Unknown lead field mapping", 400);
      const fields = Object.values(mappings).filter((v: any) =>
        String(v).startsWith("custom:"),
      ) as string[];
      if (fields.length) {
        const available = await request(
          `/locations/${encodeURIComponent(connection.location_id)}/customFields`,
        );
        const known = new Set(
          (available.customFields || []).map((f: any) => f.id),
        );
        if (fields.some((f) => !known.has(f.slice(7))))
          throw new GHLFailure("Custom field is not in this GHL location", 400);
      }
      if (settings.create_opportunity) {
        const available = await request(
          `/opportunities/pipelines?locationId=${encodeURIComponent(connection.location_id)}`,
        );
        const pipeline = (available.pipelines || []).find(
          (p: any) => p.id === settings.pipeline_id,
        );
        if (
          !pipeline?.stages?.some(
            (s: any) => s.id === settings.pipeline_stage_id,
          )
        )
          throw new GHLFailure("Choose a valid pipeline and stage", 400);
      }
      await check(
        await admin
          .from("ghl_connections")
          .update({
            settings,
            field_mappings: mappings,
            updated_at: new Date().toISOString(),
          })
          .eq("id", connection.id),
      );
      return reply({ success: true });
    }
    if (body.action === "batch_status") {
      const batch = requireValue(body.batch_id, "Batch ID required");
      const rows = await check(
        await admin
          .from("ghl_push_queue")
          .select("status,error_message,record_id,record_type")
          .eq("organization_id", orgId)
          .eq("batch_id", batch),
      );
      return reply({
        total: rows.length,
        pushed: rows.filter((r: any) => r.status === "pushed").length,
        failed: rows.filter((r: any) => r.status === "failed").length,
        pending: rows.filter((r: any) =>
          ["pending", "processing"].includes(r.status),
        ).length,
        errors: rows
          .filter((r: any) => r.error_message)
          .map((r: any) => ({
            property_id: r.record_id,
            error: r.error_message,
          })),
      });
    }
    if (
      [
        "sync_property",
        "sync_contact",
        "bulk_sync",
        "retry",
        "retry_all_failed",
      ].includes(body.action)
    ) {
      const batch = crypto.randomUUID();
      let queued = 0;
      let already_pending = 0;
      async function addToBatch(recordType: string, ids: string[]) {
        const result = await enqueue(recordType, ids, batch);
        queued += result.queued;
        already_pending += result.already_pending;
      }
      const type =
        body.action === "sync_contact" ? "deal_source" : body.record_type;
      if (body.action === "retry_all_failed") {
        for (const recordType of ["property", "deal_source"]) {
          const rows = await check(
            await admin
              .from(table(recordType))
              .select("id")
              .eq("organization_id", orgId)
              .eq("ghl_push_status", "failed")
              .limit(500),
          );
          if (rows.length)
            await addToBatch(
              recordType,
              rows.map((r: any) => r.id),
            );
        }
      } else if (body.action === "bulk_sync") {
        const ids =
          body.properties ||
          (
            await check(
              await admin
                .from(table(type))
                .select("id")
                .eq("organization_id", orgId)
                .is("ghl_contact_id", null)
                .limit(500),
            )
          ).map((r: any) => r.id);
        if (ids.length) await addToBatch(type, ids);
      } else {
        await addToBatch(
          type,
          [
            requireValue(
              body.property_id || body.record_id,
              "Lead ID required",
            ),
          ],
        );
      }
      return reply({
        success: true,
        batch_id: batch,
        queued,
        already_pending,
        ...(queued ? await drain(orgId) : { pushed: 0, failed: 0, processed: 0 }),
      });
    }
    if (body.action === "sync_appointment") {
      const appointment = await check(
        await admin
          .from("appointments")
          .select("*")
          .eq(
            "id",
            requireValue(body.appointment_id, "Appointment ID required"),
          )
          .maybeSingle(),
      );
      if (!appointment) throw new GHLFailure("Appointment not found", 404);
      const property = appointment.property_id
        ? await check(
            await admin
              .from("properties")
              .select("ghl_contact_id,organization_id")
              .eq("id", appointment.property_id)
              .eq("organization_id", orgId)
              .maybeSingle(),
          )
        : null;
      if (
        (appointment.organization_id &&
          appointment.organization_id !== orgId) ||
        (!appointment.organization_id && !property)
      )
        throw new GHLFailure("Appointment workspace access denied", 403);
      if (!property?.ghl_contact_id)
        throw new GHLFailure("Push the linked property to GHL first", 409);
      const calendar =
        connection.settings?.calendar_id || connection.ghl_calendar_id;
      if (!calendar)
        throw new GHLFailure("Set a GHL Calendar ID in Settings", 409);
      const start = new Date(appointment.scheduled_time);
      if (!Number.isFinite(start.getTime()))
        throw new GHLFailure("Invalid appointment time", 400);
      const result = await request("/calendars/events/appointments", "POST", {
        locationId: connection.location_id,
        calendarId: calendar,
        contactId: property.ghl_contact_id,
        title: appointment.appointment_type || "Property Appointment",
        startTime: start.toISOString(),
        endTime: new Date(
          start.getTime() + (appointment.duration_minutes || 30) * 60000,
        ).toISOString(),
      });
      const appointmentId = result.id || result.appointment?.id;
      if (!appointmentId)
        throw new GHLFailure("GHL returned no appointment ID");
      await check(
        await admin.from("ghl_sync_log").insert({
          organization_id: orgId,
          user_id: userId,
          sync_type: "appointment",
          direction: "to_ghl",
          record_type: "appointment",
          record_id: appointment.id,
          status: "success",
          ghl_id: appointmentId,
        }),
      );
      return reply({ success: true, ghl_appointment_id: appointmentId });
    }
    if (body.action === "trigger_workflow") {
      const property = await check(
        await admin
          .from("properties")
          .select("ghl_contact_id")
          .eq("id", requireValue(body.property_id, "Property ID required"))
          .eq("organization_id", orgId)
          .maybeSingle(),
      );
      if (!property?.ghl_contact_id)
        throw new GHLFailure("Push this property to GHL first", 409);
      await request(
        `/contacts/${encodeURIComponent(property.ghl_contact_id)}/workflow/${encodeURIComponent(requireValue(body.workflow_id, "Workflow ID required"))}`,
        "POST",
      );
      return reply({ success: true });
    }
    return reply({ error: "Unknown action" }, 400);
  } catch (error) {
    const failure =
      error instanceof GHLFailure
        ? error
        : new GHLFailure("GHL operation unavailable", 503);
    return reply(
      { error: failure.message },
      failure.status,
      failure.retryAfter,
    );
  }
});
