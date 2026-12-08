import type { EsignEnvelope, EsignRecipient } from './esign-types';
export function currentRecipients(recipients: EsignRecipient[], order: EsignEnvelope['signing_order']) {
  const pending = recipients.filter(r => r.role !== 'cc' && r.status !== 'signed' && r.status !== 'declined');
  if (order === 'parallel') return pending;
  const step = Math.min(...pending.map(r => r.routing_order));
  return pending.filter(r => r.routing_order === step);
}
export function recipientLabel(recipient: EsignRecipient) {
  if (recipient.role === 'cc') return recipient.sent_at ? 'Copy Sent' : 'Will Receive Copy';
  if (recipient.status === 'viewed') return `Viewed (${recipient.view_count || 0} Opens)`;
  return recipient.status.charAt(0).toUpperCase() + recipient.status.slice(1);
}
