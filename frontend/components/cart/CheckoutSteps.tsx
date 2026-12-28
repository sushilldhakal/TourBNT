import { Check, CheckCircle, CreditCard, ShoppingCart } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CheckoutStepsProps {
    currentStep: number;
    itemCount?: number;
}

const STEPS = [
    { name: 'Cart', icon: ShoppingCart },
    { name: 'Checkout', icon: CreditCard },
    { name: 'Confirmation', icon: CheckCircle },
];

/** Cart → Checkout → Confirmation, with the current step marked. */
export function CheckoutSteps({ currentStep, itemCount = 0 }: CheckoutStepsProps) {
    return (
        <ol className="mx-auto mb-10 flex max-w-2xl items-start" aria-label="Booking steps">
            {STEPS.map(({ name, icon }, index) => {
                const done = index < currentStep;
                const current = index === currentStep;
                const Icon = done ? Check : icon;
                return (
                    <li key={name} aria-current={current ? 'step' : undefined} className="relative flex flex-1 flex-col items-center gap-2">
                        {index > 0 && (
                            <span aria-hidden="true" className={cn('absolute right-1/2 top-6 h-0.5 w-full -translate-y-1/2', index <= currentStep ? 'bg-primary' : 'bg-border')} />
                        )}
                        <span className={cn('relative z-10 flex h-12 w-12 items-center justify-center rounded-full border-2', done || current ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground')}>
                            <Icon className="h-6 w-6" aria-hidden="true" />
                            {index === 0 && itemCount > 0 && (
                                <span className="absolute -right-2 -top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-red-700 px-1 text-xs font-bold text-white">{itemCount}</span>
                            )}
                        </span>
                        <span className={cn('text-sm font-semibold', !current && 'text-muted-foreground')}>{name}{done && <span className="sr-only"> (done)</span>}</span>
                    </li>
                );
            })}
        </ol>
    );
}
