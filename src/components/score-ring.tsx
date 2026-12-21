import { cn } from '@/lib/utils';

export function ScoreRing({
  score,
  label = 'General readiness',
  size = 148,
  disclaimer,
  className,
}: {
  score: number;
  label?: string;
  size?: number;
  disclaimer?: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const r = 52;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;
  const color = clamped >= 75 ? '#15803D' : clamped >= 55 ? '#1D4ED8' : '#B45309';

  return (
    <div className={cn('flex flex-col items-center text-center', className)}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`${label}: ${clamped} out of 100`}>
          <circle cx="60" cy="60" r={r} fill="none" stroke="#E2E8F0" strokeWidth="10" />
          <circle
            cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 60 60)"
          />
          <text x="60" y="58" textAnchor="middle" fontSize="28" fontWeight="700" fill="currentColor" className="text-slate-900 dark:text-white">
            {clamped}
          </text>
          <text x="60" y="78" textAnchor="middle" fontSize="11" fill="#64748B">/ 100</text>
        </svg>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</p>
      {disclaimer ? <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">{disclaimer}</p> : null}
    </div>
  );
}
