import { describe, expect, it } from 'vitest';
import { fieldComplete, initialValues, signingError, type SigningField, type SigningSession } from './signing-state';
import { currentRecipients, recipientLabel } from '../esign-status';
import type { EsignRecipient } from '../esign-types';
const field = (type: SigningField['type']): SigningField => ({ id: 'f', recipient_id: 'a', type, required: true, page: 1, x: .1, y: .2, width: .3, height: .1, label: null, value: null });
const recipient = (id: string, routing_order: number, status: EsignRecipient['status'] = 'pending', role: EsignRecipient['role'] = 'signer') => ({ id, routing_order, status, role }) as EsignRecipient;
describe('recipient signing rules', () => {
  it('prefills name, email and the UTC signing date', () => {
    const session = { recipient: { name: 'Alex Example', email: 'alex@example.com' }, fields: ['name','email','date_signed'].map((t,i) => ({ ...field(t as SigningField['type']), id: String(i) })) } as SigningSession;
    expect(initialValues(session, new Date('2026-12-08T05:21:00Z'))).toEqual({ '0': 'Alex Example', '1': 'alex@example.com', '2': '2026-12-08' });
  });
  it('requires an applied image for signatures and initials', () => {
    for (const type of ['signature','initials'] as const) {
      expect(fieldComplete(field(type), { f: 'typed text' }, {})).toBe(false);
      expect(fieldComplete(field(type), {}, { f: 'data:image/png;base64,adopted' })).toBe(true);
    }
  });
  it('requires an affirmative checkbox value', () => {
    expect(fieldComplete(field('checkbox'), { f: 'false' }, {})).toBe(false);
    expect(fieldComplete(field('checkbox'), { f: 'true' }, {})).toBe(true);
  });
  it('keeps sender in the middle and never activates B before sender signs', () => {
    const rows = [recipient('A',1),recipient('sender',2),recipient('B',3),recipient('cc',1,'pending','cc')];
    expect(currentRecipients(rows,'sequential').map(r=>r.id)).toEqual(['A']);
    rows[0].status='signed';
    expect(currentRecipients(rows,'sequential').map(r=>r.id)).toEqual(['sender']);
    rows[1].status='signed';
    expect(currentRecipients(rows,'sequential').map(r=>r.id)).toEqual(['B']);
  });
  it('supports parallel recipients within a sequential step', () => {
    expect(currentRecipients([recipient('A',1),recipient('B',1),recipient('C',2)],'sequential').map(r=>r.id)).toEqual(['A','B']);
  });
  it('CC receives a copy, not a signing step', () => {
    const cc = recipient('cc',1,'pending','cc');
    expect(currentRecipients([cc],'parallel')).toEqual([]);
    expect(recipientLabel(cc)).toBe('Will Receive Copy');
    expect(recipientLabel({ ...cc, sent_at: '2026-12-08T05:21:00Z' })).toBe('Copy Sent');
  });
  it('maps terminal states without exposing technical token errors', () => {
    expect(signingError('envelope_voided').title).toBe('Request Voided');
    expect(signingError('envelope_completed').title).toBe('Document Completed');
    expect(signingError('recipient_signed').title).toBe('Already Signed');
    expect(signingError('signing_token_expired').title).toBe('Link Expired');
    expect(signingError('not_recipients_turn').message).toBe("You'll get an email when it's your turn.");
  });
});
