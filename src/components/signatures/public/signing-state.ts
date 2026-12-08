export type SigningField = {
  id: string; recipient_id: string; type: 'signature' | 'initials' | 'date_signed' | 'text' | 'checkbox' | 'name' | 'email';
  page: number; x: number; y: number; width: number; height: number; required: boolean; label: string | null; value: string | null;
  image_url?: string; recipient?: { name: string; role: string };
};
export type SigningSession = {
  envelope: { id: string; title: string; message: string | null; page_count: number };
  organization_name: string; recipient: { id: string; name: string; email: string };
  fields: SigningField[]; completed_fields: SigningField[]; pdf_url: string;
};
export function initialValues(session: SigningSession, now = new Date()): Record<string, string> {
  return Object.fromEntries(session.fields.map(f => [f.id, f.type === 'date_signed' ? now.toISOString().slice(0, 10) : f.type === 'name' ? session.recipient.name : f.type === 'email' ? session.recipient.email : f.value ?? '']));
}
export function fieldComplete(field: SigningField, values: Record<string, string>, images: Record<string, string>): boolean {
  if (field.type === 'signature' || field.type === 'initials') return Boolean(images[field.id]);
  if (field.type === 'checkbox') return values[field.id] === 'true';
  return Boolean(values[field.id]?.trim());
}
export function signingError(code: string): { title: string; message: string } {
  if (code.includes('not_recipients_turn')) return { title: 'Not Your Turn Yet', message: "You'll get an email when it's your turn." };
  if (code.includes('voided')) return { title: 'Request Voided', message: 'The sender has canceled this signature request.' };
  if (code.includes('completed')) return { title: 'Document Completed', message: 'All parties have signed this document. Check your email for the completed copy.' };
  if (code.includes('recipient_signed')) return { title: 'Already Signed', message: "You're done — you'll receive a copy by email when all parties have signed." };
  if (code.includes('declined')) return { title: 'Request Declined', message: 'This signature request has been declined. Contact the sender for next steps.' };
  if (code.includes('expired')) return { title: 'Link Expired', message: 'This signing link has expired. Ask the sender for a new request.' };
  if (code.includes('invalid_signing_token')) return { title: 'Invalid Signing Link', message: 'This link is invalid or has been replaced. Ask the sender for a fresh link.' };
  return { title: 'Unable To Open Document', message: 'Please try again, or contact the sender if the problem continues.' };
}
