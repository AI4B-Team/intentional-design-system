import { assertEquals, assertThrows } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { decodePngDataUrl, prepareFieldValues } from "../_shared/esign-fields.ts";
import type { EsignField, EsignRecipient } from "../_shared/esign-core.ts";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const recipient = { id: "recipient-1", name: "Test Seller", email: "seller@example.com" } as EsignRecipient;
const field = (overrides: Partial<EsignField>): EsignField => ({
  id: "field-1", envelope_id: "envelope-1", recipient_id: recipient.id, type: "text", page: 1,
  x: 0.1, y: 0.1, width: 0.3, height: 0.1, required: true, label: "Legal Name", value: null, filled_at: null, ...overrides,
});

Deno.test("PNG validation accepts a bounded PNG data URL", () => {
  const bytes = decodePngDataUrl(PNG);
  assertEquals(bytes[0], 137);
  assertEquals(bytes[1], 80);
});

Deno.test("PNG validation rejects a non-PNG payload", () => {
  assertThrows(() => decodePngDataUrl("data:image/png;base64,SGVsbG8="));
});

Deno.test("required signature fields require an image", () => {
  assertThrows(() => prepareFieldValues({ fields: [field({ type: "signature" })], recipient, values: {}, images: {} }));
});

Deno.test("submission rejects fields belonging to another recipient", () => {
  assertThrows(() => prepareFieldValues({ fields: [field({})], recipient, values: { "other-field": "bad" }, images: {} }));
});

Deno.test("date, name, email, and signature values are prepared deterministically", () => {
  const fields = [field({ id: "date", type: "date_signed" }), field({ id: "name", type: "name" }), field({ id: "email", type: "email" }), field({ id: "signature", type: "signature" })];
  const prepared = prepareFieldValues({ fields, recipient, values: {}, images: { signature: PNG }, now: new Date("2026-12-08T05:00:00Z") });
  assertEquals(prepared.find((item) => item.fieldId === "date")?.value, "2026-12-08");
  assertEquals(prepared.find((item) => item.fieldId === "name")?.value, "Test Seller");
  assertEquals(prepared.find((item) => item.fieldId === "email")?.value, "seller@example.com");
  assertEquals(prepared.find((item) => item.fieldId === "signature")?.value, "stored_image");
});
