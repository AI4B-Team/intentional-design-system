import { assertEquals, assertNotEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { currentRoutingGroup, generateAccessToken, sha256Hex } from "../_shared/esign-core.ts";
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
