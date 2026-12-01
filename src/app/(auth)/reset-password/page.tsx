'use client';

import { useState, useEffect, useTransition, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import Link from 'next/link';
import NeonVortexLoader from '@/components/ui/NeonVortexLoader';
import PasswordStrengthIndicator from '@/components/auth/PasswordStrengthIndicator';

function ResetPasswordContent() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);

  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [hasValidSession, setHasValidSession] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let isMounted = true;
    const supabase = createClient();

    const verifyRecoverySession = async () => {
      try {
        if (typeof window !== 'undefined') {
          const searchParams = new URLSearchParams(window.location.search);
          const hashStr = window.location.hash.startsWith('#')
            ? window.location.hash.substring(1)
            : window.location.hash;
          const hashParams = new URLSearchParams(hashStr);

          // 0. Tangani error langsung dari URL (query atau hash) jika ada
          const urlErrorDesc =
            searchParams.get('error_description') || hashParams.get('error_description');
          if (urlErrorDesc) {
            if (isMounted) {
              setError(urlErrorDesc);
              setHasValidSession(false);
              setIsCheckingSession(false);
            }
            return;
          }

          // 1. Tangani implicit flow (#access_token=...&refresh_token=...)
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          if (accessToken && refreshToken) {
            const { data: sessionData, error: setSessionError } =
              await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
            if (!setSessionError && sessionData?.session && isMounted) {
              window.history.replaceState(null, '', window.location.pathname);
              setHasValidSession(true);
              setIsCheckingSession(false);
              return;
            }
          }

          // 2. Tangani token_hash + type=recovery (?token_hash=...&type=recovery)
          const tokenHash = searchParams.get('token_hash');
          const typeParam = searchParams.get('type');
          if (tokenHash && typeParam === 'recovery') {
            const { data: otpData, error: otpError } = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: 'recovery',
            });
            if (!otpError && otpData?.session && isMounted) {
              window.history.replaceState(null, '', window.location.pathname);
              setHasValidSession(true);
              setIsCheckingSession(false);
              return;
            }
          }

          // 3. Tangani PKCE ?code=...
          const code = searchParams.get('code');
          if (code) {
            const { data: codeData, error: codeError } =
              await supabase.auth.exchangeCodeForSession(code);
            if (!codeError && codeData?.session && isMounted) {
              window.history.replaceState(null, '', window.location.pathname);
              setHasValidSession(true);
              setIsCheckingSession(false);
              return;
            }
          }
        }

        // 4. Cek sesi aktif yang sudah ditukar melalui /auth/callback
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session && isMounted) {
          setHasValidSession(true);
          setIsCheckingSession(false);
          return;
        }

        // 5. Fallback: beri toleransi 1 detik untuk inisialisasi cookie
        setTimeout(async () => {
          if (!isMounted) return;
          const {
            data: { session: retrySession },
          } = await supabase.auth.getSession();

          if (retrySession) {
            setHasValidSession(true);
          } else {
            setHasValidSession(false);
          }
          setIsCheckingSession(false);
        }, 1000);
      } catch {
        if (isMounted) {
          setHasValidSession(false);
          setIsCheckingSession(false);
        }
      }
    };

    verifyRecoverySession();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (password.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.');
      return;
    }

    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSymbol = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password);

    if (!hasUpper || !hasLower || !hasNumber || !hasSymbol) {
      setError('Kata sandi baru harus memuat kombinasi huruf besar, huruf kecil, angka, dan simbol.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    startTransition(async () => {
      try {
        const supabase = createClient();
        const { error: updateErr } = await supabase.auth.updateUser({
          password,
        });

        if (updateErr) {
          setError(updateErr.message || 'Gagal memperbarui kata sandi.');
          return;
        }

        setSuccess('Kata sandi Anda berhasil diperbarui! Mengalihkan ke halaman masuk...');

        // Logout sesi recovery agar user login bersih dengan password barunya
        await supabase.auth.signOut();

        setTimeout(() => {
          router.push('/login?reset=success');
        }, 1800);
      } catch (err: any) {
        setError(err.message || 'Terjadi kesalahan sistem.');
      }
    });
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-black flex flex-col justify-center items-center p-4 transition-colors duration-200">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="flex items-center justify-center mb-3">
            <img
              src="/ouffice-logo-white.png"
              alt="Ouffice.co.id"
              className="logo-dark h-16 sm:h-20 w-auto object-contain"
            />
            <img
              src="/ouffice-logo.png"
              alt="Ouffice.co.id"
              className="logo-light h-16 sm:h-20 w-auto object-contain"
            />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Atur Ulang Kata Sandi
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-1">
            Buat kata sandi baru untuk akun Ouffice Anda
          </p>
        </div>

        {/* Card */}
        <div className="bg-white dark:bg-[#0a0a0a] border border-slate-200/80 dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.15)] dark:shadow-[0_0_50px_rgba(234,88,12,0.12)]">
          {isCheckingSession ? (
            <div className="py-10 text-center flex flex-col items-center justify-center">
              <NeonVortexLoader
                size="md"
                label="Memverifikasi Sesi..."
                sublabel="Memeriksa tautan pemulihan kata sandi"
              />
            </div>
          ) : !hasValidSession && !success ? (
            <div className="py-4 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 bg-clip-padding flex items-center justify-center text-amber-500 mx-auto">
                <AlertCircle className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Sesi Pemulihan Tidak Ditemukan
                </h3>
                <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
                  Tautan reset kata sandi mungkin tidak valid, sudah pernah digunakan, atau telah kedaluwarsa. Silakan minta tautan baru dari halaman login.
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-white text-xs font-bold transition cursor-pointer preserve-white"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali ke Halaman Masuk</span>
              </Link>
            </div>
          ) : (
            <div>
              {/* Icon & Title */}
              <div className="text-center mb-5">
                <div className="w-12 h-12 rounded-2xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/30 bg-clip-padding flex items-center justify-center text-orange-500 mx-auto mb-3">
                  <KeyRound className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Kata Sandi Baru
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  Minimal 8 karakter dengan kombinasi huruf kapital, huruf kecil, angka, dan simbol.
                </p>
              </div>

              {/* Feedback Alert */}
              {error && (
                <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="mb-4 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-500 dark:text-emerald-400" />
                  <span className="font-semibold leading-relaxed">{success}</span>
                </div>
              )}

              {!success && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Kata Sandi Baru */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-zinc-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        placeholder="Masukkan kata sandi baru"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onFocus={() => setIsPasswordFocused(true)}
                        onBlur={() => setIsPasswordFocused(false)}
                        className="w-full pl-10 pr-10 py-3 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                      />
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-zinc-400 hover:text-orange-500 p-1 cursor-pointer"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Level Kekuatan Sandi & Rekomendasi Kombinasi (Muncul hanya saat kolom difokuskan) */}
                    {isPasswordFocused && (
                      <div className="mt-2.5">
                        <PasswordStrengthIndicator password={password} />
                      </div>
                    )}
                  </div>

                  {/* Konfirmasi Kata Sandi Baru */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      Ulangi Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-zinc-400" />
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        placeholder="Ulangi kata sandi baru"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full pl-10 pr-10 py-3 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-zinc-400 hover:text-orange-500 p-1 cursor-pointer"
                        tabIndex={-1}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isPending}
                    className="w-full mt-2 py-3 px-4 bg-gradient-to-r from-orange-600 via-orange-500 to-amber-400 hover:from-orange-500 hover:to-amber-300 text-white font-bold rounded-full shadow-lg shadow-orange-500/25 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer active:scale-[0.98]"
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyimpan Kata Sandi...</span>
                      </>
                    ) : (
                      <>
                        <span>Simpan Kata Sandi Baru</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Back to Login Link */}
              <div className="mt-5 pt-4 border-t border-slate-200 dark:border-zinc-800 text-center">
                <Link
                  href="/login"
                  className="text-xs text-slate-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Halaman Masuk</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-100 dark:bg-black flex flex-col items-center justify-center p-6">
          <NeonVortexLoader
            size="md"
            label="Memuat Pemulihan Akun..."
          />
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
