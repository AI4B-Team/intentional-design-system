import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb, degrees } from "npm:pdf-lib@1.17.1";
import { EsignError } from "./esign-http.ts";
import { ESIGN_BUCKET, EsignField, EsignRecipient, sha256Hex } from "./esign-core.ts";
import type { AdminClient } from "./esign-auth.ts";

export function fieldRect(field: Pick<EsignField, "x" | "y" | "width" | "height">, pageWidth: number, pageHeight: number) {
  return {
    x: field.x * pageWidth,
    y: pageHeight - (field.y + field.height) * pageHeight,
    width: field.width * pageWidth,
    height: field.height * pageHeight,
  };
}

// Match PDF.js displayed coordinates: bake page rotation and crop boxes into
// ordinary, unrotated pages before applying fractional field overlays.
export async function normalizePdfPages(source: PDFDocument): Promise<PDFDocument> {
  const target = await PDFDocument.create();
  for (const page of source.getPages()) {
    const crop = page.getCropBox();
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    if (![0, 90, 180, 270].includes(rotation)) throw new EsignError(400, "unsupported_pdf_rotation");
    const embedded = await target.embedPage(page, { left: crop.x, bottom: crop.y, right: crop.x + crop.width, top: crop.y + crop.height });
    const swapped = rotation === 90 || rotation === 270;
    const output = target.addPage(swapped ? [crop.height, crop.width] : [crop.width, crop.height]);
    const position = rotation === 90 ? { x: 0, y: crop.width } : rotation === 180 ? { x: crop.width, y: crop.height } : rotation === 270 ? { x: crop.height, y: 0 } : { x: 0, y: 0 };
    output.drawPage(embedded, { ...position, width: crop.width, height: crop.height, rotate: degrees(-rotation) });
  }
  return target;
}

async function downloadBytes(admin: AdminClient, path: string): Promise<Uint8Array> {
  const { data, error } = await admin.storage.from(ESIGN_BUCKET).download(path);
  if (error || !data) throw new EsignError(404, "document_not_found", error?.message);
  return new Uint8Array(await data.arrayBuffer());
}

export function pdfSafeText(value: string): string {
  // Standard PDF fonts are WinAnsi. Escape unsupported code points losslessly
  // so user-provided names, titles and device strings cannot abort completion.
  return Array.from(value).map(char => {
    const code = char.codePointAt(0) ?? 0;
    return (code >= 32 && code <= 126) || (code >= 160 && code <= 255) ? char
      : code === 10 || code === 13 || code === 9 ? " " : `\\u{${code.toString(16)}}`;
  }).join("");
}
function fitText(value: string, maxLength: number): string {
  return pdfSafeText(value).slice(0, maxLength);
}

