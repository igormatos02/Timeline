// Addresses of the public pages, apart from the pages themselves (which are loaded on demand)

// Public paths of the legal pages (Portuguese and English aliases)
export const LegalPath = Object.freeze({
  PRIVACY: ['/privacidade', '/privacy'],
  DELETE_ACCOUNT: ['/eliminar-conta', '/delete-account'],
  TERMS: ['/termos', '/terms'],
  DPA: ['/dpa', '/acordo-tratamento-dados']
});

/** Resolves the legal page for the current URL path (or null for the regular app). */
export function getLegalPage(pathname) {
  const path = String(pathname || '').replace(/\/$/, '').toLowerCase();
  if (LegalPath.PRIVACY.includes(path)) return 'privacy';
  if (LegalPath.DELETE_ACCOUNT.includes(path)) return 'deleteAccount';
  if (LegalPath.TERMS.includes(path)) return 'terms';
  if (LegalPath.DPA.includes(path)) return 'dpa';
  return null;
}

// Public pages: /recibo/<code> (also /receipt/<code>)
export const RECEIPT_PATHS = ['recibo', 'receipt'];

/** Receipt code in a public path (/recibo/<code>), '' for the page without code, null when it is another page. */
export function receiptCodeFromPath(pathname) {
  const [first, code] = String(pathname || '').split('/').filter(Boolean);
  if (!RECEIPT_PATHS.includes(first)) return null;
  return decodeURIComponent(code || '');
}
