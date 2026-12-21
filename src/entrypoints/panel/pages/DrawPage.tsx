import { useState } from 'react';
import { IS_IG, SITE, WORD, profileUrl } from '@/core/platform';
import { Download, Save, Shuffle } from 'lucide-react';
import { draw } from '@/core/analysis';
import { KIND_META, type Row } from '@/core/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { exportCsv, fmt, JobPicker, saveAsJob, useJobsOf, useRows } from './shared';

const COLUMNS = [
  { key: 'rank', label: '순번' },
  { key: 'username', label: '사용자명' },
  { key: 'full_name', label: '이름' },
  { key: 'text', label: '답글 내용' },
  { key: 'url', label: '링크' },
];

export function DrawPage() {
  const jobs = useJobsOf('any', ['replies', 'likers', 'reposters', 'quotes', 'followers', 'search_users', 'following']);
  const [jobId, setJobId] = useState<number | null>(null);
  const rows = useRows(jobId);
  const [count, setCount] = useState(3);
  const [keyword, setKeyword] = useState('');
  const [exclude, setExclude] = useState('');
  const [unique, setUnique] = useState(true);
  const [result, setResult] = useState<{ winners: Row[]; pool: number; at: Date } | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const job = jobs.find((j) => j.id === jobId);
  const isPostList = job ? KIND_META[job.kind].rowType === 'post' : false;

  const run = () => {
    if (!rows) return;
    const r = draw(rows, { count, keyword, excludeUsernames: exclude.split(/[\s,]+/).filter(Boolean), uniqueByUser: unique });
    setResult({ ...r, at: new Date() });
    setSaved(null);
  };

  const withRank = (w: Row[]) => w.map((r, i) => ({ ...r, data: { ...r.data, rank: i + 1, url: r.data.url ?? profileUrl(String(r.data.username)) } }));

  return (
    <div className="space-y-5">
      <section className="space-y-3 border-b pb-6">
        <div>
          <h2 className="text-base font-bold">누구 중에서 뽑을까요?</h2>
          <p className="text-sm text-muted-foreground">
            {IS_IG ? '게시물 댓글, 좋아요한 사람, 팔로워 목록에서 뽑아요.' : '게시물 답글, 좋아요·리포스트한 사람, 인용한 글, 팔로워 목록에서 뽑아요.'} 공구·이벤트 참여자 추첨에 쓰면 돼요.
          </p>
          <p className="mt-1.5 text-sm">
            <span className="mark font-semibold">이벤트는 "{WORD.reply}로 참여"가 가장 확실해요.</span>{' '}
            <span className="text-muted-foreground">
              {WORD.reply}은 끝까지 다 모이지만, {IS_IG ? '좋아요는' : '좋아요·리포스트는'} {SITE}가 최근 약 100명까지만 보여 줘요.
            </span>
          </p>
        </div>
        <div className="space-y-4">
          {jobs.length ? (
            <JobPicker jobs={jobs} value={jobId} onChange={setJobId} className="max-w-xl" />
          ) : (
            <p className="text-sm text-muted-foreground">
              아직 목록이 없어요.{' '}
              <a href="#/collectors" className="underline underline-offset-4">
                이벤트 글의 {WORD.reply}부터 모아 볼까요?
              </a>
            </p>
          )}
          {(job?.kind === 'likers' || job?.kind === 'reposters') && (
            <p className="rounded-md border border-warning-border bg-warning-muted px-3 py-2 text-sm text-warning">
              이 목록은 {SITE}가 보여 준 최근 약 100명이라 참여자 전체가 아닐 수 있어요. 참여자가 많으면 {WORD.reply} 목록으로 뽑아 주세요.
            </p>
          )}
          {jobId && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cnt">몇 명 뽑을까요?</Label>
                <Input id="cnt" type="number" min={1} value={count} onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="kw">{isPostList ? '답글에 이 말이 들어간 사람만' : '소개글에 이 말이 들어간 사람만'} (선택)</Label>
                <Input id="kw" placeholder={isPostList ? '예: 참여, 신청' : '예: 공구'} value={keyword} onChange={(e) => setKeyword(e.target.value)} />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="ex">빼고 뽑을 계정 (선택)</Label>
                <Textarea id="ex" className="h-16" placeholder="@내계정, @지난당첨자 처럼 쉼표나 줄바꿈으로" value={exclude} onChange={(e) => setExclude(e.target.value)} />
              </div>
              <div className="flex items-center gap-2 md:col-span-2">
                <Switch id="uniq" checked={unique} onCheckedChange={setUnique} />
                <Label htmlFor="uniq">같은 사람이 여러 번 답글 달았어도 한 번만 세기</Label>
              </div>
              <div className="md:col-span-2">
                <Button onClick={run} disabled={!rows?.length}>
                  <Shuffle /> {count}명 뽑기
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle>당첨자 {result.winners.length}명</CardTitle>
            <CardDescription>
              {fmt(result.pool)}명 중에서 {result.at.toLocaleString('ko-KR')}에 뽑았어요. 다시 뽑으면 결과가 바뀌니 캡처해 두세요.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ol className="space-y-2">
              {result.winners.map((r, i) => (
                <li key={r.id} className="flex items-center gap-3 rounded-md border p-3">
                  <span className="flex size-7 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background">{i + 1}</span>
                  <a href={String(r.data.url ?? profileUrl(String(r.data.username)))} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    @{String(r.data.username)}
                  </a>
                  {r.data.full_name ? <span className="text-sm text-muted-foreground">{String(r.data.full_name)}</span> : null}
                  {isPostList && <span className="ml-auto max-w-[50%] truncate text-xs text-muted-foreground">{String(r.data.text ?? '')}</span>}
                </li>
              ))}
            </ol>
            {!result.winners.length && <p className="text-sm text-muted-foreground">조건에 맞는 사람이 없어요. 조건을 풀어 볼까요?</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={run}>
                <Shuffle /> 다시 뽑기
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!result.winners.length}
                onClick={async () => setSaved(await saveAsJob(`${job?.label} 당첨자 ${result.winners.length}명`, job?.kind ?? 'replies', withRank(result.winners), `${fmt(result.pool)}명 중 추첨`))}
              >
                <Save /> 당첨자 저장
              </Button>
              <Button size="sm" disabled={!result.winners.length} onClick={() => exportCsv(`${job?.label}_당첨자`, withRank(result.winners), COLUMNS)}>
                <Download /> CSV
              </Button>
            </div>
            {saved && (
              <p className="text-sm text-success">
                저장했어요.{' '}
                <a href={`#/data/${saved}`} className="underline underline-offset-4">
                  저장된 데이터에서 열기
                </a>
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