async function flattenField(admin: AdminClient, document: PDFDocument, field: EsignField, font: PDFFont) {
  if (field.value === null || field.value === "") return;
  const page = document.getPage(field.page - 1);
  if (!page) throw new EsignError(400, "invalid_field_page", `Page ${field.page} is unavailable`);
  const { width, height } = page.getSize();
  const rect = fieldRect(field, width, height);
  if (field.type === "signature" || field.type === "initials") {
    const image = await document.embedPng(await downloadBytes(admin, field.value));
    const scale = Math.min(rect.width / image.width, rect.height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    page.drawImage(image, {
      x: rect.x + (rect.width - drawWidth) / 2,
      y: rect.y + (rect.height - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });
    return;
  }
  if (field.type === "checkbox") {
    if (field.value === "true") {
      page.drawText("X", { x: rect.x + 2, y: rect.y + 2, size: Math.max(8, Math.min(14, rect.height - 2)), font, color: rgb(0, 0, 0) });
    }
    return;
  }
  const value = fitText(field.value, 500);
  const size = Math.max(7, Math.min(12, rect.height * 0.65));
  page.drawText(value, {
    x: rect.x + 2,
    y: rect.y + Math.max(1, (rect.height - size) / 2),
    size,
    font,
    color: rgb(0, 0, 0),
    maxWidth: Math.max(1, rect.width - 4),
  });
}

interface CertificateEvent {
  id: string;
  event_type: string;
  actor_email: string | null;
  ip: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface CertificateInput {
  envelopeId: string;
  title: string;
  originalSha256: string;
  signedSha256: string;
  recipients: EsignRecipient[];
  events: CertificateEvent[];
}

function wrappedLines(value: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = value.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        line = word;
      } else {
        let fragment = "";
        for (const char of word) {
          if (font.widthOfTextAtSize(fragment + char, size) > maxWidth && fragment) {
            lines.push(fragment);
            fragment = char;
          } else fragment += char;
        }
        line = fragment;
      }
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function addCertificatePages(document: PDFDocument, input: CertificateInput, font: PDFFont, bold: PDFFont) {
  let page: PDFPage = document.addPage([612, 792]);
  let y = 748;
  const write = (value: string, options: { bold?: boolean; size?: number; gap?: number } = {}) => {
    const size = options.size ?? 9;
    const selectedFont = options.bold ? bold : font;
    const lines = wrappedLines(pdfSafeText(value), selectedFont, size, 540);
    for (const line of lines) {
      if (y < 48) {
        page = document.addPage([612, 792]);
        y = 748;
      }
      page.drawText(line, { x: 36, y, size, font: selectedFont, color: rgb(0.12, 0.12, 0.14) });
      y -= size + 4;
    }
    y -= options.gap ?? 2;
  };

  write("CERTIFICATE OF COMPLETION", { bold: true, size: 18, gap: 10 });
  write(`Envelope ID: ${input.envelopeId}`, { bold: true });
  write(`Document: ${input.title}`);
  write(`Original document SHA-256: ${input.originalSha256}`);
  write(`Final signed document SHA-256 (before certificate): ${input.signedSha256}`, { gap: 10 });
  write("RECIPIENTS", { bold: true, size: 12, gap: 5 });
  for (const recipient of input.recipients) {
    write(`${recipient.name} <${recipient.email}>`, { bold: true, size: 10 });
    write(`Role: ${recipient.role} | Routing order: ${recipient.routing_order} | Status: ${recipient.status}`);
    write(`Sent (UTC): ${recipient.sent_at ?? "—"} | First viewed (UTC): ${recipient.viewed_at ?? "—"} | Last viewed (UTC): ${recipient.last_viewed_at ?? "—"} | Signed (UTC): ${recipient.signed_at ?? "—"}`);
    write(`Document opens: ${recipient.view_count ?? 0} | Signer IP: ${recipient.signer_ip ?? "—"} | User agent: ${recipient.signer_user_agent ?? "—"}`, { gap: 8 });
  }
  write("AUDIT EVENT LOG", { bold: true, size: 12, gap: 5 });
  for (const event of input.events) {
    write(`${event.created_at} | ${event.event_type} | ${event.actor_email ?? "system"}`, { bold: true });
    write(`Event ID: ${event.id} | IP: ${event.ip ?? "—"} | User agent: ${event.user_agent ?? "—"}`);
    write(`Metadata: ${JSON.stringify(event.metadata ?? {})}`, { gap: 7 });
  }
}

export async function buildCompletedDocuments(input: {
  admin: AdminClient;
  envelope: { id: string; title: string; source_pdf_path: string };
  recipients: EsignRecipient[];
  fields: EsignField[];
  events: CertificateEvent[];
}) {
  const originalBytes = await downloadBytes(input.admin, input.envelope.source_pdf_path);
  const originalSha256 = await sha256Hex(originalBytes);
  const sourceDocument = await PDFDocument.load(originalBytes);
  try {
    sourceDocument.getForm().flatten();
  } catch {
    // PDFs without AcroForm fields need no form flattening.
  }
  const signedDocument = await normalizePdfPages(sourceDocument);
  const font = await signedDocument.embedFont(StandardFonts.Helvetica);
  for (const field of input.fields) await flattenField(input.admin, signedDocument, field, font);
  const signedBytes = await signedDocument.save();
  const signedSha256 = await sha256Hex(signedBytes);
  const certificateInput = {
    envelopeId: input.envelope.id,
    title: input.envelope.title,
    originalSha256,
    signedSha256,
    recipients: input.recipients,
    events: input.events,
  };

  const certificateDocument = await PDFDocument.create();
  const certificateFont = await certificateDocument.embedFont(StandardFonts.Helvetica);
  const certificateBold = await certificateDocument.embedFont(StandardFonts.HelveticaBold);
  addCertificatePages(certificateDocument, certificateInput, certificateFont, certificateBold);
  const certificateBytes = await certificateDocument.save();

  const certificateCopy = await PDFDocument.load(certificateBytes);
  const certificatePages = await signedDocument.copyPages(certificateCopy, certificateCopy.getPageIndices());
  for (const page of certificatePages) signedDocument.addPage(page);
  const completedBytes = await signedDocument.save();
  const completedSha256 = await sha256Hex(completedBytes);
  return { completedBytes, certificateBytes, originalSha256, signedSha256, completedSha256 };
}
