'use client';

import { useState, useTransition, Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { signIn, signUp, requestPasswordReset } from '@/actions/auth';
import { authClient } from '@/lib/auth-client';
import { UserRole, DEPARTMENT_OPTIONS } from '@/types/database';
import NeonVortexLoader from '@/components/ui/NeonVortexLoader';
import {
  Lock,
  Mail,
  User,
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Send,
  Eye,
  EyeOff,
  Briefcase,
} from 'lucide-react';

function LoginContent() {
  const searchParams = useSearchParams();
  const [isRegister, setIsRegister] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('employee');
  const [department, setDepartment] = useState('Staff Operasional');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [resetEmailSent, setResetEmailSent] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Password strength checks for register
  const passMinLength = passwordInput.length >= 8;
  const passHasUpper = /[A-Z]/.test(passwordInput);
  const passHasLower = /[a-z]/.test(passwordInput);
  const passHasNumber = /[0-9]/.test(passwordInput);
  const passHasSymbol = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(passwordInput);
  const isPasswordStrong =
    passMinLength && passHasUpper && passHasLower && passHasNumber && passHasSymbol;

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    if (newRole === 'director') {
      setDepartment('Director');
    } else if (newRole === 'finance') {
      setDepartment('Finance');
    }
  };

  // Load Remember Me email on mount
  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem('ourem_remember_email');
      if (savedEmail) {
        setEmailInput(savedEmail);
        setRememberMe(true);
      }
    } catch {}
  }, []);

  // Handle URL query parameters (e.g. ?reset=success or ?error=...)
  useEffect(() => {
    const resetParam = searchParams.get('reset');
    const errorParam = searchParams.get('error');

    if (resetParam === 'success') {
      setSuccess(
        'Kata sandi Anda berhasil diperbarui! Silakan masuk menggunakan kata sandi baru.'
      );
    } else if (errorParam) {
      setError(decodeURIComponent(errorParam));
    }
  }, [searchParams]);

  const isSupabaseConfigured =
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('your-project') &&
    process.env.NEXT_PUBLIC_SUPABASE_URL.startsWith('https://');

  const switchMode = (registerMode: boolean) => {
    setIsRegister(registerMode);
    setIsForgotPassword(false);
    setError(null);
    setSuccess(null);
    setPasswordInput('');
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const form = e.currentTarget;
    const formData = new FormData(form);
    formData.set('role', role);
    formData.set('department', department);

    startTransition(async () => {
      try {
        if (isForgotPassword) {
          formData.set('origin', typeof window !== 'undefined' ? window.location.origin : '');
          const res = await requestPasswordReset(null, formData);
          if (res?.error) {
            setError(res.error);
          } else if (res?.success) {
            setSuccess(res.success);
            setResetEmailSent(res.email || emailInput);
          }
        } else if (isRegister) {
          if (!isPasswordStrong) {
            setError(
              'Kata sandi harus minimal 8 karakter dan memuat kombinasi huruf besar, huruf kecil, angka, serta simbol khusus.'
            );
            return;
          }
          formData.set('origin', typeof window !== 'undefined' ? window.location.origin : '');
          const res = await signUp(null, formData);
          if (res?.error) {
            setError(res.error);
          } else if (res?.success) {
            setSuccess(res.success);
            setIsRegister(false);
          }
        } else {
          // Handle Remember Me storage
          try {
            if (rememberMe && emailInput) {
              localStorage.setItem('ourem_remember_email', emailInput);
            } else {
              localStorage.removeItem('ourem_remember_email');
            }
          } catch {}

          // Execute Supabase Login & Better Auth Sentinel Telemetry in parallel
          const [rawRes] = await Promise.all([
            signIn(null, formData),
            authClient.signIn
              .email({
                email: emailInput,
                password: passwordInput,
                rememberMe,
              })
              .catch(() => null),
          ]);

          const res = rawRes as { error?: string; success?: boolean; redirectUrl?: string } | undefined;

          if (res?.error) {
            setError(res.error);
          } else if (res?.success && res?.redirectUrl) {
            // Keep overlay visible while browser navigates
            window.location.href = res.redirectUrl;
            return;
          }
        }
      } catch (err: any) {
        if (
          err?.message === 'NEXT_REDIRECT' ||
          err?.digest?.startsWith('NEXT_REDIRECT')
        ) {
          throw err;
        }
        setError(err?.message || 'Terjadi kesalahan koneksi atau server.');
      }
    });
  };

  const renderFeedback = () => (
    <>
      {!isSupabaseConfigured && (
        <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2 text-left">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
          <div>
            <span className="font-bold block">Supabase Belum Dihubungkan</span>
            <span className="text-[11px] opacity-85">
              Isi URL & Key asli di <code className="bg-black/10 dark:bg-black/50 px-1 rounded font-mono">.env.local</code>.
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2 text-left">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-start gap-2 text-left">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500 dark:text-emerald-400 mt-0.5" />
          <span className="leading-relaxed">{success}</span>
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-black flex flex-col justify-center items-center p-4 sm:p-6 transition-colors duration-200">
      {/* Main Sliding Auth Card */}
      <div
        className={`auth-sliding-container bg-white dark:bg-[#0a0a0a] border border-slate-200/80 dark:border-zinc-800 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] dark:shadow-[0_0_50px_rgba(234,88,12,0.12)] ${
          isRegister ? 'is-register' : ''
        }`}
      >
        {/* Mobile Orange Curved Header Banner (Only visible on < 768px) */}
        <div className="md:hidden bg-gradient-to-br from-orange-700 via-orange-600 to-amber-500 px-6 py-8 rounded-b-[42px] text-center text-white preserve-white">
          <div className="flex items-center justify-center mb-3">
            <img
              src="/ouffice-logo-white.png"
              alt="Ouffice.co.id"
              className="h-11 w-auto object-contain brightness-0 invert"
            />
          </div>
          <h2 className="text-2xl font-extrabold text-white preserve-white">
            {isRegister ? 'Selamat Datang Kembali!' : 'Halo, Selamat Datang!'}
          </h2>
          <p className="text-xs text-orange-100 mt-1 mb-4 preserve-white">
            {isRegister ? 'Sudah memiliki akun Ourem?' : 'Belum punya akun untuk mengakses sistem?'}
          </p>
          <button
            type="button"
            onClick={() => switchMode(!isRegister)}
            className="px-7 py-2 rounded-full border-2 border-white text-white text-xs font-bold hover:bg-white/15 transition cursor-pointer preserve-white"
          >
            {isRegister ? 'Masuk' : 'Daftar Baru'}
          </button>
        </div>

        {/* 1. LOGIN & FORGOT PASSWORD FORM PANEL (Right side on desktop when !isRegister) */}
        <div
          className={`auth-form-box is-login-form px-6 py-8 sm:px-10 ${
            isRegister ? 'is-hidden-mobile' : ''
          }`}
        >
          <div className="w-full max-w-sm mx-auto">
            {/* Brand Logo */}
            <div className="flex items-center justify-center mb-3">
              <img
                src="/ouffice-logo-white.png"
                alt="Ouffice.co.id"
                className="logo-dark h-11 w-auto object-contain"
              />
              <img
                src="/ouffice-logo.png"
                alt="Ouffice.co.id"
                className="logo-light h-11 w-auto object-contain"
              />
            </div>

            {isForgotPassword ? (
              <div>
                <div className="text-center mb-5">
                  <div className="w-11 h-11 rounded-2xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500 mx-auto mb-2.5">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    Lupa Kata Sandi?
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
                    Masukkan email terdaftar untuk menerima tautan reset password.
                  </p>
                </div>

                {renderFeedback()}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="relative">
                    <input
                      name="email"
                      type="email"
                      required
                      placeholder="Alamat Email Terdaftar"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      className="w-full pl-4 pr-11 py-3 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                    />
                    <Mail className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-zinc-400 pointer-events-none" />
                  </div>

                  <button
                    type="submit"
                    disabled={isPending}
                    className="w-full py-3 px-4 bg-gradient-to-r from-orange-700 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-400 text-white font-bold rounded-full shadow-lg shadow-orange-600/25 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer active:scale-[0.98]"
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Mengirim Tautan...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Kirim Tautan Reset</span>
                      </>
                    )}
                  </button>
                </form>

                {resetEmailSent && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 text-center mt-3">
                    Tautan dikirim ke <span className="font-semibold text-orange-500">{resetEmailSent}</span>
                  </p>
                )}

                <div className="mt-5 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotPassword(false);
                      setError(null);
                      setSuccess(null);
                    }}
                    className="text-xs text-slate-500 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Kembali ke Halaman Masuk</span>
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="text-center mb-6">
                  <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                    Masuk
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Portal Operasional & Reimbursement Ourem
                  </p>
                </div>

                {renderFeedback()}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="relative">
                    <input
                      name="email"
                      type="email"
                      required
                      placeholder="Email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      className="w-full pl-4 pr-11 py-3 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                    />
                    <Mail className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-zinc-400 pointer-events-none" />
                  </div>

                  <div className="relative">
                    <input
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Kata Sandi"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      className="w-full pl-4 pr-11 py-3 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-zinc-400 hover:text-orange-500 transition cursor-pointer"
                      title={showPassword ? 'Sembunyikan Kata Sandi' : 'Tampilkan Kata Sandi'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-slate-300 dark:border-zinc-700 accent-orange-500 cursor-pointer"
                      />
                      <span className="text-slate-600 dark:text-zinc-400 font-medium">
                        Remember Me
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setIsForgotPassword(true);
                        setError(null);
                        setSuccess(null);
                      }}
                      className="text-orange-600 hover:text-orange-500 dark:text-orange-400 dark:hover:text-orange-300 font-semibold transition cursor-pointer hover:underline"
                    >
                      Lupa Password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isPending}
                    className="w-full mt-2 py-3 px-4 bg-gradient-to-r from-orange-700 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-400 text-white font-bold rounded-full shadow-lg shadow-orange-600/25 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer active:scale-[0.98]"
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memproses...</span>
                      </>
                    ) : (
                      <span>Masuk</span>
                    )}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* 2. REGISTRATION FORM PANEL (Left side on desktop when isRegister) */}
        <div
          className={`auth-form-box is-register-form px-6 py-7 sm:px-9 overflow-y-auto ${
            !isRegister ? 'is-hidden-mobile' : ''
          }`}
        >
          <div className="w-full max-w-sm mx-auto">
            <div className="text-center mb-4">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Registrasi
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                Buat akun karyawan baru Ourem
              </p>
            </div>

            {renderFeedback()}

            <form onSubmit={handleSubmit} className="space-y-3">
              {/* Nama Lengkap */}
              <div className="relative">
                <input
                  name="full_name"
                  type="text"
                  required
                  placeholder="Nama Lengkap"
                  className="w-full pl-4 pr-11 py-2.5 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                />
                <User className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-zinc-400 pointer-events-none" />
              </div>

              {/* Departemen & Role Info */}
              <div className="grid grid-cols-1 gap-2">
                <div className="relative">
                  <select
                    name="department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full pl-4 pr-10 py-2.5 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none cursor-pointer appearance-none"
                  >
                    {DEPARTMENT_OPTIONS.map((dep) => (
                      <option key={dep} value={dep} className="text-slate-900 bg-white dark:text-white dark:bg-zinc-900">
                        Departemen: {dep}
                      </option>
                    ))}
                  </select>
                  <Briefcase className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-orange-500 pointer-events-none" />
                </div>

                <div className="px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-zinc-900/80 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-orange-600 dark:text-orange-400">
                    Role: Employee (Staff)
                  </span>
                  <span className="text-slate-500 dark:text-zinc-500">
                    Admin set role khusus
                  </span>
                </div>
              </div>

              {/* Email */}
              <div className="relative">
                <input
                  name="email"
                  type="email"
                  required
                  placeholder="Email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full pl-4 pr-11 py-2.5 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                />
                <Mail className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-zinc-400 pointer-events-none" />
              </div>

              {/* Password */}
              <div className="relative">
                <input
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Kata Sandi (Min. 8 karakter)"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full pl-4 pr-11 py-2.5 bg-slate-100 dark:bg-zinc-900 border border-transparent focus:border-orange-500 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-500 focus:outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-zinc-400 hover:text-orange-500 transition cursor-pointer"
                  title={showPassword ? 'Sembunyikan Kata Sandi' : 'Tampilkan Kata Sandi'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Password Strength Checklist */}
              <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-zinc-900/80 text-[10px] grid grid-cols-2 gap-1">
                <div className={`flex items-center gap-1 ${passMinLength ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-zinc-500'}`}>
                  <span>{passMinLength ? '✓' : '•'}</span>
                  <span>Min. 8 karakter</span>
                </div>
                <div className={`flex items-center gap-1 ${passHasUpper && passHasLower ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-zinc-500'}`}>
                  <span>{passHasUpper && passHasLower ? '✓' : '•'}</span>
                  <span>Huruf besar & kecil</span>
                </div>
                <div className={`flex items-center gap-1 ${passHasNumber ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-zinc-500'}`}>
                  <span>{passHasNumber ? '✓' : '•'}</span>
                  <span>Angka (0-9)</span>
                </div>
                <div className={`flex items-center gap-1 ${passHasSymbol ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-zinc-500'}`}>
                  <span>{passHasSymbol ? '✓' : '•'}</span>
                  <span>Simbol (!@#$...)</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full py-3 px-4 bg-gradient-to-r from-orange-700 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-400 text-white font-bold rounded-full shadow-lg shadow-orange-600/25 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer active:scale-[0.98]"
              >
                {isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mendaftarkan...</span>
                  </>
                ) : (
                  <span>Daftar Sekarang</span>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* 3. SLIDING CURVED ORANGE CURTAIN (Desktop Only) */}
        <div className="auth-toggle-curtain" aria-hidden="true" />

        {/* Left Overlay Panel (Visible when !isRegister) */}
        <div className="auth-toggle-panel toggle-left preserve-white">
          <img
            src="/ouffice-logo-white.png"
            alt="Ouffice.co.id"
            className="h-12 w-auto object-contain mb-5 brightness-0 invert"
          />
          <h2 className="text-3xl font-extrabold text-white preserve-white leading-tight">
            Halo, Selamat Datang!
          </h2>
          <p className="text-sm text-orange-100 mt-2 mb-6 max-w-[240px] preserve-white">
            Belum memiliki akun untuk mengajukan reimbursement & lembur?
          </p>
          <button
            type="button"
            onClick={() => switchMode(true)}
            className="px-10 py-2.5 rounded-full border-2 border-white text-white text-sm font-bold hover:bg-white/15 transition cursor-pointer preserve-white active:scale-95"
          >
            Daftar Baru
          </button>
        </div>

        {/* Right Overlay Panel (Visible when isRegister) */}
        <div className="auth-toggle-panel toggle-right preserve-white">
          <img
            src="/ouffice-logo-white.png"
            alt="Ouffice.co.id"
            className="h-12 w-auto object-contain mb-5 brightness-0 invert"
          />
          <h2 className="text-3xl font-extrabold text-white preserve-white leading-tight">
            Selamat Datang Kembali!
          </h2>
          <p className="text-sm text-orange-100 mt-2 mb-6 max-w-[240px] preserve-white">
            Sudah memiliki akun? Masuk untuk memantau pengajuan Anda.
          </p>
          <button
            type="button"
            onClick={() => switchMode(false)}
            className="px-10 py-2.5 rounded-full border-2 border-white text-white text-sm font-bold hover:bg-white/15 transition cursor-pointer preserve-white active:scale-95"
          >
            Masuk
          </button>
        </div>
      </div>

      {/* Full-screen Loading Overlay saat proses Login / Register / Lupa Password */}
      {isPending && (
        <NeonVortexLoader
          size="md"
          label={
            isForgotPassword
              ? 'Mengirim Tautan Pemulihan...'
              : isRegister
              ? 'Mendaftarkan Akun Baru...'
              : 'Memproses Masuk ke Akun...'
          }
          fullScreen
        />
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-100 dark:bg-black flex flex-col items-center justify-center p-6">
          <NeonVortexLoader size="md" label="Menyiapkan Halaman Login..." />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
