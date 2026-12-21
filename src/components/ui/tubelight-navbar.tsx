/**
 * 형광등 탭 바. 선택한 탭 위에 불빛이 켜지고, 탭을 바꾸면 불빛이 미끄러져 이동한다.
 * 원본은 화면 하단 고정 내비였지만 여기선 페이지 안에서 쓰는 제어형 탭으로 바꿨다.
 */
import { useId } from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TubeNavItem<V extends string = string> {
  name: string;
  value: V;
  icon: LucideIcon;
}

interface NavBarProps<V extends string> {
  items: TubeNavItem<V>[];
  value: V;
  onChange: (value: V) => void;
  className?: string;
  /** 탭 묶음의 배치 (기본: 넘치면 줄바꿈) */
  innerClassName?: string;
}

export function NavBar<V extends string>({ items, value, onChange, className, innerClassName }: NavBarProps<V>) {
  const layoutId = useId();
  return (
    <div className={cn('inline-flex max-w-full', className)}>
      {/* 가로 스크롤로 숨기지 않고 줄바꿈: 좁은 창에서도 마지막 탭이 보이게 */}
      <div className={cn('flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1', innerClassName)}>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = value === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => onChange(item.value)}
              className={cn(
                'relative z-0 flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-semibold transition-colors',
                isActive ? 'text-foreground' : 'text-foreground/60 hover:text-foreground',
              )}
              aria-pressed={isActive}
            >
              <Icon size={16} strokeWidth={2.25} />
              <span>{item.name}</span>
              {/* 선택 표시: 바탕 판이 미끄러져 이동하고, 위에 가는 선 하나 (번지는 빛은 뺌) */}
              {isActive && (
                <motion.div layoutId={layoutId} className="absolute inset-0 -z-10 rounded-md bg-muted" initial={false} transition={{ type: 'spring', stiffness: 400, damping: 34 }}>
                  <div className="absolute -top-1 left-1/2 h-[3px] w-7 -translate-x-1/2 rounded-full bg-mark" />
                </motion.div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
