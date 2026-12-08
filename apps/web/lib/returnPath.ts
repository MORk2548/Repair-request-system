// where to go after signing in; only a path on this site, so a crafted link cannot send the user elsewhere
export function returnPath(next: string | string[] | undefined): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return '/tickets';
  // the URL parser drops tabs and newlines and reads \ as /, so judge the path the way the browser will
  const base = 'http://site.invalid';
  const url = new URL(next, base);
  return url.origin === base ? url.pathname + url.search + url.hash : '/tickets';
}
