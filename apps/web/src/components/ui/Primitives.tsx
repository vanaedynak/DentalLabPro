import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, AlertTriangle, ChevronDown, Search, Plus, Check } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/format';

/** Renders overlays at <body> level so no ancestor transform/filter can clip them under the shell. */
export function OverlayPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === 'undefined') return <>{children}</>;
  return createPortal(children, document.body);
}

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'outline';
    size?: 'sm' | 'md' | 'lg';
    pill?: boolean;
  }
> = ({ variant = 'primary', size = 'md', pill = false, className, children, ...props }) => {
  const variants = {
    primary: 'btn-primary-themed shadow-sm hover:shadow-md font-semibold',
    accent: 'accent-bg shadow-sm hover:shadow-md font-semibold',
    secondary:
      'bg-slate-200/75 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 font-semibold',
    outline:
      'border border-slate-200/90 dark:border-slate-700/80 surface-card text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 font-semibold',
    ghost:
      'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 font-medium',
    danger:
      'bg-rose-600 text-white hover:bg-rose-700 shadow-sm font-semibold',
  };
  const sizes = {
    sm: 'h-8.5 px-3.5 text-xs gap-1.5',
    md: 'h-10 px-4.5 text-sm gap-2',
    lg: 'h-12 px-6 text-sm gap-2',
  };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] accent-ring whitespace-nowrap',
        pill ? 'rounded-full' : 'radius-btn',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
};

export const IconCircleButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; size?: 'sm' | 'md' }
> = ({ active, size = 'md', className, children, ...props }) => (
  <button
    type="button"
    className={cn(
      'inline-flex items-center justify-center rounded-full transition-all duration-150 cursor-pointer active:scale-95 shrink-0',
      size === 'sm' ? 'w-9 h-9' : 'w-10.5 h-10.5',
      active
        ? 'primary-bg shadow-md'
        : 'surface-card border border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700',
      className,
    )}
    {...props}
  >
    {children}
  </button>
);

