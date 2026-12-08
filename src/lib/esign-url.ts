// Signed storage URLs may use an internal service origin behind a preview proxy.
// Keep the signed path/query intact and resolve only internal URLs against the app's configured service.
export function esignDocumentUrl(value: string, serviceUrl: string): string {
  const url = new URL(value);
  if (!['127.0.0.1', 'localhost', 'kong'].includes(url.hostname)) return value;
  if (!url.pathname.startsWith('/storage/v1/')) return value;
  return `${serviceUrl.replace(/\/$/, '')}${url.pathname}${url.search}`;
}
