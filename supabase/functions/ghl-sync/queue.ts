import { BATCH_SIZE, contactPayload } from "./core.ts";
import { GHLFailure } from "./provider.ts";
const table = (type: string) =>
  type === "property" ? "properties" : "deal_sources";
async function check(result: any) {
  if (result.error) throw new GHLFailure("GHL data operation failed", 503);
  return result.data;
}
export function queueService(
  admin: any,
  orgId: string,
  userId: string,
  connectionFor: (org: string) => Promise<any>,
  clientFor: (connection: any) => Promise<any>,
) {
  async function enqueue(type: string, ids: string[], batchId: string) {
    const records = await check(
      await admin
        .from(table(type))
        .select("id,user_id")
        .eq("organization_id", orgId)
        .in("id", ids),
    );
    if (records.length !== new Set(ids).size)
      throw new GHLFailure("One or more leads are outside this workspace", 403);
    let queued = 0;
    let already_pending = 0;
    for (const record of records) {
      const { error } = await admin.from("ghl_push_queue").insert({
        organization_id: orgId,
        user_id: userId,
        record_type: type,
        record_id: record.id,
        batch_id: batchId,
      });
      if (error?.code === "23505") {
        already_pending++;
        continue;
      }
      if (error) throw new GHLFailure("Could not queue leads", 503);
      if (!error)
        await check(
          await admin
            .from(table(type))
            .update({ ghl_push_status: "pending", ghl_push_error: null })
            .eq("id", record.id)
            .eq("organization_id", orgId),
        );
      queued++;
    }
    return { queued, already_pending };
  }
  async function drain(org?: string) {
    let pendingQuery = admin
      .from("ghl_push_queue")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending", "processing"]);
    if (org) pendingQuery = pendingQuery.eq("organization_id", org);
    const pendingResult = await pendingQuery;
    await check(pendingResult);
    if (!pendingResult.count)
      return { pushed: 0, failed: 0, processed: 0 };
    const jobs = await check(
      await admin.rpc("ghl_claim_queue", {
        p_org: org || null,
        p_limit: BATCH_SIZE,
      }),
    );
    let pushed = 0,
      failed = 0;
    const deadline = Date.now() + 60000;
    for (const job of jobs || []) {
      if (Date.now() > deadline) {
        await check(
          await admin
            .from("ghl_push_queue")
            .update({ status: "pending", locked_at: null })
            .eq("id", job.id),
        );
        continue;
      }
      let ghlId: string | null = null;
      let opportunityId: string | null = null;
      try {
        const record = await check(
          await admin
            .from(table(job.record_type))
            .select("*")
            .eq("id", job.record_id)
            .eq("organization_id", job.organization_id)
            .maybeSingle(),
        );
        if (!record)
          throw new GHLFailure(
            "Lead no longer available in this workspace",
            404,
          );
        const connection = await connectionFor(job.organization_id);
        const request = await clientFor(connection);
        let payload: Record<string, unknown>;
        try {
          payload = contactPayload(
            record,
            connection.location_id,
            connection.field_mappings || {},
          );
        } catch {
          throw new GHLFailure(
            "Lead needs a phone number or email for GHL deduplication",
            400,
          );
        }
        const result = await request("/contacts/upsert", "POST", payload);
        ghlId = result.contact?.id;
        if (!ghlId) throw new GHLFailure("GHL did not return a contact ID");
        const settings = connection.settings || {};
        if (settings.create_opportunity) {
          if (!settings.pipeline_id || !settings.pipeline_stage_id)
            throw new GHLFailure("Choose a GHL pipeline and stage", 400);
          const payload = {
            locationId: connection.location_id,
            pipelineId: settings.pipeline_id,
            pipelineStageId: settings.pipeline_stage_id,
            contactId: ghlId,
            name: record.address || record.name || "REAL ELITE Lead",
            status: "open",
            ...(typeof record.arv === "number"
              ? { monetaryValue: record.arv }
              : {}),
          };
          const opp = record.ghl_opportunity_id
            ? await request(
                `/opportunities/${encodeURIComponent(record.ghl_opportunity_id)}`,
                "PUT",
                payload,
              )
            : await request("/opportunities/", "POST", payload);
          opportunityId =
            opp.opportunity?.id || record.ghl_opportunity_id || null;
          if (!opportunityId)
            throw new GHLFailure("GHL did not return an opportunity ID");
        }
        const now = new Date().toISOString();
        await check(
          await admin
            .from(table(job.record_type))
            .update({
              ghl_contact_id: ghlId,
              ghl_push_status: "pushed",
              ghl_push_error: null,
              ghl_last_sync: now,
              ...(opportunityId ? { ghl_opportunity_id: opportunityId } : {}),
            })
            .eq("id", job.record_id)
            .eq("organization_id", job.organization_id),
        );
        await check(
          await admin.from("ghl_sync_log").insert({
            organization_id: job.organization_id,
            user_id: job.user_id,
            record_type: job.record_type,
            record_id: job.record_id,
            sync_type: "contact",
            direction: "to_ghl",
            status: "success",
            ghl_id: ghlId,
          }),
        );
        await check(
          await admin
            .from("ghl_push_queue")
            .update({
              status: "pushed",
              locked_at: null,
              error_message: null,
              updated_at: now,
            })
            .eq("id", job.id),
        );
        await check(
          await admin
            .from("ghl_connections")
            .update({ last_sync_at: now })
            .eq("id", connection.id),
        );
        pushed++;
      } catch (error) {
        const failure =
          error instanceof GHLFailure
            ? error
            : new GHLFailure("GHL push could not be completed", 503, 30);
        const retry = failure.retryAfter > 0 && job.attempts < 5;
        await check(
          await admin
            .from(table(job.record_type))
            .update({
              ghl_push_status: retry ? "pending" : "failed",
              ghl_push_error: failure.message,
              ...(ghlId ? { ghl_contact_id: ghlId } : {}),
            })
            .eq("id", job.record_id)
            .eq("organization_id", job.organization_id),
        );
        await check(
          await admin.from("ghl_sync_log").insert({
            organization_id: job.organization_id,
            user_id: job.user_id,
            record_type: job.record_type,
            record_id: job.record_id,
            sync_type: "contact",
            direction: "to_ghl",
            status: "failed",
            error_message: failure.message,
            ghl_id: ghlId,
          }),
        );
        await check(
          await admin
            .from("ghl_push_queue")
            .update({
              status: retry ? "pending" : "failed",
              locked_at: null,
              error_message: failure.message,
              available_at: new Date(
                Date.now() + Math.max(30, failure.retryAfter) * 1000,
              ).toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", job.id),
        );
        failed++;
      }
    }
    return { pushed, failed, processed: (jobs || []).length };
  }
  return { enqueue, drain };
}
