import * as React from 'react';
import { ChevronDown, Check } from 'lucide-react';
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

/**
 * Optical Liquid Glass Select dropdown (100% theme-safe in BOTH Light & Dark modes).
 * Backed by CSS variables (`.liquid-field` & `.liquid-select-menu`) — never falls back to white OS popups.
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
  'aria-label': ariaLabel,
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const [open, setOpen] = React.useState(false);
  const [internalValue, setInternalValue] = React.useState<string>(
    defaultValue !== undefined ? String(defaultValue) : ''
  );
  const wrapperRef = React.useRef<HTMLDivElement>(null);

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

  const isControlled = value !== undefined;
  const currentValue = isControlled ? String(value ?? '') : internalValue;
  const selected = options.find((o) => o.value === currentValue) || options[0];

  React.useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleSelect = (opt: ParsedOption) => {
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
  };

  return (
    <div ref={wrapperRef} className={cn('relative w-full', open && 'z-[60]')}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={cn(
          'liquid-field flex h-10 w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-left text-sm text-foreground transition-all hover:border-primary/60 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-primary ring-2 ring-primary/25',
          className
        )}
      >
        <span className="truncate">{selected?.label ?? 'Select...'}</span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150',
            open && 'rotate-180 text-primary'
          )}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="liquid-select-menu absolute left-0 right-0 top-[calc(100%+6px)] z-[60] max-h-64 overflow-y-auto rounded-2xl p-1.5"
        >
          {options.map((opt) => {
            const active = opt.value === selected?.value;
            return (
              <button
                key={`${opt.value}-${opt.label}`}
                type="button"
                role="option"
                aria-selected={active}
                disabled={opt.disabled}
                onClick={() => handleSelect(opt)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors disabled:opacity-40',
                  active
                    ? 'bg-primary/15 font-semibold text-primary dark:bg-primary/20 dark:text-teal-200'
                    : 'text-foreground hover:bg-foreground/10 dark:hover:bg-white/10'
                )}
              >
                <span className="truncate">{opt.label}</span>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
