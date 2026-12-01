import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { EmailOtpType } from '@supabase/supabase-js';

function cleanUrl(url?: string): string {
  if (!url) return '';
  return url.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
}

function sanitizeRedirectPath(path: string | null): string | null {
  if (!path) return null;
  const trimmed = path.trim();
  // Cegah open redirect: hanya izinkan path lokal yang diawali satu slash '/'
  // Tolak protocol-relative '//', backslash '\\', atau skema URL eksternal ':'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\') || trimmed.includes(':')) {
    return null;
  }
  return trimmed;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const type = requestUrl.searchParams.get('type') as EmailOtpType | null;
  const nextParam = requestUrl.searchParams.get('next');
  const errorDesc = requestUrl.searchParams.get('error_description');

  const supabaseUrl = cleanUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) || 'https://placeholder.supabase.co';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

  const cookieStore = await cookies();
  const cookiesToApply: Array<{ name: string; value: string; options?: any }> = [];

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach((c) => cookiesToApply.push(c));
      },
    },
  });

  const redirectWithCookies = (targetPath: string) => {
    const response = NextResponse.redirect(new URL(targetPath, requestUrl.origin));
    cookiesToApply.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });
    return response;
  };

  let lastError: string | null = null;

  // 1. Jika Supabase mengirim token_hash + type (mis. template email custom / OTP recovery)
  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      let targetPath = sanitizeRedirectPath(nextParam);
      if (!targetPath) {
        if (type === 'recovery') {
          targetPath = '/reset-password';
        } else {
          const role = data?.user?.user_metadata?.role || 'employee';
          targetPath = role === 'director' ? '/director' : role === 'finance' ? '/finance' : '/employee';
        }
      }
      return redirectWithCookies(targetPath);
    }
    lastError = error.message;
  }

  // 2. Jika Supabase mengirim PKCE ?code=...
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      let targetPath = sanitizeRedirectPath(nextParam);
      if (!targetPath) {
        const user = data?.user;
        const role = user?.user_metadata?.role || 'employee';
        targetPath = role === 'director' ? '/director' : role === 'finance' ? '/finance' : '/employee';
      }
      return redirectWithCookies(targetPath);
    }
    lastError = error.message;
  }

  // Redirect to login with detailed error parameter if code/token is invalid or expired
  const message =
    errorDesc ||
    (lastError
      ? `Tautan konfirmasi atau reset tidak valid atau telah kedaluwarsa (${lastError})`
      : 'Tautan konfirmasi atau reset tidak valid atau telah kedaluwarsa');
  return NextResponse.redirect(
    new URL(`/login?error=${encodeURIComponent(message)}`, requestUrl.origin)
  );
}
