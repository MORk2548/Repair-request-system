// where to go after signing in; only a path on this site, so a crafted link cannot send the user elsewhere
export function returnPath(next: string | string[] | undefined): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/tickets';
}
