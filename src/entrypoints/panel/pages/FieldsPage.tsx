import { useEffect, useState } from 'react';
import { Check, GripVertical, Pencil, RotateCcw, X } from 'lucide-react';
import { KIND_META, type JobKind } from '@/core/types';
import { COND_LABEL, getFields, resetFields, saveFields, type CondOp, type FieldDef } from '@/core/fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ConfirmButton } from '@/components/confirm-button';
import { NavBar } from '@/components/ui/tubelight-navbar';
import { KIND_ICON } from '@/components/kind-icon';
import { cn } from '@/lib/utils';

const KINDS = Object.keys(KIND_META) as JobKind[];
const NAV_ITEMS = KINDS.map((k) => ({ name: KIND_META[k].label, value: k, icon: KIND_ICON[k] }));
const OPS = Object.keys(COND_LABEL) as CondOp[];

export function FieldsPage() {
  const [kind, setKind] = useState<JobKind>('posts');
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [condOpen, setCondOpen] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const load = async (k: JobKind) => {
    setFields(await getFields(k));
    setDirty(false);
    setSaved(false);
    setEditing(null);
    setCondOpen(null);
  };
  useEffect(() => {
    void load(kind);
  }, [kind]);

  const update = (key: string, patch: Partial<FieldDef>) => {
    setFields((fs) => fs.map((f) => (f.key === key ? { ...f, ...patch } : f)));
    setDirty(true);
    setSaved(false);
  };

  const move = (from: number, to: number) => {
    if (from === to) return;
    setFields((fs) => {
      const next = [...fs];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setDirty(true);
    setSaved(false);
  };

  const save = async () => {
    await saveFields(kind, fields);
    setDirty(false);
    setSaved(true);
  };

  const reset = async () => {
    await resetFields(kind);
    await load(kind);
  };

  const enabledCount = fields.filter((f) => f.enabled).length;

  return (
    <div className="space-y-5">
      <div className="pt-2">
        <div className="mb-3 text-sm font-medium text-foreground/70">수집 종류</div>
        {/* 10개라 좁은 창에선 한 줄이 깨진다 → 5칸씩 두 줄로 고르게, 넓으면 한 줄 */}
        <NavBar items={NAV_ITEMS} value={kind} onChange={setKind} className="w-full 2xl:w-auto" innerClassName="grid w-full grid-cols-2 sm:grid-cols-5 2xl:flex 2xl:w-auto" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-lg font-semibold">{KIND_META[kind].label}</div>
          <div className="text-sm text-muted-foreground">
            {fields.length}개 필드 중 {enabledCount}개 켜짐 · 끌어서 순서를 바꿔요
          </div>
        </div>
        <div className="flex items-center gap-2">
          {saved && <span className="text-sm text-success">저장했어요.</span>}
          <ConfirmButton variant="outline" title="기본값으로 되돌릴까요?" description="이 종류의 필드 이름, 순서, 조건이 처음 상태로 돌아가요." confirmLabel="되돌리기" onConfirm={reset}>
            <RotateCcw /> 초기화
          </ConfirmButton>
          <Button onClick={save} disabled={!dirty}>
            저장
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        {fields.map((f, i) => {
          const hasCond = !!f.cond && (f.cond.op === 'not_empty' || f.cond.value !== '');
          return (
            <Card
              key={f.key}
              draggable={editing !== f.key && condOpen !== f.key}
              onDragStart={() => setDragIdx(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx != null) move(dragIdx, i);
                setDragIdx(null);
              }}
              onDragEnd={() => setDragIdx(null)}
              className={cn('gap-0 py-0 transition-opacity', dragIdx === i && 'opacity-40', !f.enabled && 'opacity-60')}
            >
              <div className="flex items-center gap-3 px-3 py-2.5">
                <GripVertical className="size-4 cursor-grab text-muted-foreground/50" />
                <div className="min-w-0 flex-1">
                  {editing === f.key ? (
                    <div className="flex items-center gap-2">
                      <Input
                        autoFocus
                        className="h-8 max-w-xs"
                        defaultValue={f.label}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            update(f.key, { label: (e.target as HTMLInputElement).value.trim() || f.label });
                            setEditing(null);
                          }
                          if (e.key === 'Escape') setEditing(null);
                        }}
                        onBlur={(e) => {
                          update(f.key, { label: e.target.value.trim() || f.label });
                          setEditing(null);
                        }}
                      />
                      <span className="text-xs text-muted-foreground">Enter로 확정</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{f.label}</span>
                      <span className="font-mono text-2xs text-muted-foreground/60">{f.key}</span>
                      {hasCond && (
                        <Badge variant="secondary" className="text-2xs">
                          {COND_LABEL[f.cond!.op]}
                          {f.cond!.op !== 'not_empty' && ` "${f.cond!.value}"`}
                        </Badge>
                      )}
                    </div>
                  )}
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => setEditing(editing === f.key ? null : f.key)} aria-label="이름 바꾸기">
                  <Pencil />
                </Button>
                <Button variant={hasCond ? 'secondary' : 'outline'} size="sm" onClick={() => setCondOpen(condOpen === f.key ? null : f.key)}>
                  조건
                </Button>
                <Switch checked={f.enabled} onCheckedChange={(v) => update(f.key, { enabled: v })} aria-label={f.enabled ? '켜짐' : '꺼짐'} />
              </div>

              {condOpen === f.key && (
                <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-3 py-2.5">
                  <span className="text-xs text-muted-foreground">이 값이</span>
                  <Select value={f.cond?.op ?? 'contains'} onValueChange={(op) => update(f.key, { cond: { op: op as CondOp, value: f.cond?.value ?? '' } })}>
                    <SelectTrigger className="h-8 w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {OPS.map((op) => (
                        <SelectItem key={op} value={op}>
                          {COND_LABEL[op]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(f.cond?.op ?? 'contains') !== 'not_empty' && (
                    <Input
                      className="h-8 w-56"
                      placeholder={f.cond?.op === 'gte' || f.cond?.op === 'lte' ? '숫자' : '찾을 말'}
                      value={f.cond?.value ?? ''}
                      onChange={(e) => update(f.key, { cond: { op: f.cond?.op ?? 'contains', value: e.target.value } })}
                    />
                  )}
                  <span className="text-xs text-muted-foreground">인 행만 남겨요</span>
                  <div className="ml-auto flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => update(f.key, { cond: null })}>
                      <X /> 조건 지우기
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setCondOpen(null)}>
                      <Check /> 닫기
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        꺼진 필드는 저장된 데이터 표와 내보내기에서 빠져요. 조건은 저장된 데이터를 볼 때와 내보낼 때 적용돼요. 수집 자체는 항상 전부 모아 두니 나중에 바꿔도 돼요.
      </p>
    </div>
  );
}
