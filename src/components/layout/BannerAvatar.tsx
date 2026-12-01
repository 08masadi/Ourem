'use client';

import { useState } from 'react';
import { X } from 'lucide-react';

interface BannerAvatarProps {
  avatarUrl?: string | null;
  fullName?: string | null;
  email?: string | null;
  role?: string | null;
  department?: string | null;
}

export default function BannerAvatar({
  avatarUrl,
  fullName,
  email,
  role,
  department,
}: BannerAvatarProps) {
  const [showLarge, setShowLarge] = useState(false);

  const displayDepartment =
    department === 'Staff OPS' || department === 'STAFF OPS'
      ? 'Staff Operasional'
      : department ||
        (role === 'director'
          ? 'Director'
          : role === 'finance'
          ? 'Finance'
          : 'Staff Operasional');

  const avatarFallbackBg =
    role === 'director'
      ? 'bg-cyan-700'
      : role === 'finance'
      ? 'bg-emerald-700'
      : 'bg-orange-600';

  return (
    <>
      {/* Foto Profil Bulat tanpa efek glow/scale berlebihan */}
      <button
        type="button"
        onClick={() => setShowLarge(true)}
        className="shrink-0 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 transition-opacity duration-150 hover:opacity-90 select-none"
        title="Lihat foto profil besar"
      >
        <div className="w-14 h-14 sm:w-16 sm:h-16 lg:w-20 lg:h-20 rounded-full border-2 border-white/80 overflow-hidden bg-white/10 flex items-center justify-center shrink-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={fullName || 'Foto Profil'}
              className="w-full h-full object-cover"
            />
          ) : (
            <div
              className={`w-full h-full ${avatarFallbackBg} flex items-center justify-center text-white text-xl sm:text-2xl font-semibold`}
            >
              {fullName ? fullName.charAt(0).toUpperCase() : 'U'}
            </div>
          )}
        </div>
      </button>

      {/* Modal Tampilan Foto Profil Ukuran Besar */}
      {showLarge && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowLarge(false)}
        >
          <div
            className="relative max-w-sm w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col items-center text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowLarge(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors duration-150 flex items-center justify-center cursor-pointer"
              title="Tutup"
            >
              <X strokeWidth={1.5} className="w-4 h-4" />
            </button>

            <h3 className="text-xs font-medium text-slate-400 mb-5">
              Foto profil akun
            </h3>

            <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-full border-2 border-slate-700 overflow-hidden bg-slate-950 flex items-center justify-center mb-4">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName || 'Foto Profil'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className={`w-full h-full ${avatarFallbackBg} flex items-center justify-center text-white text-5xl font-semibold`}>
                  {fullName ? fullName.charAt(0).toUpperCase() : 'U'}
                </div>
              )}
            </div>

            <p className="text-base font-semibold text-white">{fullName || 'Pengguna'}</p>
            {email && <p className="text-xs text-slate-400 mt-0.5">{email}</p>}
            <p className="text-xs font-medium text-slate-400 mt-1">
              {displayDepartment}
            </p>

            <button
              type="button"
              onClick={() => setShowLarge(false)}
              className="mt-6 px-5 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors duration-150 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </>
  );
}
