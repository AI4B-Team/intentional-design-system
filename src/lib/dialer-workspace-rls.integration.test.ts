import { describe, expect, it } from "vitest";

// Run against a signed-in draft test account; rejected writes never create rows.
const url = process.env.DIALER_RLS_URL;
const token = process.env.DIALER_RLS_TOKEN;
const userId = process.env.DIALER_RLS_USER_ID;
const foreignOrg = process.env.DIALER_RLS_FOREIGN_ORG;
const ownOrg = process.env.DIALER_RLS_OWN_ORG;
const sharedMsg = process.env.DIALER_RLS_SHARED_MSG;
const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY;

describe.skipIf(!url || !token || !userId || !foreignOrg || !apiKey)("workspace write policies (live draft)", () => {
  async function rejectedInsert(table: string, fields: Record<string, unknown>) {
    if (!url || !token || !userId || !foreignOrg || !apiKey) throw new Error("Missing signed-in draft test configuration");
    const response = await fetch(`${url}/rest/v1/${table}`, {
      method: "POST",
      headers: { apikey: apiKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, organization_id: foreignOrg, ...fields }),
    });
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.code).toBe("42501");
    expect(body.message).toMatch(/row-level security/);
  }

  it("rejects a self-owned call in another workspace", async () => {
    await rejectedInsert("calls", { phone_number: "+15555550123", status: "scheduled" });
  });
  it("rejects a self-owned queue in another workspace", async () => {
    await rejectedInsert("call_queues", { name: "Rejected audit queue", source_type: "manual" });
  });
  it("rejects a self-owned queue contact in another workspace", async () => {
    await rejectedInsert("call_queue_contacts", { queue_id: "00000000-0000-4000-8000-000000000001", phone_number: "+15555550123" });
  });
  it("rejects a self-owned inbox message in another workspace", async () => {
    await rejectedInsert("inbox_messages", { direction: "outbound", channel: "email" });
  });

  it("rejects moving an owned inbox message to another workspace", async () => {
    if (!url || !token || !userId || !foreignOrg || !apiKey || !ownOrg) throw new Error("Missing signed-in draft test configuration");
    const headers = { apikey: apiKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" };
    const created = await fetch(`${url}/rest/v1/inbox_messages`, {
      method: "POST", headers,
      body: JSON.stringify({ user_id: userId, organization_id: ownOrg, direction: "outbound", channel: "email", body: "Draft permission test record", metadata: { status: "test_not_sent" } }),
    });
    expect(created.status).toBe(201);
    const [row] = await created.json();
    const moved = await fetch(`${url}/rest/v1/inbox_messages?id=eq.${row.id}`, {
      method: "PATCH", headers, body: JSON.stringify({ organization_id: foreignOrg }),
    });
    expect(moved.status).toBe(403);
    expect((await moved.json()).code).toBe("42501");
    const readback = await fetch(`${url}/rest/v1/inbox_messages?id=eq.${row.id}&select=organization_id`, { headers });
    expect(await readback.json()).toEqual([{ organization_id: ownOrg }]);
  });

  it("lets a teammate mark a shared workspace message read", async () => {
    if (!url || !token || !sharedMsg || !apiKey) throw new Error("Missing signed-in draft test configuration");
    const headers = { apikey: apiKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" };
    const marked = await fetch(`${url}/rest/v1/inbox_messages?id=eq.${sharedMsg}`, {
      method: "PATCH", headers, body: JSON.stringify({ is_read: true, is_archived: true }),
    });
    expect(marked.status).toBe(200);
    const readback = await fetch(`${url}/rest/v1/inbox_messages?id=eq.${sharedMsg}&select=is_read,is_archived,user_id`, { headers });
    const [msg] = await readback.json();
    expect(msg.is_read).toBe(true);
    expect(msg.is_archived).toBe(true);
    expect(msg.user_id).not.toBe(userId);
  });
});