export const Card: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { padding?: 'none' | 'sm' | 'md' | 'lg' }
> = ({ padding = 'md', className, children, ...props }) => {
  const pads = { none: '', sm: 'p-3.5', md: 'p-4.5 sm:p-5', lg: 'p-6' };
  return (
    <div
      className={cn(
        'surface-card border border-slate-200/65 dark:border-slate-800/80 transition-all duration-150',
        pads[padding],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
};

export const GroupedSection: React.FC<{
  title?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, action, className, children }) => (
  <div className={cn('space-y-1.5', className)}>
    {(title || action) && (
      <div className="flex items-center justify-between px-1.5">
        {title && (
          <span className="grouped-section-title text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {title}
          </span>
        )}
        {action}
      </div>
    )}
    <div className="surface-card border border-slate-200/60 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-visible">
      {children}
    </div>
  </div>
);

export const SegmentedControl: React.FC<{
  options: Array<{ id: string; label: string; count?: number }>;
  value: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ options, value, onChange, className }) => (
  <div
    className={cn(
      'surface-card p-1 rounded-full inline-flex items-center gap-0.5 border border-slate-200/60 dark:border-slate-800/90',
      className,
    )}
  >
    {options.map((opt) => {
      const active = opt.id === value;
      return (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={cn(
            'flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap',
            active
              ? 'bg-slate-200/75 dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
          )}
        >
          <span>{opt.label}</span>
          {opt.count !== undefined && (
            <span
              className={cn(
                'min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums',
                active
                  ? 'primary-bg'
                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
              )}
            >
              {opt.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

export const CollapsibleSection: React.FC<{
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  badge?: React.ReactNode;
  trailing?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({
  title,
  subtitle,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  badge,
  trailing,
  children,
  className,
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const toggle = () => {
    const next = !open;
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  return (
    <div
      className={cn(
        'surface-card border border-slate-200/65 dark:border-slate-800/80 overflow-hidden',
        className,
      )}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</span>
            {badge}
          </div>
          {subtitle && <div className="text-xs text-slate-400 truncate mt-0.5">{subtitle}</div>}
        </div>
        {trailing && <div className="shrink-0">{trailing}</div>}
        <ChevronDown
          className={cn(
            'w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800/80 animate-menuPop">
          {children}
        </div>
      )}
    </div>
  );
};

export interface SearchableOption {
  id: string;
  label: string;
  sublabel?: string;
  meta?: string;
}

export const SearchableSelect: React.FC<{
  label?: string;
  placeholder?: string;
  options: SearchableOption[];
  value: string;
  onChange: (id: string) => void;
  onCreateNew?: (initialQuery: string) => void;
  createLabel?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  className?: string;
}> = ({
  label,
  placeholder = 'Пошук...',
  options,
  value,
  onChange,
  onCreateNew,
  createLabel = 'Створити новий запис',
  allowEmpty = false,
  emptyLabel = 'Не обрано',
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => options.find((o) => o.id === value) || null, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 40);
    return options
      .filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          (o.sublabel || '').toLowerCase().includes(q) ||
          (o.meta || '').toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    // Focus search input without scrolling/jumping the page viewport!
    requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
    const onOutside = (e: Event) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={cn('relative w-full', className)}>
      {label && (
        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-10.5 px-3.5 py-2 radius-control text-sm bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-700/80 text-left flex items-center justify-between gap-2 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:border-[var(--accent)] transition cursor-pointer"
      >
        <div className="min-w-0 flex-1">
          {selected ? (
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {selected.label}
              </span>
              {selected.sublabel && (
                <span className="text-xs text-slate-400 truncate hidden sm:inline">
                  {selected.sublabel}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </div>
        <ChevronDown className={cn('w-4 h-4 text-slate-400 shrink-0 transition', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 surface-card border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden animate-menuPop">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 ml-1 shrink-0" />
            <input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Почніть вводити ім’я або телефон..."
              className="flex-1 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-white placeholder:text-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto overscroll-contain py-1">
            {allowEmpty && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full px-3.5 py-2 text-left text-xs text-slate-500 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 cursor-pointer"
              >
                {emptyLabel}
              </button>
            )}

            {filtered.length === 0 ? (
              <div className="px-3.5 py-4 text-center text-xs text-slate-400">
                Збігів не знайдено
              </div>
            ) : (
              filtered.map((opt) => {
                const isSel = opt.id === value;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChange(opt.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={cn(
                      'w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer',
                      isSel
                        ? 'accent-soft-bg'
                        : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/60',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {opt.label}
                      </div>
                      {(opt.sublabel || opt.meta) && (
                        <div className="text-xs text-slate-400 truncate">
                          {[opt.sublabel, opt.meta].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    {isSel && <Check className="w-4 h-4 accent-text shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {onCreateNew && (
            <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <button
                type="button"
                onClick={() => {
                  const q = query.trim();
                  setOpen(false);
                  setQuery('');
                  onCreateNew(q);
                }}
                className="w-full py-2 px-3 radius-control text-xs font-bold accent-soft-bg accent-text hover:opacity-90 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {query.trim() ? `${createLabel}: «${query.trim()}»` : createLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  color?: string;
  variant?: 'solid' | 'soft' | 'outline';
  className?: string;
}> = ({ children, color, variant = 'soft', className }) => {
  const style: React.CSSProperties = color
    ? variant === 'solid'
      ? { backgroundColor: color, color: '#fff' }
      : variant === 'outline'
        ? { borderColor: color, color }
        : { backgroundColor: `${color}1A`, color }
    : {};

  return (
    <span
      style={style}
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-tight whitespace-nowrap',
        !color &&
          'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
        variant === 'outline' && 'border bg-transparent',
        className,
      )}
    >
      {children}
    </span>
  );
};

export const Input: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string; hint?: string }
> = ({ label, error, hint, className, ...props }) => (
  <div className="w-full">
    {label && (
      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
        {label}
      </label>
    )}
    <input
      className={cn(
        'w-full h-10.5 px-3.5 radius-control text-sm bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition',
        error && 'border-rose-500',
        className,
      )}
      {...props}
    />
    {hint && !error && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
    {error && <p className="text-xs text-rose-500 mt-1">{error}</p>}
  </div>
);

export const Select: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }
> = ({ label, className, children, ...props }) => (
  <div className="w-full">
    {label && (
      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
        {label}
      </label>
    )}
    <select
      className={cn(
        'w-full h-10.5 px-3.5 radius-control text-sm bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  </div>
);

export const Textarea: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }
> = ({ label, className, ...props }) => (
  <div className="w-full">
    {label && (
      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
        {label}
      </label>
    )}
    <textarea
      className={cn(
        'w-full p-3.5 radius-control text-sm bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition resize-y',
        className,
      )}
      {...props}
    />
  </div>
);

export const Switch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
}> = ({ checked, onChange, label, description }) => (
  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
    {(label || description) && (
      <div className="min-w-0">
        {label && <div className="text-sm font-medium text-slate-800 dark:text-slate-200">{label}</div>}
        {description && <div className="text-xs text-slate-500 dark:text-slate-400">{description}</div>}
      </div>
    )}
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6.5 w-11.5 shrink-0 rounded-full transition-colors duration-200 cursor-pointer',
        checked ? 'accent-bg' : 'bg-slate-300 dark:bg-slate-700',
      )}
    >
      <span
        className={cn(
          'inline-block h-5.5 w-5.5 rounded-full bg-white shadow transform transition-transform duration-200 mt-0.5',
          checked ? 'translate-x-5.5' : 'translate-x-0.5',
        )}
      />
    </button>
  </label>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'md', children, footer }) => {
  const titleId = React.useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sizes = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    full: 'max-w-6xl',
  };

  return (
    <OverlayPortal>
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-5 bg-slate-950/50 backdrop-blur-[3px] animate-fadeIn"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full liquid-glass-modal shadow-2xl flex flex-col max-h-[94vh] overflow-hidden rounded-t-[28px] rounded-b-none sm:rounded-[28px] animate-modalIn',
          sizes[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-100 dark:border-slate-800/80">
          <div className="min-w-0">
            <h3 id={titleId} className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
    </OverlayPortal>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  width?: 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, headerActions, width = 'lg', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widths = { md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

  return (
    <OverlayPortal>
    <div className="fixed inset-0 z-[55] flex justify-end bg-slate-950/45 backdrop-blur-[3px] animate-fadeIn">
      <div className="flex-1" onClick={onClose} />
      <div
        className={cn(
          'w-full h-full liquid-glass-modal border-l border-white/60 dark:border-white/12 shadow-2xl flex flex-col overflow-hidden animate-drawerIn',
          widths[width],
        )}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/70 dark:border-slate-800 surface-card rounded-none">
          <div className="min-w-0">
            <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="w-8.5 h-8.5 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>
    </OverlayPortal>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
}> = ({ open, onClose, onConfirm, title, description, confirmLabel = 'Підтвердити', loading }) => (
  <Modal
    open={open}
    onClose={onClose}
    title={title}
    size="sm"
    footer={
      <>
        <Button variant="outline" onClick={onClose} disabled={loading}>
          Скасувати
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={loading}>
          {confirmLabel}
        </Button>
      </>
    }
  >
    <div className="flex items-start gap-3">
      <div className="w-10 h-10 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
        <AlertTriangle className="w-5 h-5" />
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
    </div>
  </Modal>
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-4">
    <div className="w-13 h-13 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-3">
      {icon}
    </div>
    <h4 className="font-display font-bold text-slate-800 dark:text-slate-100">{title}</h4>
    {description && (
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">{description}</p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
