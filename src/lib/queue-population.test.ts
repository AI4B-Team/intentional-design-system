import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { parseManualEntries, dedupeByPhone } from "./queue-population";

describe("queue population", () => {
  it("parses 'Name, Phone' and bare phone lines, skipping invalid ones", () => {
    expect(parseManualEntries("Ana Diaz, (813) 555-0100\n7275550199\nnot a phone\n")).toEqual([
      { contact_name: "Ana Diaz", phone_number: "(813) 555-0100" },
      { contact_name: null, phone_number: "7275550199" },
    ]);
  });
  it("removes duplicate phone numbers", () => {
    const rows = dedupeByPhone([
      { contact_name: "A", phone_number: "+1 813-555-0100" },
      { contact_name: "B", phone_number: "8135550100" },
      { contact_name: "C", phone_number: "123" },
    ]);
    expect(rows.map((r) => r.contact_name)).toEqual(["A"]);
  });
});
