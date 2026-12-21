import React, { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type NavItemData = {
  id: string;
  title: string;
  icon: React.ElementType;
  badge?: number | string;
  shortcut?: string;
  children?: NavItemData[];
};

export type NavGroupData = {
  heading?: string;
  items: NavItemData[];
};

export interface SwitcherOption {
  id: string;
  label: string;
  sub?: string;
  disabled?: boolean;
}

/** 사이드바 맨 위 제품/워크스페이스 전환 드롭다운 */
export function WorkspaceSwitcher({
  options,
  selected,
  onSelect,
  footer,
  logo,
}: {
  options: SwitcherOption[];
  selected: string;
  onSelect: (id: string) => void;
  footer?: ReactNode;
  /** 글자 대신 보여줄 로고 */
  logo?: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const current = options.find((o) => o.id === selected) ?? options[0];

  return (
    <div className="relative">
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="group mb-4 flex cursor-pointer select-none items-center justify-between rounded-md px-2 py-2 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
      >
        <div className="flex items-center gap-3">
          {logo ?? (
            <div className="flex size-8 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground shadow-sm">
              {current.label.charAt(0)}
            </div>
          )}
          <div className="flex flex-col overflow-hidden">
            <span className="mb-1 max-w-[140px] truncate text-sm font-bold leading-none tracking-tight text-foreground">{current.label}</span>
            {current.sub && <span className="text-xs leading-none text-foreground/60">{current.sub}</span>}
          </div>
        </div>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-foreground/70" strokeWidth={1.5} />
      </div>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute left-0 top-[52px] z-50 flex w-full flex-col gap-0.5 rounded-xl border border-border/50 bg-card py-1 shadow-xl animate-in fade-in zoom-in-95 duration-100">
            {options.map((o) => (
              <div
                key={o.id}
                onClick={() => {
                  if (o.disabled) return;
                  onSelect(o.id);
                  setIsOpen(false);
                }}
                className={cn(
                  'mx-1 flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors',
                  o.disabled ? 'cursor-default text-muted-foreground/60' : 'cursor-pointer',
                  current.id === o.id ? 'bg-primary/10 font-medium text-primary' : !o.disabled && 'text-foreground/80 hover:bg-black/5 dark:hover:bg-white/5',
                )}
              >
                <span>{o.label}</span>
                {o.sub && <span className="text-2xs text-muted-foreground">{o.sub}</span>}
              </div>
            ))}
            {footer && (
              <>
                <div className="mx-2 my-1 h-px bg-border/50" />
                {footer}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function NavItem({ item, activeId, onSelect, level = 0 }: { item: NavItemData; activeId: string; onSelect: (id: string) => void; level?: number }) {
  const isActive = activeId === item.id;
  const hasChildren = !!item.children;
  const [isOpen, setIsOpen] = useState(false);

  const handleClick = () => {
    if (hasChildren) setIsOpen(!isOpen);
    else onSelect(item.id);
  };

  return (
    <div className="flex w-full flex-col">
      <div
        className={cn(
          'group relative flex cursor-pointer select-none items-center justify-between rounded-md px-2.5 py-2 transition-all duration-200',
          // 지금 페이지: 카드 한 장 + 왼쪽 형광펜 한 획
          isActive
            ? 'bg-card font-semibold text-foreground shadow-[0_0_0_1px_var(--border)] before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-mark'
            : 'text-foreground/80 hover:bg-black/[0.04] hover:text-foreground',
        )}
        style={{ paddingLeft: `${level * 12 + 10}px` }}
        onClick={handleClick}
      >
        <div className="flex items-center gap-2.5">
          <item.icon className={cn('size-[18px] transition-colors', isActive ? 'text-foreground' : 'text-foreground/70 group-hover:text-foreground')} strokeWidth={1.75} />
          <span className="truncate text-sm">{item.title}</span>
        </div>
        <div className="flex items-center gap-2">
          {item.shortcut && (
            <kbd className="hidden h-5 items-center justify-center rounded-sm border border-border/50 bg-background/50 px-1.5 font-mono text-2xs font-medium text-muted-foreground/60 shadow-xs group-hover:inline-flex">
              {item.shortcut}
            </kbd>
          )}
          {item.badge != null && item.badge !== 0 && (
            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-foreground/[0.07] px-1.5 text-2xs font-medium text-foreground/70">{item.badge}</span>
          )}
          {hasChildren && <ChevronRight className={cn('size-3.5 text-muted-foreground/50 transition-transform duration-200', isOpen && 'rotate-90')} strokeWidth={2} />}
        </div>
      </div>

      {hasChildren && (
        <div className={cn('grid transition-[grid-template-rows,opacity] duration-300 ease-in-out', isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
          <div className="relative mt-0.5 flex min-h-0 flex-col gap-0.5 overflow-hidden">
            <div className="absolute bottom-0 top-0 border-l border-black/5 dark:border-white/5" style={{ left: `${level * 12 + 17.5}px` }} />
            {item.children!.map((child) => (
              <NavItem key={child.id} item={child} activeId={activeId} onSelect={onSelect} level={level + 1} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SidebarNav({
  className,
  groups,
  bottomItems = [],
  activeId,
  onSelect,
  header,
}: {
  className?: string;
  groups: NavGroupData[];
  bottomItems?: NavItemData[];
  activeId: string;
  onSelect: (id: string) => void;
  header?: ReactNode;
}) {
  return (
    <div className={cn('flex h-full w-[260px] flex-col p-3 font-sans', className)}>
      {header}
      <div className="mt-2 flex flex-1 flex-col gap-4 overflow-y-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {groups.map((group, idx) => (
          <div key={idx} className="flex flex-col gap-0.5">
            {group.heading && <span className="mb-1 px-2.5 text-xs font-semibold tracking-wider text-foreground/50">{group.heading}</span>}
            {group.items.map((item) => (
              <NavItem key={item.id} item={item} activeId={activeId} onSelect={onSelect} />
            ))}
          </div>
        ))}
      </div>
      {bottomItems.length > 0 && (
        <div className="mt-auto flex flex-col gap-0.5 border-t border-border/50 pt-4">
          {bottomItems.map((item) => (
            <NavItem key={item.id} item={item} activeId={activeId} onSelect={onSelect} />
          ))}
        </div>
      )}
    </div>
  );
}
