import { esignDocumentUrl } from "@/lib/esign-url";
// Public recipient calls deliberately avoid the authenticated client and telemetry.
export async function signingCall<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify(body), signal: AbortSignal.timeout(120000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'signing_request_failed');
  if (data.pdf_url) data.pdf_url = esignDocumentUrl(data.pdf_url, import.meta.env.VITE_SUPABASE_URL);
  if (Array.isArray(data.completed_fields)) data.completed_fields = data.completed_fields.map((field: { image_url?: string }) => ({ ...field, ...(field.image_url ? { image_url: esignDocumentUrl(field.image_url, import.meta.env.VITE_SUPABASE_URL) } : {}) }));
  return data as T;
}
