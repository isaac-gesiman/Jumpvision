import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, Check, Info, LoaderCircle, ShieldCheck, X } from 'lucide-react';
import {
  useEffect,
  useId,
  type ReactNode,
} from 'react';
import { clsx } from 'clsx';
import { PRIVACY_PUBLIC_URL } from '../constants/app';
import { isNativePlatform } from '../utils/platform';

export function Spinner({
  className,
  label,
}: {
  className?: string;
  label?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
      <LoaderCircle className={clsx('h-4 w-4 animate-spin text-lime', className)} />
      {label && <span className="text-sm text-mist">{label}</span>}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  onBack,
  right,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <header className="mb-6 flex items-start justify-between gap-4 pt-2 sm:mb-8">
      <div className="flex min-w-0 items-start gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="icon-button -ml-1 mt-0.5"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
          <h1 className="font-display text-[28px] font-semibold leading-[1.05] tracking-[-0.035em] text-white sm:text-4xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mist sm:text-[15px]">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </header>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-medium text-white">{label}</span>
        {description && (
          <span className="mt-1 block text-xs leading-relaxed text-mist">
            {description}
          </span>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          'relative mt-0.5 h-7 w-12 shrink-0 rounded-full border transition-colors',
          checked
            ? 'border-lime/40 bg-lime/90'
            : 'border-white/10 bg-white/[0.06]',
          disabled && 'opacity-40',
        )}
      >
        <span
          className={clsx(
            'absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full shadow transition-transform',
            checked ? 'left-[25px] bg-ink-950' : 'left-[3px] bg-white/80',
          )}
        />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={clsx(
        'inline-flex rounded-2xl border border-white/[0.07] bg-ink-900/70 p-1',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={clsx(
              'min-h-9 rounded-xl px-3.5 text-xs font-semibold transition sm:text-[13px]',
              active
                ? 'bg-lime text-ink-950'
                : 'text-mist hover:text-white',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            aria-label="Fechar"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ y: 36, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className={clsx(
              'relative z-10 max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] border border-white/10 bg-ink-850 p-5 pb-safe shadow-panel sm:rounded-[28px] sm:p-6',
              size === 'sm' && 'sm:max-w-md',
              size === 'md' && 'sm:max-w-lg',
              size === 'lg' && 'sm:max-w-2xl',
            )}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2
                  id={titleId}
                  className="font-display text-xl font-semibold tracking-[-0.025em] text-white sm:text-2xl"
                >
                  {title}
                </h2>
                {description && (
                  <p className="mt-2 text-sm leading-relaxed text-mist">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="icon-button h-9 w-9"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {children}
            {footer && <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CaloriesNote({ compact = false }: { compact?: boolean }) {
  return (
    <p
      className={clsx(
        'flex items-start gap-2 text-[11px] leading-relaxed text-mist/80',
        compact ? '' : 'mt-4',
      )}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mist/70" aria-hidden="true" />
      <span>
        Calorias estimadas com base no peso informado, na modalidade e no tempo
        de atividade. Os valores podem variar conforme as características
        individuais.
      </span>
    </p>
  );
}

export function HealthNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={clsx(
        'rounded-2xl border border-amber-300/15 bg-amber-300/[0.045] p-4',
        compact ? '' : 'sm:p-5',
      )}
    >
      <div className="flex gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-200/90" aria-hidden="true" />
        <div className="text-xs leading-relaxed text-amber-50/70">
          <p className="mb-1 font-semibold text-amber-50/90">Saúde e responsabilidade</p>
          <p>
            O JumpVision é um aplicativo de acompanhamento fitness e não é um
            dispositivo médico. As calorias são estimativas e a contagem depende
            da qualidade do rastreamento. Os resultados não substituem avaliação
            profissional, não diagnosticam, tratam ou previnem doenças.
          </p>
          <p className="mt-2">
            Interrompa o exercício em caso de dor, tontura ou mal-estar. Pessoas
            com restrições de saúde devem procurar orientação profissional antes
            de iniciar atividades físicas.
          </p>
        </div>
      </div>
    </div>
  );
}

export function PrivacyBadge() {
  return (
    <span className="chip border-lime/20 bg-lime/[0.06] text-lime/90">
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
      Processamento local
    </span>
  );
}

/**
 * Link para a versão pública (estática) da Política de Privacidade.
 * - Com PRIVACY_PUBLIC_URL definida: abre a URL HTTPS pública em nova aba/navegador externo.
 * - Sem URL definida: na web abre `/privacy.html` em nova aba; no app nativo abre a cópia
 *   empacotada no próprio WebView (o botão Voltar retorna ao app).
 */
export function PublicPrivacyLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  if (PRIVACY_PUBLIC_URL) {
    return (
      <a
        href={PRIVACY_PUBLIC_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
      >
        {children}
      </a>
    );
  }
  if (isNativePlatform()) {
    return (
      <a href="/privacy.html" className={className}>
        {children}
      </a>
    );
  }
  return (
    <a
      href="/privacy.html"
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {children}
    </a>
  );
}

export function InlineSuccess({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-lime">
      <Check className="h-3.5 w-3.5" aria-hidden="true" />
      {children}
    </span>
  );
}
