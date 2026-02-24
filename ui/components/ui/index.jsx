import { Loader, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { forwardRef } from 'react';

export const Button = forwardRef(({ className, variant = 'default', size = 'default', children, ...props }, ref) => {
    const variants = {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline: 'border border-border bg-transparent hover:bg-secondary text-foreground',
        ghost: 'hover:bg-secondary text-foreground',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
    };
    const sizes = {
        default: 'h-9 px-4 py-2 text-sm',
        sm: 'h-7 px-3 text-xs',
        lg: 'h-11 px-6 text-base',
        icon: 'h-9 w-9',
    };
    return (
        <button
            ref={ref}
            className={cn(
                'focus-visible:ring-ring inline-flex cursor-pointer items-center justify-center gap-2 rounded-md font-medium transition-colors focus-visible:ring-2 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50',
                variants[variant],
                sizes[size],
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
});
Button.displayName = 'Button';

export const Input = forwardRef(({ className, ...props }, ref) => (
    <input
        ref={ref}
        className={cn(
            'border-input bg-input text-foreground placeholder:text-muted-foreground focus-visible:ring-ring flex h-9 w-full rounded-md border px-3 py-1 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50',
            className,
        )}
        {...props}
    />
));
Input.displayName = 'Input';

export const Textarea = forwardRef(({ className, ...props }, ref) => (
    <textarea
        ref={ref}
        className={cn(
            'border-input bg-input text-foreground placeholder:text-muted-foreground focus-visible:ring-ring flex min-h-[80px] w-full resize-none rounded-md border px-3 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50',
            className,
        )}
        {...props}
    />
));
Textarea.displayName = 'Textarea';

export function Label({ className, ...props }) {
    return <label className={cn('text-muted-foreground text-xs leading-none font-medium', className)} {...props} />;
}

export function Card({ className, ...props }) {
    return <div className={cn('border-border bg-card text-card-foreground rounded-lg border', className)} {...props} />;
}

export function CardHeader({ className, ...props }) {
    return <div className={cn('flex flex-col space-y-1.5 p-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }) {
    return <h3 className={cn('font-display text-base leading-none font-bold tracking-tight', className)} {...props} />;
}

export function CardContent({ className, ...props }) {
    return <div className={cn('p-5 pt-0', className)} {...props} />;
}

export function Badge({ className, variant = 'default', ...props }) {
    const variants = {
        default: 'bg-primary/15 text-primary border-primary/20',
        secondary: 'bg-secondary text-secondary-foreground border-border',
        destructive: 'bg-destructive/15 text-destructive border-destructive/20',
        outline: 'border border-border text-foreground',
    };
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium transition-colors',
                variants[variant],
                className,
            )}
            {...props}
        />
    );
}

export function Select({ value, onChange, children, className, placeholder }) {
    return (
        <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={cn(
                'border-input bg-input text-foreground focus-visible:ring-ring flex h-9 w-full cursor-pointer rounded-md border px-3 py-1 text-sm focus-visible:ring-2 focus-visible:outline-hidden',
                className,
            )}
        >
            {placeholder && <option value="">{placeholder}</option>}
            {children}
        </select>
    );
}

export function Separator({ className, ...props }) {
    return <div className={cn('bg-border h-px w-full shrink-0', className)} {...props} />;
}

export function Spinner({ className }) {
    return <Loader className={cn('h-4 w-4 animate-spin', className)} />;
}

export function ToastContainer({ toasts, dismiss }) {
    return (
        <div className="fixed right-4 bottom-4 z-50 flex flex-col gap-2">
            {toasts.map((t) => (
                <div
                    key={t.id}
                    className={cn(
                        'glass animate-in slide-in-from-right-5 flex max-w-sm min-w-72 items-start gap-3 rounded-lg px-4 py-3 shadow-lg',
                        t.variant === 'destructive' && 'border-destructive/30',
                    )}
                >
                    <div className="min-w-0 flex-1">
                        {t.title && <p className="text-sm font-medium">{t.title}</p>}
                        {t.description && <p className="text-muted-foreground mt-0.5 text-xs">{t.description}</p>}
                    </div>
                    <button
                        onClick={() => dismiss(t.id)}
                        className="text-muted-foreground hover:text-foreground text-xs"
                    >
                        ✕
                    </button>
                </div>
            ))}
        </div>
    );
}

export function Modal({ open, onClose, title, children, className }) {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
            <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" />
            <div
                className={cn(
                    'glass scrollbar-thin relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl shadow-2xl',
                    className,
                )}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="border-border flex items-center justify-between border-b p-5">
                    <h2 className="font-display text-base font-bold">{title}</h2>
                    <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="p-5">{children}</div>
            </div>
        </div>
    );
}

export function FormField({ label, children, className }) {
    return (
        <div className={cn('flex flex-col gap-1.5', className)}>
            {label && <Label>{label}</Label>}
            {children}
        </div>
    );
}
