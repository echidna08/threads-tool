/** 몇 개 중 하나 고르기 (속도·개수 같은 단계 선택). 숫자 칸 대신 쓴다 */
import { cn } from '@/lib/utils';

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  hint?: string;
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  disabled,
  className,
}: {
  options: SegmentOption<V>[];
  value: V | null;
  onChange: (v: V) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cn('inline-flex flex-wrap gap-1 rounded-lg border bg-card p-1', disabled && 'opacity-60', className)}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            title={o.hint}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm transition-colors',
              on ? 'bg-primary font-semibold text-primary-foreground' : 'text-foreground/70 hover:bg-muted hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
