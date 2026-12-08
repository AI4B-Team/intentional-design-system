import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { fieldRect } from "../_shared/esign-pdf.ts";

Deno.test("top-left fractional field coordinates convert to PDF bottom-left points", () => {
  const rect = fieldRect({ x: 0.1, y: 0.2, width: 0.3, height: 0.1 }, 600, 800);
  assertEquals(rect, { x: 60, y: 560, width: 180, height: 80 });
});
