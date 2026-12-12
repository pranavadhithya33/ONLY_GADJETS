import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'

const SITE_DISABLED = process.env.SITE_ENABLED !== 'true';

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" href="data:," />
  <title>404: NOT_FOUND</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #ffffff;
      --fg: #171717;
      --muted: #666666;
      --border: #eaeaea;
      --card-bg: #fafafa;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0a0a0a;
        --fg: #ededed;
        --muted: #a1a1aa;
        --border: #27272a;
        --card-bg: #111111;
      }
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { height: 100%; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background-color: var(--bg);
      color: var(--fg);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      -webkit-font-smoothing: antialiased;
    }
    .container {
      width: 100%;
      max-width: 560px;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 28px 32px;
      background: var(--bg);
    }
    .header {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 12px;
    }
    .status {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .colon { color: var(--muted); }
    .code-title {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
      font-size: 16px;
      font-weight: 600;
    }
    .message {
      font-size: 14px;
      line-height: 1.6;
      color: var(--muted);
      margin-bottom: 20px;
    }
    .details {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 12px 14px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
      font-size: 12px;
      line-height: 1.7;
      color: var(--muted);
    }
    .details strong {
      color: var(--fg);
      font-weight: 500;
    }
  </style>
</head>
<body>
  <main class="container" role="main">
    <div class="header">
      <span class="status">404</span>
      <span class="colon">:</span>
      <span class="code-title">NOT_FOUND</span>
    </div>
    <p class="message">This page could not be found. The requested site is unavailable or no longer exists.</p>
    <div class="details">
      <div><strong>Code:</strong> NOT_FOUND</div>
      <div><strong>Status:</strong> 404 Not Found</div>
    </div>
  </main>
</body>
</html>`;

export async function middleware(request) {
  if (SITE_DISABLED) {
    const accept = request.headers.get('accept') || '';
    if (request.nextUrl.pathname.startsWith('/api') && !accept.includes('text/html')) {
      return NextResponse.json(
        { error: 'NOT_FOUND', message: '404: NOT_FOUND' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return new NextResponse(NOT_FOUND_HTML, {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Only execute Supabase auth check if auth cookies exist or route is protected
  const hasAuthCookie = request.cookies.getAll().some(c => c.name.includes('sb-') || c.name.includes('auth'));
  const isUserProtected = request.nextUrl.pathname.startsWith('/profile') || request.nextUrl.pathname.startsWith('/account');

  if (supabaseUrl && supabaseAnonKey && (hasAuthCookie || isUserProtected)) {
    try {
      const supabase = createServerClient(
        supabaseUrl,
        supabaseAnonKey,
        {
          cookies: {
            get(name) {
              return request.cookies.get(name)?.value
            },
            set(name, value, options) {
              request.cookies.set({
                name,
                value,
                ...options,
              })
              response = NextResponse.next({
                request: {
                  headers: request.headers,
                },
              })
              response.cookies.set({
                name,
                value,
                ...options,
              })
            },
            remove(name, options) {
              request.cookies.set({
                name,
                value: '',
                ...options,
              })
              response = NextResponse.next({
                request: {
                  headers: request.headers,
                },
              })
              response.cookies.set({
                name,
                value: '',
                ...options,
              })
            },
          },
        }
      )

      await supabase.auth.getSession()
    } catch (err) {
      console.error('Middleware auth error:', err)
    }
  }

  // Protect /admin routes (except login page)
  if (request.nextUrl.pathname.startsWith('/admin') && !request.nextUrl.pathname.startsWith('/admin/login')) {
    const adminToken = request.cookies.get('admin_token')?.value;
    if (!adminToken) {
      return NextResponse.redirect(new URL('/admin/login', request.url))
    }
  }

  // Protect /api/admin routes (except verify route)
  if (request.nextUrl.pathname.startsWith('/api/admin') && !request.nextUrl.pathname.startsWith('/api/admin/verify')) {
    const adminToken = request.cookies.get('admin_token')?.value || request.headers.get('x-admin-token');
    if (!adminToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  return response
}

export const config = {
  matcher: [
    '/:path*',
  ],
}
