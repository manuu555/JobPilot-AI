import * as React from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        'liquid-field flex h-10 w-full rounded-2xl px-3.5 py-2 text-sm text-foreground transition-all placeholder:text-muted-foreground/80 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'liquid-field flex min-h-[92px] w-full rounded-2xl px-3.5 py-2.5 text-sm text-foreground transition-all placeholder:text-muted-foreground/80 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-50',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('text-xs font-semibold tracking-wide text-foreground/90 leading-none', className)}
      {...props}
    />
  );
}

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface MenuCoords {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  openUp: boolean;
}

export interface GlassSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  /** Optional eyebrow label rendered inside the Liquid Glass dropdown button card */
  label?: string;
  /** Optional leading icon rendered inside a tinted glass jewel orb */
  icon?: React.ReactNode;
}

/**
 * Senior-Grade Liquid Glass Dropdown Button Card:
 * - Translucent frosted button card with top optical catchlight, optional icon jewel & eyebrow label
 * - Portal-mounted frosted glass menu with real blur, cursor caustic spotlight, smart viewport flip & inline search
 */
export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  id,
  name,
  label,
  icon,
  'aria-label': ariaLabel,
}: GlassSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [filterQuery, setFilterQuery] = React.useState('');
  const [highlightIdx, setHighlightIdx] = React.useState(0);
  const [coords, setCoords] = React.useState<MenuCoords | null>(null);
  const [internalValue, setInternalValue] = React.useState<string>(
    defaultValue !== undefined ? String(defaultValue) : ''
  );

  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const spotRef = React.useRef<HTMLDivElement>(null);

  const options = React.useMemo<ParsedOption[]>(() => {
    const out: ParsedOption[] = [];
    React.Children.forEach(children, (child) => {
      if (React.isValidElement<any>(child) && child.type === 'option') {
        const optVal =
          child.props.value !== undefined
            ? String(child.props.value)
            : String(child.props.children ?? '');
        const optLabel = Array.isArray(child.props.children)
          ? child.props.children.join('')
          : String(child.props.children ?? optVal);
        out.push({ value: optVal, label: optLabel, disabled: Boolean(child.props.disabled) });
      }
    });
    return out;
  }, [children]);

  const filteredOptions = React.useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, filterQuery]);

  const isControlled = value !== undefined;
  const currentValue = isControlled ? String(value ?? '') : internalValue;
  const selected = options.find((o) => o.value === currentValue) || options[0];

  const updateCoords = React.useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < 240 && spaceAbove > spaceBelow;
    const minW = Math.max(rect.width, 210);
    const maxLeft = Math.max(8, window.innerWidth - minW - 8);
    setCoords({
      left: Math.min(Math.max(8, rect.left), maxLeft),
      width: minW,
      top: openUp ? undefined : rect.bottom + 8,
      bottom: openUp ? window.innerHeight - rect.top + 8 : undefined,
      openUp,
    });
  }, []);

  React.useEffect(() => {
    if (!open) {
      setFilterQuery('');
      return;
    }
    updateCoords();
    const selIndex = Math.max(
      0,
      options.findIndex((o) => o.value === selected?.value)
    );
    setHighlightIdx(selIndex);

    const onOutside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(t) &&
        (!menuRef.current || !menuRef.current.contains(t))
      ) {
        setOpen(false);
      }
    };
    const onResizeOrScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updateCoords();
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('resize', onResizeOrScroll, { passive: true });
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open, updateCoords, options, selected?.value]);

  const handleSelect = React.useCallback(
    (opt: ParsedOption) => {
      if (opt.disabled) return;
      if (!isControlled) setInternalValue(opt.value);
      if (onChange) {
        const synthetic = {
          target: { value: opt.value, name: name || '' },
          currentTarget: { value: opt.value, name: name || '' },
        } as React.ChangeEvent<HTMLSelectElement>;
        onChange(synthetic);
      }
      setOpen(false);
      triggerRef.current?.focus();
    },
    [isControlled, onChange, name]
  );

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIdx((i) => Math.min(filteredOptions.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter') {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'INPUT' && filteredOptions[highlightIdx]) {
          e.preventDefault();
          handleSelect(filteredOptions[highlightIdx]);
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, filteredOptions, highlightIdx, handleSelect]);

  const onMenuMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = menuRef.current;
    const spot = spotRef.current;
    if (!el || !spot) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    spot.style.opacity = '1';
    spot.style.background = `radial-gradient(240px circle at ${x.toFixed(1)}% ${y.toFixed(1)}%, rgba(255,255,255,0.42), var(--liquid-specular-glow) 42%, transparent 72%)`;
  };

  const onMenuMouseLeave = () => {
    if (spotRef.current) spotRef.current.style.opacity = '0';
  };

  const isCardMode = Boolean(label || icon);

  const menuBody =
    open && coords ? (
      <div
        ref={menuRef}
        role="listbox"
        onMouseMove={onMenuMouseMove}
        onMouseLeave={onMenuMouseLeave}
        style={{
          position: 'fixed',
          left: `${coords.left}px`,
          width: `${coords.width}px`,
          top: coords.top !== undefined ? `${coords.top}px` : undefined,
          bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
          transformOrigin: coords.openUp ? 'bottom center' : 'top center',
          zIndex: 9999,
        }}
        className="liquid-select-menu overflow-hidden rounded-[24px] p-2 before:pointer-events-none before:absolute before:inset-x-6 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white before:to-transparent"
      >
        {/* Top optical lens meniscus reflection */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 top-1 h-7 rounded-t-[20px] bg-gradient-to-b from-white/50 to-transparent"
        />
        {/* Live cursor-tracked caustic glow inside menu */}
        <div
          ref={spotRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
        />

        {options.length >= 8 && (
          <div className="relative z-10 mb-2 px-0.5 pt-0.5">
            <div className="glass-pill flex items-center gap-2 rounded-xl px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <Search className="h-3.5 w-3.5 shrink-0 text-primary" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => {
                  setFilterQuery(e.target.value);
                  setHighlightIdx(0);
                }}
                placeholder="Search options..."
                className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="relative z-10 max-h-64 space-y-1 overflow-y-auto pr-0.5">
          {filteredOptions.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">No matching option</p>
          ) : (
            filteredOptions.map((opt, idx) => {
              const active = opt.value === selected?.value;
              const focused = idx === highlightIdx;
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={opt.disabled}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={() => handleSelect(opt)}
                  className={cn(
                    'group flex w-full items-center justify-between gap-2.5 rounded-2xl px-3 py-2 text-left text-[13px] transition-all duration-150 disabled:opacity-40',
                    active
                      ? 'border border-blue-500/35 bg-gradient-to-r from-blue-500/20 via-sky-400/15 to-white/40 font-semibold text-blue-950 shadow-[0_6px_16px_-8px_rgba(37,99,235,0.40),inset_0_1px_0_rgba(255,255,255,0.92)]'
                      : focused
                      ? 'translate-x-0.5 bg-white/70 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                      : 'text-foreground/90 hover:translate-x-0.5 hover:bg-white/60'
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/85 bg-primary text-primary-foreground shadow-[0_3px_10px_-2px_hsl(var(--primary)/0.65)]">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    ) : null;

  return (
    <div ref={wrapperRef} className={cn('relative w-full', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={cn(
          'liquid-field group relative flex w-full items-center justify-between gap-2.5 overflow-hidden text-left text-foreground transition-all duration-200',
          'hover:-translate-y-0.5 hover:border-blue-400/60 hover:shadow-[0_14px_30px_-12px_rgba(37,99,235,0.34),inset_0_2px_0_rgba(255,255,255,1)]',
          'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-50',
          'before:pointer-events-none before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white before:to-transparent',
          isCardMode
            ? 'h-[54px] rounded-[22px] pl-2.5 pr-2.5 py-2'
            : 'h-10 rounded-2xl pl-3.5 pr-2 py-2 text-sm',
          open && 'border-blue-500/65 ring-2 ring-primary/25 shadow-[0_16px_34px_-12px_rgba(37,99,235,0.42),inset_0_2px_0_rgba(255,255,255,1)]'
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {icon && (
            <span
              className={cn(
                'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] border transition-all duration-200',
                open
                  ? 'border-blue-400/55 bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.65)]'
                  : 'border-white/90 bg-gradient-to-br from-white via-sky-50 to-blue-100/75 text-blue-600 shadow-[inset_0_1.5px_0_rgba(255,255,255,1),0_4px_10px_-4px_rgba(30,58,138,0.18)] group-hover:scale-105'
              )}
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            {label && (
              <span className="block truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {label}
              </span>
            )}
            <span className={cn('block truncate font-semibold text-foreground', isCardMode ? 'text-[13.5px] leading-tight mt-0.5' : 'text-sm')}>
              {selected?.label ?? 'Select...'}
            </span>
          </div>
        </div>

        <span
          className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-full border transition-all duration-200',
            isCardMode ? 'h-7 w-7' : 'h-6 w-6',
            open
              ? 'border-blue-400/55 bg-gradient-to-b from-blue-500 to-blue-600 text-white shadow-[0_4px_14px_-2px_rgba(37,99,235,0.65),inset_0_1px_0_rgba(255,255,255,0.5)]'
              : 'border-white/90 bg-gradient-to-b from-white/90 to-sky-50/75 text-blue-600 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_2px_6px_-2px_rgba(15,23,42,0.14)] group-hover:border-blue-300/70 group-hover:scale-105'
          )}
        >
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 transition-transform duration-200',
              open && 'rotate-180'
            )}
          />
        </span>
      </button>

      {typeof document !== 'undefined' && menuBody ? createPortal(menuBody, document.body) : menuBody}
    </div>
  );
}
