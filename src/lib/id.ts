export function newId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  // Non-security fallback for extremely old runtimes; schema IDs are identifiers, not secrets.
  return 'id-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
}

export function slugify(value: string, maxLength = 48): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, maxLength) || 'item';
}
