import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { browser } from 'wxt/browser';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { db } from '@/core/db';
import type { ToBackground } from '@/core/messages';
import { FREE_WATCH_LIMIT, KIND_META, WATCH_INTERVALS, type JobKind, type Watch } from '@/core/types';
import { IS_IG, SITE, toPageUrl } from '@/core/platform';
import type { LicenseState } from '@/core/license';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ConfirmButton } from '@/components/confirm-button';
import { SuccessIcon } from '@/components/ui/animated-state-icons';
import { cn } from '@/lib/utils';
import { shortDate } from './shared';

const WATCH_KINDS: JobKind[] = IS_IG ? ['profile', 'posts', 'reels', 'followers', 'following'] : ['profile', 'posts', 'followers', 'following'];

export function WatchPage({ license }: { license: LicenseState }) {
  const watches = useLiveQuery(() => db.watches.orderBy('createdAt').reverse().toArray(), []);
  const [url, setUrl] = useState('');
  const [kind, setKind] = useState<JobKind>('profile');
  const [interval, setInterval_] = useState('1440');
  const [err, setErr] = useState('');

  const isPro = license.plan === 'pro';
  const atLimit = !isPro && (watches?.length ?? 0) >= FREE_WATCH_LIMIT;

  const add = async () => {
    setErr('');
    const u = toPageUrl(url);
    if (!u) return setErr(`${SITE} 주소나 @계정을 넣어 주세요.`);
    const handle = IS_IG ? (u.match(/instagram\.com\/([A-Za-z0-9._]+)/)?.[1] ?? null) : u.match(/\/@([^/?#]+)/)?.[1];
    const w: Watch = {
      url: u,
      kind,
      label: handle ? `@${handle}` : u,
      intervalMin: Number(interval),
      enabled: true,
      createdAt: Date.now(),
    };
    const id = (await db.watches.add(w)) as number;
    setUrl('');
    await browser.runtime.sendMessage({ type: 'kx:run-watch', watchId: id } satisfies ToBackground);
  };

  const runNow = (id: number) => browser.runtime.sendMessage({ type: 'kx:run-watch', watchId: id } satisfies ToBackground);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>감시 추가</CardTitle>
          <CardDescription>정한 주기마다 뒤에서 탭을 열어 다시 모으고, 지난 결과와 비교해 바뀐 걸 알려줘요. 브라우저는 켜져 있어야 해요.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="grid gap-2 md:grid-cols-[1fr_180px_150px_auto]">
            <Input placeholder={IS_IG ? '예: https://www.instagram.com/nasa/ 또는 @nasa' : '예: https://www.threads.com/@zuck 또는 @zuck'} value={url} onChange={(e) => setUrl(e.target.value)} />
            <Select value={kind} onValueChange={(v) => setKind(v as JobKind)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WATCH_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {KIND_META[k].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={interval} onValueChange={setInterval_}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WATCH_INTERVALS.map((i) => (
                  <SelectItem key={i.min} value={String(i.min)}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={add} disabled={atLimit || !url.trim()}>
              <Plus /> 추가
            </Button>
          </div>
          {atLimit && (
            <p className="text-xs text-warning">
              무료 플랜은 감시 {FREE_WATCH_LIMIT}개까지예요.{' '}
              <a href="#/pricing" className="underline underline-offset-4">
                더 추가하려면 업그레이드
              </a>
            </p>
          )}
          {err && <p className="text-xs text-destructive">{err}</p>}
          <p className="text-xs text-muted-foreground">
            추천 조합: 계정 정보 + 매일 = 팔로워 수 추이. 팔로워 + 매일 = 새 팔로워와 언팔 확인. 팔로워가 많으면 한 번에 몇 분 걸려요.
          </p>
        </CardContent>
      </Card>

      <Card className="gap-0 divide-y py-0">
        {!watches?.length && <div className="p-6 text-center text-sm text-muted-foreground">아직 감시가 없어요. 위에서 계정을 추가해 볼까요?</div>}
        {watches?.map((w) => (
          <div key={w.id} className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm', !w.enabled && 'text-muted-foreground')}>
            <Switch checked={w.enabled} onCheckedChange={(v) => db.watches.update(w.id!, { enabled: v })} aria-label={w.enabled ? '감시 끄기' : '감시 켜기'} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{w.label.includes(KIND_META[w.kind].label) ? w.label : `${w.label} · ${KIND_META[w.kind].label}`}</span>
                {w.running && (
                  <Badge className="shrink-0 gap-1.5 border-transparent bg-warning-muted text-warning">
                    <SuccessIcon size={12} active={false} /> 모으는 중
                  </Badge>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {w.enabled ? (WATCH_INTERVALS.find((i) => i.min === w.intervalMin)?.label ?? `${w.intervalMin}분마다`) : '꺼져 있음'}
                {' · '}
                {w.lastRunAt ? `마지막 확인 ${shortDate(w.lastRunAt)}` : '아직 한 번도 안 돌았어요'}
                {w.lastCount != null && ` · ${w.lastCount.toLocaleString()}행`}
                {w.lastError && <span className="text-destructive"> · {w.lastError}</span>}
              </div>
            </div>
            <DiffBadge w={w} />
            <div className="flex shrink-0 items-center gap-1">
              {w.lastJobId && (
                <Button variant="ghost" size="sm" asChild>
                  <a href={`#/data/${w.lastJobId}`}>결과 보기</a>
                </Button>
              )}
              <Button variant="outline" size="sm" disabled={w.running} onClick={() => runNow(w.id!)}>
                {w.running ? <SuccessIcon size={16} active={false} /> : <RefreshCw />} {w.running ? '모으는 중...' : '지금 확인'}
              </Button>
              <ConfirmButton
                size="icon"
                variant="ghost"
                className="size-8 text-muted-foreground hover:bg-danger-muted hover:text-danger"
                aria-label="감시 삭제"
                title="감시를 삭제할까요?"
                description="지금까지 모은 데이터는 그대로 남아요."
                confirmLabel="삭제"
                destructive
                onConfirm={() => db.watches.delete(w.id!)}
              >
                <Trash2 />
              </ConfirmButton>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

function hasChange(w: Watch) {
  const d = w.lastDiff;
  if (!d || !w.prevCount) return false;
  return !!(d.added || d.removed || d.followerDelta);
}

function DiffBadge({ w }: { w: Watch }) {
  const d = w.lastDiff;
  if (!d || w.prevCount == null) return <span className="text-xs text-muted-foreground">다음 확인부터 비교해요</span>;
  if (w.kind === 'profile') {
    const f = d.followerDelta;
    if (f == null) return <span className="text-xs text-muted-foreground">—</span>;
    const cls = f > 0 ? 'bg-success-muted text-success' : f < 0 ? 'bg-danger-muted text-danger' : 'bg-muted text-muted-foreground';
    return (
      <Badge className={cn('border-transparent', cls)}>
        팔로워 {f > 0 ? '+' : ''}
        {f.toLocaleString()}
      </Badge>
    );
  }
  return (
    <span className="flex gap-1">
      <Badge className={cn('border-transparent', d.added ? 'bg-mark font-semibold text-black' : 'bg-muted text-muted-foreground')}>새로 {d.added.toLocaleString()}</Badge>
      <Badge className="border-transparent bg-danger-muted text-danger">빠짐 {d.removed.toLocaleString()}</Badge>
    </span>
  );
}
