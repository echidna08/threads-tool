import { useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { compareLists, mergeUnique } from '@/core/analysis';
import type { Row } from '@/core/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { fmt, JobPicker, saveAsJob, useJobsOf, useRows } from './shared';

type Tab = 'both' | 'onlyA' | 'onlyB' | 'union';

export function ComparePage() {
  const jobs = useJobsOf('user');
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const rowsA = useRows(a);
  const rowsB = useRows(b);
  const [tab, setTab] = useState<Tab>('both');
  const [saved, setSaved] = useState<number | null>(null);

  const cmp = useMemo(() => (rowsA && rowsB ? compareLists(rowsA, rowsB) : null), [rowsA, rowsB]);
  const union = useMemo(() => (rowsA && rowsB ? mergeUnique([rowsA, rowsB]) : []), [rowsA, rowsB]);
  const jobA = jobs.find((j) => j.id === a);
  const jobB = jobs.find((j) => j.id === b);

  const lists: Record<Tab, { label: string; hint: string; rows: Row[] }> = {
    both: { label: '둘 다 팔로우', hint: '두 계정 모두의 팔로워. 이 분야에 확실히 관심 있는 사람', rows: cmp?.both ?? [] },
    onlyA: { label: `A에만`, hint: `${jobA?.label ?? 'A'}에만 있는 사람. B가 아직 못 잡은 고객`, rows: cmp?.onlyA ?? [] },
    onlyB: { label: `B에만`, hint: `${jobB?.label ?? 'B'}에만 있는 사람. A가 아직 못 잡은 고객`, rows: cmp?.onlyB ?? [] },
    union: { label: '합치기', hint: '둘을 합치고 중복을 뺀 전체', rows: union },
  };

  const pct = (x: number, base: number) => (base ? `${((x / base) * 100).toFixed(1)}%` : '—');

  const save = async () => {
    const l = lists[tab];
    const id = await saveAsJob(`${jobA?.label} × ${jobB?.label} · ${l.label}`, 'search_users', l.rows, '계정 비교에서 만든 목록');
    setSaved(id);
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3 border-b pb-6">
        <div>
          <h2 className="text-base font-bold">두 목록을 비교해요</h2>
          <p className="text-sm text-muted-foreground">경쟁 계정 두 개의 팔로워를 넣으면 겹치는 사람, 한쪽에만 있는 사람, 합친 목록이 나와요.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">A</div>
            <JobPicker
              jobs={jobs}
              value={a}
              onChange={(id) => {
                setA(id);
                if (id === b) setB(null);
              }}
            />
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">B</div>
            <JobPicker jobs={jobs.filter((j) => j.id !== a)} value={b} onChange={setB} />
          </div>
          {jobs.length < 2 && <p className="text-sm text-muted-foreground md:col-span-2">비교하려면 계정 목록이 2개 이상 필요해요. 경쟁 계정 하나 더 모아 볼까요?</p>}
        </div>
      </section>

      {cmp && rowsA && rowsB && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(lists) as Tab[]).map((k) => (
              <button key={k} onClick={() => setTab(k)} className="text-left">
                <Card className={cn('gap-1 p-4 transition-colors', tab === k ? 'border-foreground' : 'hover:border-foreground/40')}>
                  <div className="text-xs text-muted-foreground">{lists[k].label}</div>
                  <div className="text-xl font-bold tabular-nums tracking-tight">{fmt(lists[k].rows.length)}</div>
                  <div className="text-xs text-muted-foreground">
                    {k === 'both' && `A의 ${pct(cmp.both.length, rowsA.length)} · B의 ${pct(cmp.both.length, rowsB.length)}`}
                    {k === 'onlyA' && `A의 ${pct(cmp.onlyA.length, rowsA.length)}`}
                    {k === 'onlyB' && `B의 ${pct(cmp.onlyB.length, rowsB.length)}`}
                    {k === 'union' && `A ${fmt(rowsA.length)} + B ${fmt(rowsB.length)}`}
                  </div>
                </Card>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted-foreground">{lists[tab].hint}</p>
            <Button size="sm" className="ml-auto" onClick={save} disabled={!lists[tab].rows.length}>
              <Save /> 이 목록 저장
            </Button>
          </div>
          {saved && (
            <p className="text-sm text-success">
              저장했어요. 리드 찾기나{' '}
              <a href={`#/data/${saved}`} className="underline underline-offset-4">
                저장된 데이터
              </a>
              에서 바로 쓸 수 있어요.
            </p>
          )}

          <Card className="gap-0 py-0">
            {!lists[tab].rows.length && (
              <div className="p-6 text-center text-sm text-muted-foreground">
                {tab === 'both' ? '겹치는 사람이 없어요. 분야가 다른 계정이거나, 한쪽 목록이 아직 덜 모였을 수 있어요.' : '해당하는 사람이 없어요.'}
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 p-4 text-sm empty:hidden sm:grid-cols-3 lg:grid-cols-4">
              {lists[tab].rows.slice(0, 200).map((r) => (
                <a key={r.id} href={String(r.data.url)} target="_blank" rel="noreferrer" className="truncate hover:underline">
                  @{String(r.data.username)} <span className="text-muted-foreground">{String(r.data.full_name ?? '')}</span>
                </a>
              ))}
            </div>
            {lists[tab].rows.length > 200 && <div className="border-t px-4 py-2 text-xs text-muted-foreground">200명까지만 보여요. 저장하면 전부 들어가요.</div>}
          </Card>
        </>
      )}
    </div>
  );
}
