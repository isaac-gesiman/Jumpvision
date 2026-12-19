import { clsx } from 'clsx';

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        'relative inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[14px] border border-lime/25 bg-ink-800',
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="h-8 w-8" fill="none">
        <path
          d="M7 25.5c5.2-.8 9.1-4.2 11.7-10C20.8 10.7 24.1 8 30.2 7.2"
          stroke="#c6ff3d"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <path
          d="M24 6.7l7.8.8-1.3 7.8"
          stroke="#c6ff3d"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M10.5 31.5h18"
          stroke="#57d8ff"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="30.5" cy="27.5" r="2.5" fill="#c6ff3d" />
      </svg>
    </span>
  );
}

export function Brand({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={clsx('inline-flex items-center gap-3', className)}>
      <BrandMark />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[21px] font-semibold tracking-[-0.035em] text-white">
            Jump<span className="text-lime">Vision</span>
          </span>
          <span className="mt-1 font-mono text-[8px] uppercase tracking-[0.24em] text-mist">
            visão que conta
          </span>
        </span>
      )}
    </span>
  );
}
