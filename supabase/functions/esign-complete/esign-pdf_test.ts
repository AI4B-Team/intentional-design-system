import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { fieldRect, pdfSafeText } from "../_shared/esign-pdf.ts";

Deno.test("top-left fractional field coordinates convert to PDF bottom-left points", () => {
  const rect = fieldRect({ x: 0.1, y: 0.2, width: 0.3, height: 0.1 }, 600, 800);
  assertEquals(rect, { x: 60, y: 560, width: 180, height: 80 });
});

Deno.test("Unicode titles and audit device strings cannot crash WinAnsi PDF certificates", () => {
  assertEquals(pdfSafeText("A → Sender → B 👋"), "A \\u{2192} Sender \\u{2192} B \\u{1f44b}");
});

Deno.test("rotated and mixed-size PDF pages normalize to the displayed page size", async () => {
  const { PDFDocument, degrees } = await import("npm:pdf-lib@1.17.1");
  const { normalizePdfPages } = await import("../_shared/esign-pdf.ts");
  const source = await PDFDocument.create();
  for (const rotation of [0, 90, 180, 270]) {
    const page = source.addPage([600, 800]); page.drawText("Rotation test"); page.setRotation(degrees(rotation));
  }
  source.addPage([400, 500]).drawText("Small page");
  const output = await normalizePdfPages(source);
  assertEquals(output.getPages().map(page => [page.getWidth(), page.getHeight(), page.getRotation().angle]), [[600,800,0],[800,600,0],[600,800,0],[800,600,0],[400,500,0]]);
});
