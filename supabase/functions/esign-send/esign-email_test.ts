import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { sendEsignEmail } from "../_shared/esign-email.ts";

Deno.test("email delivery explicitly reports missing configuration", async () => {
  const oldKey = Deno.env.get("RESEND_API_KEY");
  const oldFrom = Deno.env.get("ESIGN_FROM_EMAIL");
  Deno.env.delete("RESEND_API_KEY");
  Deno.env.delete("ESIGN_FROM_EMAIL");
  try {
    const result = await sendEsignEmail({ to: "signer@example.com", subject: "Test", text: "Test", html: "<p>Test</p>" });
    assertEquals(result, { status: "not_configured", missing: ["RESEND_API_KEY", "ESIGN_FROM_EMAIL"] });
  } finally {
    if (oldKey) Deno.env.set("RESEND_API_KEY", oldKey);
    if (oldFrom) Deno.env.set("ESIGN_FROM_EMAIL", oldFrom);
  }
});
