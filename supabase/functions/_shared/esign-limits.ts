import { EsignError } from "./esign-http.ts";
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_PAGES = 200;
export const MAX_RECIPIENTS = 20;
export function validatePdfBytes(bytes: Uint8Array) {
  if (bytes.length > MAX_PDF_BYTES) throw new EsignError(413, "pdf_too_large", "PDFs must be 25 MB or smaller.");
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new EsignError(400, "invalid_pdf", "Upload a valid PDF document.");
}
export function validatePageCount(pages: number) {
  if (!Number.isInteger(pages) || pages < 1 || pages > MAX_PDF_PAGES) throw new EsignError(400, "invalid_page_count", "PDFs must have between 1 and 200 pages.");
}
export function validateRecipientCount(count: number) {
  if (count > MAX_RECIPIENTS) throw new EsignError(400, "too_many_recipients", "An envelope supports up to 20 recipients, including copies and the sender.");
}
