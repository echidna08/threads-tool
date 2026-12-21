import { useState } from 'react';
import { HOME_URL, SITE } from '@/core/platform';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Database, ExternalLink, Play, Target } from 'lucide-react';
import { browser } from 'wxt/browser';
import { Button } from '@/components/ui/button';
import { SendIcon, SuccessIcon } from '@/components/ui/animated-state-icons';
import { db } from '@/core/db';
import { FREE_EXPORT_LIMIT, KIND_META, type Watch } from '@/core/types';
import { leadScore } from '@/core/analysis';
import { EmptyWall, FaceWall, sortFaces, type Face } from '@/components/face-wall';
import type { LicenseState } from '@/core/license';
import { cn } from '@/lib/utils';
import { JobAvatar, jobTitle, shortDate } from './shared';

/** 자주 쓰는 세 가지만. 나머지 기능은 왼쪽 메뉴에 있다 */
const ACTIONS = [
  { to: '#/collectors', icon: Play, title: '수집 시작', desc: '열어 둔 화면에서 바로 모으기' },
  { to: '#/data', icon: Database, title: '저장된 데이터', desc: '모은 결과 보고 엑셀로 내보내기' },
  { to: '#/leads', icon: Target, title: '리드 찾기', desc: '팔로워 중 돈 될 계정만 추리기' },
];

/** 계정 목록에서 모은 사람 전체(아이디 기준 중복 제거)와 그중 셀러·브랜드 수, 벽에 쓸 최근 얼굴 */
function usePeople(wallLimit = 180) {
  return useLiveQuery(async () => {
    const userJobs = (await db.jobs.toArray()).filter((j) => KIND_META[j.kind].rowType === 'user').map((j) => j.id!);
    const seen = new Set<string>();
    const faces: Face[] = [];
    let leads = 0;
    if (userJobs.length) {
      await db.rows
        .where('jobId')
        .anyOf(userJobs)
        .reverse()
        .each((r) => {
          const u = String(r.data.username ?? '');
          if (!u || seen.has(u)) return;
          seen.add(u);
          const lead = leadScore(r.data).tags.includes('셀러');
          if (lead) leads++;
          if (faces.length < wallLimit) faces.push({ id: u, image: String(r.data.profile_pic_url ?? '') || undefined, lead });
        });
    }
    // 저장해 둔 작은 사진이 있으면 그걸로 (원래 주소는 며칠 뒤 만료)
    const thumbs = await db.thumbs.bulkGet(faces.map((f) => f.id));
    faces.forEach((f, i) => {
      if (thumbs[i]) f.image = thumbs[i]!.d;
    });
    return { total: seen.size, leads, faces: sortFaces(faces) };
  }, [wallLimit]);
}

const hasChange = (w: Watch) => {
  const d = w.lastDiff;
  if (!d || w.prevCount == null) return false;
  return w.kind === 'profile' ? !!d.followerDelta : !!(d.added || d.removed);
};

