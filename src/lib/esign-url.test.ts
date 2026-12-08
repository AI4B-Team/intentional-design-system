import { expect, it } from 'vitest';
import { esignDocumentUrl } from './esign-url';
it('keeps signed paths and token queries intact behind a preview proxy', () => {
  expect(esignDocumentUrl('http://127.0.0.1:8001/storage/v1/object/sign/esign-documents/doc?token=example', 'https://preview.example/_port_8001')).toBe('https://preview.example/_port_8001/storage/v1/object/sign/esign-documents/doc?token=example');
});
it('does not rewrite hosted storage URLs or unrelated local paths', () => {
  const hosted='https://project.supabase.co/storage/v1/object/sign/doc?token=example';
  expect(esignDocumentUrl(hosted,'https://preview.example')).toBe(hosted);
  expect(esignDocumentUrl('http://localhost/not-storage','https://preview.example')).toBe('http://localhost/not-storage');
});
