import { useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { Play, Square } from 'lucide-react';
import { db } from '@/core/db';
import { runInTab } from '@/core/runner';
import { getSettings } from '@/core/settings';
import { FREE_EXPORT_LIMIT, KIND_META, type JobKind } from '@/core/types';
import { IS_IG, SITE, toPageUrl } from '@/core/platform';
import type { LicenseState } from '@/core/license';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Segmented } from '@/components/segmented';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parseUrls(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\n,\s]+/)) {
    const s = toPageUrl(raw);
    if (s) out.push(s);
  }
  return [...new Set(out)];
}

const BATCH_KINDS: JobKind[] = IS_IG ? ['profile', 'posts', 'reels', 'followers', 'following'] : ['profile', 'posts', 'followers', 'following'];

/** 탭을 여는 간격: ms 숫자 대신 세 단계 */
const GAPS = [
  { value: '3000', label: '느긋하게', hint: '3초마다. 계정 보호가 먼저' },
  { value: '1500', label: '보통', hint: '1.5초마다' },
  { value: '800', label: '빠르게', hint: `0.8초마다. ${SITE}가 잠시 막을 수 있어요` },
];

export function UrlsPage({ license }: { license: LicenseState }) {
  const [text, setText] = useState('');
  const [delay, setDelay] = useState(1500);
  const [mode, setMode] = useState<'open' | 'collect'>('open');
  const [kind, setKind] = useState<JobKind>('profile');
  const [log, setLog] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [running, setRunning] = useState(false);
  const stopRef = useRef(false);

  const urls = parseUrls(text);
  const isPro = license.plan === 'pro';
  const limit = isPro ? Infinity : FREE_EXPORT_LIMIT;
  const effective = urls.slice(0, limit);

  const push = (s: string) => setLog((l) => [...l.slice(-199), `${new Date().toLocaleTimeString('ko-KR')} ${s}`]);

  const openAll = async () => {
    setRunning(true);
    stopRef.current = false;
    setProgress({ done: 0, total: effective.length });
    for (const [i, u] of effective.entries()) {
      if (stopRef.current) break;
      await browser.tabs.create({ url: u, active: false });
      push(`${u} 열었어요`);
      setProgress({ done: i + 1, total: effective.length });
      await sleep(delay);
    }
    push(stopRef.current ? '멈췄어요.' : '다 열었어요.');
    setRunning(false);
  };

  const collectAll = async () => {
    setRunning(true);
    stopRef.current = false;
    let jobId: number | null = null;
    try {
      const settings = await getSettings();
      jobId = (await db.jobs.add({
        platform: 'threads',
        kind,
        label: `${KIND_META[kind].label} 묶음 ${effective.length}개`,
        sourceUrl: effective[0] ?? '',
        status: 'running',
        count: 0,
        createdAt: Date.now(),
      } as any)) as number;
      push(`작업 #${jobId} 시작 · ${effective.length}개`);
      setProgress({ done: 0, total: effective.length });
      let okCount = 0;
      for (let i = 0; i < effective.length; i++) {
        if (stopRef.current) break;
        const u = effective[i];
        push(`[${i + 1}/${effective.length}] ${u}`);
        const r = await runInTab({ url: u, kind, jobId, settings, batch: true, timeoutMs: 4 * 60 * 1000, shouldStop: () => stopRef.current });
        if (r.ok) {
          okCount++;
          push(`  → ${r.count.toLocaleString()}행`);
        } else if (!stopRef.current) push(`  → 못 모았어요: ${r.error}`);
        setProgress({ done: i + 1, total: effective.length });
        if (stopRef.current) break;
        await sleep(delay);
      }
      const total = await db.rows.where('jobId').equals(jobId).count();
      await db.jobs.update(jobId, {
        status: stopRef.current ? 'stopped' : 'done',
        finishedAt: Date.now(),
        count: total,
        note: `${okCount}/${effective.length}개에서 모았어요`,
      });
      push(`${stopRef.current ? '멈췄어요' : '다 모았어요'}. 총 ${total.toLocaleString()}행 · 저장된 데이터 #${jobId}`);
    } catch (e: any) {
      push(`문제가 생겨 멈췄어요: ${String(e?.message ?? e)}`);
      if (jobId != null) await db.jobs.update(jobId, { status: 'error', finishedAt: Date.now(), note: String(e?.message ?? e) }).catch(() => {});
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>URL 또는 @계정 목록</CardTitle>
            <CardDescription>줄바꿈이나 쉼표로 나눠 주세요. 저장된 데이터의 프로필 링크 열을 복사해 붙여 넣어도 돼요.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Textarea
              className="h-56 font-mono text-xs"
              placeholder={IS_IG ? 'https://www.instagram.com/instagram/\n@nasa\nnatgeo' : 'https://www.threads.com/@zuck\n@instagram\nmosseri'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={running}
            />
            <div className="text-xs text-muted-foreground">
              인식한 URL {urls.length.toLocaleString()}개
              {!isPro && urls.length > limit && <span className="text-warning"> · 무료 플랜은 {limit}개까지 열려요</span>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4">
            <RadioGroup value={mode} onValueChange={(v) => setMode(v as 'open' | 'collect')} disabled={running} className="flex gap-5">
              <div className="flex items-center gap-2">
                <RadioGroupItem value="open" id="mode-open" />
                <Label htmlFor="mode-open">열기만</Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="collect" id="mode-collect" />
                <Label htmlFor="mode-collect">열면서 바로 모으기</Label>
              </div>
            </RadioGroup>

            {mode === 'collect' && (
              <div className="space-y-1.5">
                <Label>각 URL에서 모을 것</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as JobKind)} disabled={running}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BATCH_KINDS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {KIND_META[k].label} — {KIND_META[k].hint}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">탭을 하나씩 뒤에서 열어 모으고 닫아요. 결과는 한 작업으로 합쳐요. 이 제어판 탭은 열어 두세요.</p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>여는 속도</Label>
              <div>
                <Segmented options={GAPS} value={GAPS.some((g) => Number(g.value) === delay) ? String(delay) : null} onChange={(v) => setDelay(Number(v))} disabled={running} />
              </div>
            </div>

            {!running ? (
              <Button disabled={!effective.length} onClick={mode === 'open' ? openAll : collectAll}>
                <Play /> {mode === 'open' ? `${effective.length}개 열기` : `${effective.length}개 모으기`}
              </Button>
            ) : (
              <Button variant="outline" onClick={() => (stopRef.current = true)}>
                <Square /> 멈추기
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>진행</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* 진행 막대: 형광펜으로 칠해지는 만큼 */}
          {progress && (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-bold tabular-nums">
                  <span className="mark">{progress.done.toLocaleString()}</span> / {progress.total.toLocaleString()}개
                </span>
                <span className="text-xs text-muted-foreground">{running ? '진행 중' : progress.done >= progress.total ? '끝났어요' : '멈췄어요'}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-mark transition-[width] duration-500" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
            </div>
          )}
          <div className="h-[380px] overflow-auto rounded-lg bg-secondary p-3 font-mono text-2xs leading-5 text-foreground/75">
            {log.length ? log.map((l, i) => <div key={i}>{l}</div>) : <div className="font-sans text-sm text-muted-foreground">시작하면 여기에 하나씩 기록돼요.</div>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
