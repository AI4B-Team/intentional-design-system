interface AttemptInput {
  organizationId: string;
  userId: string;
  channel: "email" | "sms";
  recipient: string;
  contactName?: string;
  entityType?: string;
  entityId?: string;
  subject?: string;
  missing: string[];
}

interface AttemptRow {
  organization_id: string;
  user_id: string;
  action: "email_not_configured" | "sms_not_configured";
  entity_type: string;
  entity_id: string | null;
  entity_name: string;
  metadata: { to: string; subject: string | null; status: string; missing: string[] };
}

/** Await the durable audit record before returning an unavailable-provider response. */
export async function recordNotConfiguredAttempt(
  insert: (row: AttemptRow) => PromiseLike<{ error: { message: string } | null }>,
  input: AttemptInput,
) {
  const { error } = await insert({
    organization_id: input.organizationId,
    user_id: input.userId,
    action: input.channel === "email" ? "email_not_configured" : "sms_not_configured",
    entity_type: input.entityType ?? "contact",
    entity_id: input.entityId ?? null,
    entity_name: input.contactName ?? input.recipient,
    metadata: { to: input.recipient, subject: input.subject ?? null, status: "not_configured", missing: input.missing },
  });
  if (error) throw new Error(`Couldn't record the sending attempt: ${error.message}`);
}