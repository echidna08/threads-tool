import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { IS_IG, SITE, WORD } from '@/core/platform';
import { Eye, Heart, MessageCircle, Repeat2 } from 'lucide-react';
import { DAY_LABEL, engagement, hookPatterns, postStats, viewStats } from '@/core/analysis';
import { db } from '@/core/db';
import { mediaThumbKey } from '@/core/thumbs';
import type { LicenseState } from '@/core/license';
import { utcToLocal } from '@/core/time';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopiedIcon } from '@/components/ui/animated-state-icons';
import { cn } from '@/lib/utils';
import { fmt, JobPicker, useJobsOf, useRows } from './shared';
import { AiHandoffCard, HookPatternsCard } from './report-extras';

export function ReportPage({ license }: { license: LicenseState }) {
  const jobs = useJobsOf('post');
  const [jobId, setJobId] = useState<number | null>(null);
  const rows = useRows(jobId);
  const stats = useMemo(() => (rows?.length ? postStats(rows) : null), [rows]);
  const job = jobs.find((j) => j.id === jobId);
  const patterns = useMemo(() => (rows?.length ? hookPatterns(rows) : []), [rows]);
  // 조회수·영상 길이 (인스타 릴스, 조회수를 채운 스레드 글). 조회수가 절반 넘게 있으면 조회수 기준으로 본다
  const views = useMemo(() => (rows?.length ? viewStats(rows) : null), [rows]);
  const byViews = !!views?.byViews;
  const top = byViews ? views!.topByViews : (stats?.top ?? []);
  // TOP 10 썸네일 (수집 중에 만든 사본)
  const thumbs = useLiveQuery(async () => {
    if (!IS_IG || !top.length) return new Map<string, string | undefined>();
    const pks = top.map((r) => String(r.data.pk ?? ''));
    const th = await db.thumbs.bulkGet(pks.map(mediaThumbKey));
    return new Map(pks.map((pk, i) => [pk, th[i]?.d] as const));
  }, [top]);

  // 같은 시간대에 2개 이상 있는 칸 중 반응 1~3위: 히트맵에 형광펜
  const top3 = stats?.bestSlots.slice(0, 3) ?? [];
  const maxAvg = stats ? Math.max(1, ...stats.heat.flat().map((c) => (c.count ? c.sum / c.count : 0))) : 1;

  // 스레드 글·메모에 붙일 짧은 요약 (AI 카드의 "스레드용 요약" 버튼)
  const summary = useMemo(() => {
    if (!stats) return '';
    const best = stats.bestSlots[0];
    const good = patterns.filter((p) => p.lift >= 1.5).slice(0, 2);
    return [
      `${job?.label} 반응 리포트 (${stats.total}개 글)`,
      byViews
        ? `평균 조회수 ${fmt(views!.avgViews)} · 평균 좋아요 ${fmt(stats.avgLike, 1)} · 좋아요÷조회수 ${(views!.likeRate * 100).toFixed(1)}%`
        : `평균 좋아요 ${fmt(stats.avgLike, 1)} · 평균 ${WORD.reply} ${fmt(stats.avgReply, 1)} · 반응 중앙값 ${fmt(stats.medianEngagement)}`,
      best ? `가장 잘 먹힌 시간: ${DAY_LABEL[best.day]}요일 ${best.hour}시 (평균 반응 ${fmt(best.avg)})` : '',
      ...good.map((p) => `잘 터진 첫 줄: ${p.label} (나머지보다 ${p.lift.toFixed(1)}배)`),
      '',
      '반응 TOP 5 첫 줄:',
      ...stats.hooks.slice(0, 5).map((h, i) => `${i + 1}. ${h.text} (${fmt(h.engagement)})`),
    ]
      .filter((l, i, a) => l !== '' || a[i - 1] !== '')
      .join('\n');
  }, [stats, patterns, job?.label, byViews, views]);
  const bestLen = views?.lengths.length ? Math.max(...views.lengths.map((b) => (b.count >= 2 ? b.avg : 0))) : 0;

  return (
    <div className="space-y-5">
      <section className="space-y-3 border-b pb-6">
        <div>
          <h2 className="text-base font-bold">어느 계정의 글을 볼까요?</h2>
          <p className="text-sm text-muted-foreground">
            {IS_IG ? '게시물, 릴스, 해시태그 게시물' : '게시물, 답글, 검색 게시물'} 목록으로 요일·시간대 반응, 잘 먹힌 글, 첫 줄 패턴을 뽑아요.
            {IS_IG && ' 릴스는 조회수와 영상 길이별 성적도 봐요.'} 잘되는 계정을 모아 넣으면 그대로 벤치마킹 자료예요.
          </p>
        </div>
        {jobs.length ? (
          <JobPicker jobs={jobs} value={jobId} onChange={setJobId} className="max-w-xl" />
        ) : (
          <p className="text-sm text-muted-foreground">
            아직 게시물 목록이 없어요.{' '}
            <a href="#/collectors" className="underline underline-offset-4">
              잘되는 계정 프로필에서 게시물을 모아 볼까요?
            </a>
          </p>
        )}
      </section>

      {stats && (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-5">
            <Stat label="글 수" value={fmt(stats.total)} sub={IS_IG ? undefined : `답글 ${fmt(stats.replies)}개 포함`} />
            {byViews ? (
              <>
                <Stat label="평균 조회수" value={fmt(views!.avgViews)} sub={`조회수 있는 글 ${fmt(views!.withViews)}개`} />
                <Stat label="평균 좋아요" value={fmt(stats.avgLike, 1)} sub={`평균 ${WORD.reply} ${fmt(stats.avgReply, 1)}`} />
                <Stat label="좋아요 ÷ 조회수" value={`${(views!.likeRate * 100).toFixed(1)}%`} sub="본 사람 중 좋아요 누른 비율" />
              </>
            ) : (
              <>
                <Stat label="평균 좋아요" value={fmt(stats.avgLike, 1)} />
                <Stat label={`평균 ${WORD.reply}`} value={fmt(stats.avgReply, 1)} />
                <Stat label="반응 중앙값" value={fmt(stats.medianEngagement)} sub={IS_IG ? '좋아요 + 댓글·리포스트 ×2' : '좋아요 + 답글·리포스트·인용 ×2'} />
              </>
            )}
            <Stat
              className="col-span-2 lg:col-span-1"
              mark={!!stats.bestSlots[0]}
              label="가장 잘 먹힌 시간"
              value={stats.bestSlots[0] ? `${DAY_LABEL[stats.bestSlots[0].day]} ${stats.bestSlots[0].hour}시` : '—'}
              sub={stats.bestSlots[0] ? `평균 반응 ${fmt(stats.bestSlots[0].avg)} · ${stats.bestSlots[0].count}개` : '같은 시간대에 2개 이상 있어야 계산돼요'}
            />
          </div>

          <AiHandoffCard rows={rows!} who={job?.label ?? '이 계정'} isPro={license.plan === 'pro'} summary={summary} />
          <HookPatternsCard patterns={patterns} total={stats.total} />

          {!!views?.lengths.length && (
            <Card>
              <CardHeader>
                <CardTitle>영상 길이별 {byViews ? '평균 조회수' : '평균 반응'}</CardTitle>
                <CardDescription>몇 초짜리가 잘 됐는지예요. 형광펜은 2개 이상 있는 길이 중 1위예요.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {views.lengths.map((b) => {
                  const max = Math.max(1, ...views.lengths.map((x) => x.avg));
                  const best = b.count >= 2 && b.avg === bestLen && bestLen > 0;
                  return (
                    <div key={b.label} className="grid grid-cols-[96px_1fr_120px] items-center gap-3 text-sm">
                      <span className="font-medium">
                        {b.label} <span className="text-xs font-normal text-muted-foreground">{b.count}개</span>
                      </span>
                      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                        <div className={cn('h-full rounded-full', best ? 'bg-mark' : 'bg-foreground/70')} style={{ width: `${b.count ? Math.max(3, (b.avg / max) * 100) : 0}%` }} />
                      </div>
                      <span className="text-right tabular-nums">
                        {b.count ? <span className={cn(best && 'mark font-semibold')}>{fmt(b.avg)}</span> : <span className="text-muted-foreground">—</span>}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>요일 × 시간대 평균 반응</CardTitle>
              <CardDescription>진할수록 반응이 좋았던 시간이에요. 형광펜 칸은 1~3위(글 2개 이상인 시간만). 내 시간대 기준이에요.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <div className="grid min-w-[560px] grid-cols-[24px_repeat(24,1fr)] gap-0.5 text-xs">
                <div />
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="text-center tabular-nums text-foreground/60">
                    {h}
                  </div>
                ))}
                {stats.heat.map((row, d) => (
                  <div key={d} className="contents">
                    <div className="flex items-center font-medium text-foreground/70">{DAY_LABEL[d]}</div>
                    {row.map((c, h) => {
                      const avg = c.count ? c.sum / c.count : 0;
                      const t = c.count ? 0.15 + 0.85 * (avg / maxAvg) : 0;
                      const rank = top3.findIndex((s) => s.day === d && s.hour === h);
                      return (
                        <div
                          key={h}
                          title={c.count ? `${DAY_LABEL[d]} ${h}시 · ${c.count}개 · 평균 ${fmt(avg)}${rank >= 0 ? ` · ${rank + 1}위` : ''}` : `${DAY_LABEL[d]} ${h}시 · 없음`}
                          className={cn('flex aspect-square items-center justify-center rounded-sm text-[9px] font-bold text-black', rank >= 0 ? 'bg-mark ring-1 ring-foreground/40' : 'bg-foreground')}
                          style={{ opacity: rank >= 0 ? 1 : c.count ? t : 0.06 }}
                        >
                          {rank >= 0 ? rank + 1 : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-7 gap-2">
                {stats.byDay.map((d) => (
                  <div key={d.day} className="rounded-md bg-muted/50 p-2 text-center">
                    <div className="text-xs text-muted-foreground">{DAY_LABEL[d.day]}</div>
                    <div className="text-sm font-semibold tabular-nums">{d.count ? fmt(d.avg) : '—'}</div>
                    <div className="text-2xs text-muted-foreground">{d.count}개</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{byViews ? '조회수' : '반응'} TOP 10</CardTitle>
              <CardDescription>
                {IS_IG ? '이 게시물들의 공통점이 위 패턴이에요. 커버와 첫 줄 형식을 빌려 내 주제로 다시 만들면 돼요.' : '이 글들의 공통점이 위 패턴이에요. 형식을 빌려 내 주제로 다시 쓰면 돼요.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 lg:grid-cols-2">
              {top.map((r, i) => {
                const thumb = thumbs?.get(String(r.data.pk ?? ''));
                const text = String(r.data.text ?? '');
                return (
                  <a key={r.id} href={String(r.data.url)} target="_blank" rel="noreferrer" className="flex gap-3 rounded-md border p-3 text-sm transition-colors hover:bg-muted/50">
                    {IS_IG && (thumb ? <img src={thumb} alt="" className="h-20 w-[46px] shrink-0 rounded-sm object-cover" /> : <span className="h-20 w-[46px] shrink-0 rounded-sm bg-muted" />)}
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center gap-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        <span className="font-semibold text-foreground">#{i + 1}</span>
                        {r.data.play_count != null && (
                          <span className={cn('inline-flex items-center gap-1', byViews && 'font-semibold text-foreground')} title="조회수">
                            <Eye className="size-3" /> {fmt(Number(r.data.play_count))}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1" title="좋아요">
                          <Heart className="size-3" /> {fmt(Number(r.data.like_count ?? 0))}
                        </span>
                        <span className="inline-flex items-center gap-1" title={WORD.reply}>
                          <MessageCircle className="size-3" /> {fmt(Number(r.data.reply_count ?? 0))}
                        </span>
                        {/* 인스타는 리포스트 수가 대부분 비어 있어 빼고, 대신 영상 길이 */}
                        {IS_IG ? (
                          r.data.duration != null && <span title="영상 길이">{Number(r.data.duration).toFixed(0)}초</span>
                        ) : (
                          <span className="inline-flex items-center gap-1" title="리포스트">
                            <Repeat2 className="size-3" /> {fmt(Number(r.data.repost_count ?? 0))}
                          </span>
                        )}
                        <span className="ml-auto">{utcToLocal(String(r.data.taken_at ?? '')).slice(5, 16).replace('-', '.')}</span>
                      </div>
                      {text ? (
                        <div className="line-clamp-3 whitespace-pre-line">{text}</div>
                      ) : (
                        <div className="text-muted-foreground">캡션 없음 · {SITE}에서 게시물 탭을 먼저 내려 보면 채워져요</div>
                      )}
                    </div>
                  </a>
                );
              })}
            </CardContent>
          </Card>
          {stats.bestSlots.length > 1 && (
            <Card>
              <CardHeader>
                <CardTitle>올리기 좋은 시간 TOP 5</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {stats.bestSlots.map((s, i) => (
                  <div key={i} className="rounded-md border px-3 py-2 text-sm">
                    <span className="font-medium">
                      {DAY_LABEL[s.day]}요일 {s.hour}시
                    </span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      평균 {fmt(s.avg)} · {s.count}개
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, mark, className }: { label: string; value: string; sub?: string; mark?: boolean; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-1 bg-card p-4', className)}>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="text-xl font-bold tabular-nums tracking-tight">
        <span className={cn(mark && 'mark')}>{value}</span>
      </div>
      {sub && <div className="text-2xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export { engagement };
