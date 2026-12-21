/**
 * 반응 리포트의 두 덩어리
 * - HookPatternsCard: 어떤 첫 줄이 몇 배 잘 터졌나 (규칙 기반, 비용 0)
 * - AiHandoffCard: 잘 터진 글 + 요청문을 복사해서 웹 AI 열기 / .md 저장
 */
import { SITE } from '@/core/platform';
import { useMemo, useState } from 'react';
import { Copy, Download, ExternalLink, FileText, Sparkles } from 'lucide-react';
import type { HookPattern } from '@/core/analysis';
import { AI_SITES, AI_TASKS, buildAiPack, type AiTask } from '@/core/ai-pack';
import { downloadBlob, safeFilename, stamp } from '@/core/export';
import { FREE_EXPORT_LIMIT, type Row } from '@/core/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/segmented';
import { cn } from '@/lib/utils';
import { fmt } from './shared';

export function HookPatternsCard({ patterns, total }: { patterns: HookPattern[]; total: number }) {
  const max = Math.max(1, ...patterns.map((p) => p.lift));
  return (
    <Card>
      <CardHeader>
        <CardTitle>어떤 첫 줄이 잘 터졌나</CardTitle>
        <CardDescription>
          첫 줄을 패턴으로 나눠, 그 패턴인 글이 나머지 글보다 반응이 몇 배였는지 셌어요. 패턴마다 글이 3개 이상 있어야 나와요.
          {total < 30 && ' 글이 30개 이상이면 더 믿을 만해요.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {patterns.length ? (
          <ul className="space-y-3">
            {patterns.map((p) => {
              const good = p.lift >= 1.5;
              return (
                <li key={p.id} className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,13rem)_1fr]">
                  <div className="text-sm" title={p.hint}>
                    <span className={cn('cursor-help font-semibold underline decoration-dotted decoration-foreground/25 underline-offset-4', !good && p.lift < 1 && 'text-muted-foreground')}>{p.label}</span>
                    <span className="ml-1.5 text-xs text-muted-foreground">{p.count}개</span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <div className={cn('h-full rounded-full', good ? 'bg-mark' : 'bg-foreground/25')} style={{ width: `${(p.lift / max) * 100}%` }} />
                      </div>
                      <span className={cn('w-14 text-right text-sm font-bold tabular-nums', !good && 'font-medium text-muted-foreground')}>
                        {good ? <span className="mark">{p.lift.toFixed(1)}배</span> : `${p.lift.toFixed(1)}배`}
                      </span>
                    </div>
                    {good && p.examples[0] && <div className="mt-1 truncate text-xs text-muted-foreground">예: {p.examples[0]}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">패턴을 비교하기엔 글이 적어요. 게시물을 더 모아 주세요.</p>
        )}
      </CardContent>
    </Card>
  );
}

export function AiHandoffCard({ rows, who, isPro, summary }: { rows: Row[]; who: string; isPro: boolean; /** 스레드 글·메모에 붙일 짧은 요약 */ summary: string }) {
  const [task, setTask] = useState<AiTask>('analyze');
  const [topic, setTopic] = useState('');
  const [size, setSize] = useState<'10' | '30' | '50'>('30');
  const [done, setDone] = useState<string | null>(null);

  // 무료는 내보내기와 같은 한도. AI에 넘기는 것도 사실상 내보내기라서
  const limit = isPro ? Number(size) : FREE_EXPORT_LIMIT;
  const pack = useMemo(() => buildAiPack(rows, { who, task, topic, limit }), [rows, who, task, topic, limit]);

  const flash = (msg: string) => {
    setDone(msg);
    setTimeout(() => setDone(null), 2200);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(pack);
  };
  const copyAndOpen = async (url: string, name: string) => {
    await copy();
    window.open(url, '_blank', 'noopener');
    flash(`복사했어요. ${name} 입력창에 붙여 넣기(Ctrl+V)만 하면 돼요.`);
  };
  const save = () => {
    downloadBlob(new Blob([pack], { type: 'text/markdown;charset=utf-8' }), `${safeFilename(who)}_AI자료_${stamp()}.md`);
    flash('저장했어요. AI 채팅에 파일로 첨부하면 돼요.');
  };

  return (
    <Card className="border-foreground/20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" /> AI한테 넘기기
        </CardTitle>
        <CardDescription>잘 터진 글과 통계, 요청문을 한 번에 묶어요. 붙여 넣기만 하면 AI가 바로 분석하거나 내 주제로 글을 써 줘요.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented options={AI_TASKS} value={task} onChange={setTask} />
          {isPro ? (
            <Segmented
              options={[
                { value: '10', label: '10개' },
                { value: '30', label: '30개' },
                { value: '50', label: '50개' },
              ]}
              value={size}
              onChange={setSize}
            />
          ) : (
            <span className="text-xs text-muted-foreground">무료는 상위 {FREE_EXPORT_LIMIT}개까지 · PRO는 50개까지</span>
          )}
        </div>
        {task === 'write' && <Input className="max-w-md" placeholder="내 주제 (예: 홈카페 원두 추천)" value={topic} onChange={(e) => setTopic(e.target.value)} />}

        <div className="flex flex-wrap gap-2">
          {AI_SITES.map((s) => (
            <Button key={s.id} className={cn('font-semibold', s.className)} onClick={() => copyAndOpen(s.url, s.label)}>
              <ExternalLink /> 복사하고 {s.label} 열기
            </Button>
          ))}
        </div>
        {/* 자동 붙여넣기는 안 한다(권한·고장 위험). 열린 AI 탭에서 할 일을 늘 보이게 */}
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-foreground/80">
          열리면 입력창에
          <kbd className="rounded border border-b-2 bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">Ctrl</kbd>+
          <kbd className="rounded border border-b-2 bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">V</kbd>
          하고
          <kbd className="rounded border border-b-2 bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">Enter</kbd>
          만 누르면 돼요.
        </p>
        {done && <p className="text-sm font-medium">{done}</p>}

        {/* 보조 동작은 버튼 대신 작은 글씨 링크로: 주 버튼 두 개만 눈에 띄게 */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <button type="button" className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline" onClick={async () => (await copy(), flash('복사했어요. 앱이나 다른 AI에 붙여 넣으면 돼요.'))}>
            <Copy className="size-3.5" /> 복사만
          </button>
          <button type="button" className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline" onClick={async () => (await navigator.clipboard.writeText(summary), flash('요약을 복사했어요. 스레드 글이나 메모에 붙여 넣으면 돼요.'))}>
            <FileText className="size-3.5" /> {SITE}용 요약
          </button>
          <button type="button" className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline" onClick={save}>
            <Download className="size-3.5" /> .md로 저장
          </button>
        </div>

        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">넘길 내용 미리 보기 ({fmt(pack.length)}자)</summary>
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 p-3 font-mono text-2xs leading-relaxed">{pack}</pre>
        </details>
      </CardContent>
    </Card>
  );
}
