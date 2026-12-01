import { createServerClient } from '@supabase/ssr';
import type { Database } from '@repair/api';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAnonKey, supabaseUrl } from './lib/env';

const PUBLIC_PATHS = ['/login', '/auth/confirm'];

// Next puts the nonce it finds in the request's policy on its own scripts; 'strict-dynamic' lets those load the rest
const contentSecurityPolicy = (nonce: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}`,
    // React style props are inline styles
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabaseUrl}`,
    "font-src 'self'",
    `connect-src 'self' ${supabaseUrl} ${supabaseUrl.replace(/^http/, 'ws')}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

export async function middleware(request: NextRequest) {
  const csp = contentSecurityPolicy(btoa(crypto.randomUUID()));
  request.headers.set('Content-Security-Policy', csp);
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  let target: string | null = null;
  if (!user) target = PUBLIC_PATHS.includes(path) ? null : '/login';
  else if (path === '/' || path === '/login') target = '/tickets';
  if (!target) {
    response.headers.set('Content-Security-Policy', csp);
    return response;
  }

  const url = new URL(target, request.url);
  // a scanned equipment label must still open its form after signing in
  if (target === '/login' && path !== '/') url.searchParams.set('next', path + request.nextUrl.search);
  const redirect = NextResponse.redirect(url);
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icon.svg).*)'],
};