export function Dashboard({ license }: { license: LicenseState }) {
  const jobs = useLiveQuery(() => db.jobs.orderBy('createdAt').reverse().limit(6).toArray(), []);
  const running = useLiveQuery(() => db.jobs.where('status').equals('running').count(), []) ?? 0;
  const watches = useLiveQuery(() => db.watches.toArray(), []) ?? [];
  const people = usePeople();
  const [sendHover, setSendHover] = useState(false);
  const isPro = license.plan === 'pro';
  const changed = watches.filter(hasChange).length;

  const stats: { label: string; value: string; sub: string; href?: string; tone?: 'success' | 'warning' }[] = [
    {
      label: '수집',
      value: running ? `${running}개 진행 중` : '쉬는 중',
      sub: running ? '탭을 그대로 두세요' : '시작하면 여기 표시돼요',
      href: '#/data',
      tone: running ? 'warning' : undefined,
    },
    {
      label: '페이지 감시',
      value: watches.length ? (changed ? `${changed}곳 변화` : '변화 없음') : '없음',
      sub: watches.length ? `감시 ${watches.length}개` : '계정을 등록해 보세요',
      href: '#/watch',
      tone: changed ? 'success' : undefined,
    },
    {
      label: '플랜',
      value: isPro ? 'PRO' : '무료',
      sub: isPro ? '내보내기 무제한' : `내보내기 ${FREE_EXPORT_LIMIT + 1}행부터 가림`,
      href: isPro ? '#/settings' : '#/pricing',
      tone: isPro ? 'success' : undefined,
    },
  ];

  return (
    <div className="space-y-6">
      <h1 className="sr-only">대시보드</h1>
      {/* 얼굴 벽: 이 제품의 첫 장면. 모은 사람이 눈에 보이고, 추려낸 셀러만 형광펜 */}
      <section className="relative flex flex-col overflow-hidden rounded-xl border bg-card lg:block">
        <div className="order-2 h-[136px] px-4 pb-4 lg:absolute lg:inset-y-0 lg:right-0 lg:order-none lg:h-auto lg:w-3/4 lg:p-4 lg:[mask-image:linear-gradient(to_right,transparent,black_55%)]">
          {people?.faces.length ? <FaceWall faces={people.faces} className="h-full" /> : <EmptyWall className="h-full" />}
        </div>
        <div className="relative order-1 flex max-w-md flex-col justify-center gap-2 p-6 lg:min-h-48">
          <span className="text-sm font-medium text-muted-foreground">지금까지 모은 사람</span>
          <span className="text-[3.25rem] leading-none font-extrabold tracking-tight tabular-nums">
            <span className="mark">{(people?.total ?? 0).toLocaleString()}</span>
            <span className="ml-1 text-2xl font-bold">명</span>
          </span>
          {people?.total ? (
            <a href="#/leads" className="group mt-1 inline-flex items-center gap-1.5 text-sm text-foreground/80 hover:text-foreground">
              {/* 벽에서 컬러 + 형광 테두리 = 이 사람들 (범례) */}
              <span className="size-3.5 shrink-0 rounded-[4px] bg-muted ring-2 ring-mark" aria-hidden="true" />
              그중 셀러·브랜드 <b className="font-bold text-foreground">{people.leads.toLocaleString()}명</b>
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </a>
          ) : (
            <a href="#/collectors" className="mt-1 text-sm font-medium underline underline-offset-4">
              첫 명단을 모아 볼까요?
            </a>
          )}
        </div>
      </section>

      {/* 처음 쓰는 사람: 첫 수집까지 세 단계 */}
      {jobs && !jobs.length && <FirstRun />}

      {/* 바로가기: 자주 쓰는 세 가지. 첫 번째(수집 시작)만 먹색으로 */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-3" aria-label="바로가기">
        {ACTIONS.map((a, i) => (
          <a
            key={a.to}
            href={a.to}
            className={cn(
              'group flex items-center gap-3 rounded-xl border p-4 transition-colors',
              i === 0 ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-card hover:border-foreground/25',
            )}
          >
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', i === 0 ? 'bg-mark text-black' : 'bg-muted text-foreground')}>
              <a.icon className="size-5" strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{a.title}</span>
              <span className={cn('block truncate text-xs', i === 0 ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{a.desc}</span>
            </span>
            <ArrowRight className={cn('size-4 shrink-0 transition-transform group-hover:translate-x-0.5', i === 0 ? 'text-primary-foreground/70' : 'text-muted-foreground')} />
          </a>
        ))}
      </section>

      {/* 지금 상태: 한 면에 세 칸 */}
      {/* 1px 간격 + 테두리 색 바탕 = 칸 사이 가는 구분선 */}
      <section className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-3">
        {stats.map((s) => (
          <a key={s.label} href={s.href} className="flex flex-col gap-1 bg-card p-4 transition-colors hover:bg-muted/50">
            <span className="text-xs font-medium text-muted-foreground">{s.label}</span>
            <span
              className={cn(
                'flex items-center gap-1.5 text-xl font-bold tabular-nums tracking-tight',
                s.tone === 'success' && 'text-success',
                s.tone === 'warning' && 'text-warning',
              )}
            >
              {s.label === '수집' && running > 0 && <SuccessIcon size={18} active={false} />}
              {s.value}
            </span>
            <span className="text-xs text-muted-foreground">{s.sub}</span>
          </a>
        ))}
      </section>

      {/* 최근 수집: 카드 없이 한 면 + 구분선 */}
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-base font-bold">최근 수집</h2>
          {!!jobs?.length && (
            <a href="#/data" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
              전부 보기 <ArrowRight className="size-3.5" />
            </a>
          )}
        </div>
        {!jobs?.length ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-foreground/80">
            아직 모은 데이터가 없어요.{' '}
            <a href="#/collectors" className="font-medium underline underline-offset-4">
              첫 수집을 시작해 볼까요?
            </a>
          </p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {jobs.map((j) => (
              <li key={j.id}>
                <a href={`#/data/${j.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/50">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <JobAvatar job={j} size={24} />
                    <span className="truncate">{jobTitle(j)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3 tabular-nums text-muted-foreground">
                    {j.status === 'running' && <span className="text-warning">모으는 중</span>}
                    <span className="hidden sm:inline">{shortDate(j.createdAt)}</span>
                    <span className="w-16 text-right text-foreground">{j.count.toLocaleString()}행</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 의견: 조용한 한 줄 */}
      <p className="text-sm text-muted-foreground">
        안 되는 게 있거나 더 뽑고 싶은 데이터가 있으면{' '}
        <a
          href="#/feedback"
          className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
          onMouseEnter={() => setSendHover(true)}
          onMouseLeave={() => setSendHover(false)}
        >
          의견 보내기 <SendIcon size={14} active={sendHover} />
        </a>
      </p>
    </div>
  );
}

/** 데이터가 하나도 없을 때: 첫 명단까지 따라 하는 세 단계 */
function FirstRun() {
  const steps = [
    ['계정 프로필 열기', `${SITE}에서 명단을 뽑고 싶은 계정(경쟁 계정, 내 계정)의 프로필로 가요.`],
    ['팔로워 수 누르기', '팔로워 목록 창이 열려 있어야 팔로워를 모을 수 있어요.'],
    ['툴바 아이콘 → 수집 시작', '알아서 스크롤하며 모아요. 끝나면 위 벽이 얼굴로 채워져요.'],
  ];
  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">첫 명단, 1분이면 돼요</h2>
          <p className="text-sm text-muted-foreground">{SITE}에 로그인한 채로 따라 해 보세요.</p>
        </div>
        <Button onClick={() => browser.tabs.create({ url: HOME_URL })}>
          <ExternalLink /> {SITE} 열기
        </Button>
      </div>
      <ol className="grid gap-3 md:grid-cols-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-3 rounded-lg bg-secondary p-4">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-mark text-sm font-black text-black">{i + 1}</span>
            <div>
              <div className="font-bold">{t}</div>
              <div className="mt-0.5 text-sm text-foreground/70">{d}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
