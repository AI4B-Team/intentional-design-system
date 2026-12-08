import { assertEquals, assertNotEquals, assertThrows } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { assertRecipientsTurn, recipientDispatchState, currentRoutingGroup, generateAccessToken, sha256Hex } from "../_shared/esign-core.ts";
import type { EsignRecipient } from "../_shared/esign-core.ts";

const recipient = (id: string, order: number, status: EsignRecipient["status"] = "pending", role: EsignRecipient["role"] = "signer") => ({ id, routing_order: order, status, role }) as EsignRecipient;

Deno.test("access tokens contain 32 random bytes and only their SHA-256 hash is persistable", async () => {
  const first = generateAccessToken();
  const second = generateAccessToken();
  assertEquals(first.length, 43);
  assertNotEquals(first, second);
  const hash = await sha256Hex(first);
  assertEquals(hash.length, 64);
  assertNotEquals(hash, first);
  assertEquals(hash, await sha256Hex(first));
});

Deno.test("sequential routing emails every recipient in the earliest unsigned group", () => {
  const recipients = [recipient("first", 1, "signed"), recipient("second", 2), recipient("third", 2), recipient("later", 3)];
  assertEquals(currentRoutingGroup(recipients, "sequential").map((item) => item.id), ["second", "third"]);
});

Deno.test("parallel routing includes every unsigned participant but excludes cc", () => {
  const recipients = [recipient("first", 1), recipient("second", 3), recipient("cc", 1, "pending", "cc")];
  assertEquals(currentRoutingGroup(recipients, "parallel").map((item) => item.id), ["first", "second"]);
});

Deno.test("approvers follow the same sequential routing step as signers", () => {
  const recipients = [recipient("signer", 1, "signed"), recipient("approver", 2, "pending", "approver"), recipient("later", 3)];
  assertEquals(currentRoutingGroup(recipients, "sequential").map((item) => item.id), ["approver"]);
});

Deno.test("an auto-signed sender advances immediately to the next routing group", () => {
  const recipients = [recipient("sender", 1, "signed"), recipient("buyer", 2), recipient("seller", 2), recipient("cc", 2, "pending", "cc")];
  assertEquals(currentRoutingGroup(recipients, "sequential").map((item) => item.id), ["buyer", "seller"]);
});

Deno.test("signing sessions reject a future signer and all CC recipients", () => {
  const envelope = { signing_order: "sequential" } as Parameters<typeof assertRecipientsTurn>[0];
  const recipients = [recipient("current", 1), recipient("future", 2), recipient("copy", 1, "pending", "cc")];
  assertThrows(() => assertRecipientsTurn(envelope, recipients[1], recipients));
  assertThrows(() => assertRecipientsTurn(envelope, recipients[2], recipients));
});

Deno.test("resending a viewed request preserves its first sent time and viewed status", () => {
  const viewed = { ...recipient("viewed", 1, "viewed"), viewed_at: "2026-12-08T05:21:00Z", sent_at: "2026-12-08T04:00:00Z" };
  assertEquals(recipientDispatchState(viewed, "2026-12-08T06:00:00Z"), { status: "viewed", sent_at: "2026-12-08T04:00:00Z" });
});
