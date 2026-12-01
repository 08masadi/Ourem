'use client';

interface PasswordStrengthIndicatorProps {
  password: string;
  compact?: boolean;
}

export function evaluatePasswordStrength(password: string) {
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasUpperLower = hasUpper && hasLower;
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password);

  const score = [hasMinLength, hasUpperLower, hasNumber, hasSymbol].filter(Boolean).length;
  const isStrong = hasMinLength && hasUpperLower && hasNumber && hasSymbol;

  let label = 'Belum diisi';
  let barColor = 'bg-slate-300 dark:bg-zinc-700';
  let labelColor = 'text-slate-500 dark:text-zinc-400';

  if (password.length > 0) {
    if (score <= 1) {
      label = 'Lemah';
      barColor = 'bg-rose-500';
      labelColor = 'text-rose-600 dark:text-rose-400';
    } else if (score === 2) {
      label = 'Cukup';
      barColor = 'bg-amber-500';
      labelColor = 'text-amber-600 dark:text-amber-400';
    } else if (score === 3) {
      label = 'Baik';
      barColor = 'bg-orange-500';
      labelColor = 'text-orange-600 dark:text-orange-400';
    } else {
      label = 'Sangat Kuat';
      barColor = 'bg-emerald-500';
      labelColor = 'text-emerald-600 dark:text-emerald-400';
    }
  }

  return {
    hasMinLength,
    hasUpperLower,
    hasNumber,
    hasSymbol,
    score,
    isStrong,
    label,
    barColor,
    labelColor,
  };
}

export default function PasswordStrengthIndicator({
  password,
  compact = false,
}: PasswordStrengthIndicatorProps) {
  const {
    hasMinLength,
    hasUpperLower,
    hasNumber,
    hasSymbol,
    score,
    label,
    barColor,
    labelColor,
  } = evaluatePasswordStrength(password);

  const activeBars = password.length === 0 ? 0 : Math.max(1, score);

  return (
    <div
      className={`rounded-xl bg-slate-100/90 dark:bg-zinc-900/90 border border-slate-200/80 dark:border-zinc-800 ${
        compact ? 'p-2.5 text-[10px]' : 'p-3 text-[11px]'
      } space-y-2 text-left`}
    >
      {/* Header & Level Kekuatan Sandi */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-600 dark:text-zinc-400">
          Level Kekuatan Sandi
        </span>
        <span className={`font-bold ${labelColor}`}>{label}</span>
      </div>

      {/* 4-bar Strength Meter */}
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-full transition-colors duration-200 ${
              step <= activeBars ? barColor : 'bg-slate-200 dark:bg-zinc-800'
            }`}
          />
        ))}
      </div>

      {/* Rekomendasi Kombinasi */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-0.5">
        <div
          className={`flex items-center gap-1.5 ${
            hasMinLength
              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
              : 'text-slate-500 dark:text-zinc-400'
          }`}
        >
          <span>{hasMinLength ? '✓' : '•'}</span>
          <span>Min. 8 karakter</span>
        </div>
        <div
          className={`flex items-center gap-1.5 ${
            hasUpperLower
              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
              : 'text-slate-500 dark:text-zinc-400'
          }`}
        >
          <span>{hasUpperLower ? '✓' : '•'}</span>
          <span>Huruf kapital & kecil</span>
        </div>
        <div
          className={`flex items-center gap-1.5 ${
            hasNumber
              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
              : 'text-slate-500 dark:text-zinc-400'
          }`}
        >
          <span>{hasNumber ? '✓' : '•'}</span>
          <span>Angka (0-9)</span>
        </div>
        <div
          className={`flex items-center gap-1.5 ${
            hasSymbol
              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
              : 'text-slate-500 dark:text-zinc-400'
          }`}
        >
          <span>{hasSymbol ? '✓' : '•'}</span>
          <span>Simbol (!@#$...)</span>
        </div>
      </div>
    </div>
  );
}
