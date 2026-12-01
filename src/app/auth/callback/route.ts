import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { EmailOtpType } from '@supabase/supabase-js';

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

  const supabase = await createClient();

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
      return NextResponse.redirect(new URL(targetPath, requestUrl.origin));
    }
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

      const redirectUrl = new URL(targetPath, requestUrl.origin);
      return NextResponse.redirect(redirectUrl);
    }
  }

  // Redirect to login with error parameter if code/token is invalid or expired
  const message =
    errorDesc || 'Tautan konfirmasi atau reset tidak valid atau telah kedaluwarsa';
  return NextResponse.redirect(
    new URL(`/login?error=${encodeURIComponent(message)}`, requestUrl.origin)
  );
}
