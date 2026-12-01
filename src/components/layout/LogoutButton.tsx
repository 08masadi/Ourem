'use client';

import React, { useState } from 'react';
import { LogOut, Loader2 } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { createClient as createBrowserSupabase } from '@/lib/supabase/client';
import { signOutAction } from '@/actions/auth';

interface LogoutButtonProps {
  variant?: 'desktop' | 'mobile' | 'profile';
  className?: string;
}

export function LogoutButton({ variant = 'desktop', className }: LogoutButtonProps) {
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (isLoggingOut) return;

    // Respon instan: langsung set status loading agar tombol bereaksi seketika
    setIsLoggingOut(true);

    try {
      // 1. Bersihkan storage sesi di browser (localStorage & sessionStorage)
      if (typeof window !== 'undefined') {
        try {
          Object.keys(localStorage).forEach((key) => {
            if (key.startsWith('ourem_') && !key.includes('notifications')) {
              localStorage.removeItem(key);
            }
            if (key.startsWith('sb-') || key.includes('supabase.auth')) {
              localStorage.removeItem(key);
            }
          });
          sessionStorage.clear();
        } catch {}
      }

      // 2. Batalkan sesi secara paralel di client: Better Auth API endpoint & Supabase client
      await Promise.allSettled([
        authClient.signOut().catch(() => null),
        (async () => {
          try {
            const supabase = createBrowserSupabase();
            await supabase.auth.signOut();
          } catch {}
        })(),
      ]);

      // 3. Jalankan server action untuk membersihkan cookies server Next.js secara tuntas
      await signOutAction().catch(() => null);

      // 4. Pastikan browser diarahkan ke halaman login dengan reload bersih
      window.location.href = '/login';
    } catch {
      window.location.href = '/login';
    }
  };

  if (variant === 'mobile') {
    return (
      <button
        type="button"
        onClick={handleLogout}
        disabled={isLoggingOut}
        title="Keluar"
        className={
          className ||
          'w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-rose-600 dark:text-rose-400 flex items-center justify-center transition-colors duration-150 border border-slate-200 dark:border-slate-700/60 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed'
        }
      >
        {isLoggingOut ? (
          <Loader2 strokeWidth={1.5} className="w-4 h-4 animate-spin text-rose-600 dark:text-rose-400" />
        ) : (
          <LogOut strokeWidth={1.5} className="w-4 h-4" />
        )}
      </button>
    );
  }

  if (variant === 'profile') {
    return (
      <button
        type="button"
        onClick={handleLogout}
        disabled={isLoggingOut}
        className={
          className ||
          'w-full py-2.5 px-4 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-medium transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed'
        }
      >
        {isLoggingOut ? (
          <>
            <Loader2 strokeWidth={1.5} className="w-4 h-4 animate-spin text-rose-500" />
            <span>Sedang keluar</span>
          </>
        ) : (
          <>
            <LogOut strokeWidth={1.5} className="w-4 h-4" />
            <span>Keluar dari akun</span>
          </>
        )}
      </button>
    );
  }

  // Desktop default
  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={isLoggingOut}
      title="Keluar Akun"
      className={
        className ||
        'flex items-center gap-1.5 h-8 px-3 rounded-lg bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-medium transition-colors duration-150 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed'
      }
    >
      {isLoggingOut ? (
        <>
          <Loader2 strokeWidth={1.5} className="w-3.5 h-3.5 animate-spin" />
          <span>Keluar</span>
        </>
      ) : (
        <>
          <LogOut strokeWidth={1.5} className="w-3.5 h-3.5" />
          <span>Keluar</span>
        </>
      )}
    </button>
  );
}
