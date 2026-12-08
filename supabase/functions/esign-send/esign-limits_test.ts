import { assertThrows } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { validatePdfBytes, validatePageCount, validateRecipientCount } from "../_shared/esign-limits.ts";
Deno.test("PDFs are capped at 25 MB including valid magic bytes", () => {
  const bytes = new Uint8Array(25 * 1024 * 1024); bytes.set(new TextEncoder().encode("%PDF-"));
  validatePdfBytes(bytes);
  const tooBig = new Uint8Array(bytes.length + 1); tooBig.set(bytes);
  assertThrows(() => validatePdfBytes(tooBig));
});
Deno.test("non-PDF payloads cannot be sent as PDFs", () => {
  assertThrows(() => validatePdfBytes(new TextEncoder().encode("<html>")));
});
Deno.test("envelopes allow 20 recipients but reject 21", () => {
  validateRecipientCount(20); assertThrows(() => validateRecipientCount(21));
});
Deno.test("PDF page count is bounded to 200", () => {
  validatePageCount(200); assertThrows(() => validatePageCount(201)); assertThrows(() => validatePageCount(0));
});
