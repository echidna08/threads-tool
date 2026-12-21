/**
 * 요금제. 템플릿 카드 세 장 대신 "무료 ↔ PRO" 비교 한 장 + 사는 방법 두 가지.
 * 월·평생은 기능이 같고 기간만 다르니, 기능은 한 번만 보여 주고 고르는 건 기간(30일 / 평생)만.
 */
import { SITE } from '@/core/platform';
import { Check, Minus } from 'lucide-react';
import { BUNDLE_URL, UPGRADE_URL_LIFETIME, UPGRADE_URL_MONTHLY, type LicenseState } from '@/core/license';
import { IS_IG } from '@/core/platform';
import { FREE_EXPORT_LIMIT, FREE_WATCH_LIMIT, VIEW_FILL_LIMIT } from '@/core/types';
import { Button } from '@/components/ui/button';
import { LoginCard } from '@/components/login-card';
import { cn } from '@/lib/utils';

const ROWS: [string, string, string][] = [
  ['모으기', '무제한', '무제한'],
  ['내보내기', `${FREE_EXPORT_LIMIT + 1}행부터 가림`, '전부 보임'],
  ['파일 형식', 'CSV', 'CSV · 엑셀 · JSON'],
  ['URL 묶음 수집', `${FREE_EXPORT_LIMIT}개까지`, '무제한'],
  ['페이지 감시', `${FREE_WATCH_LIMIT}개`, '무제한'],
  ...(IS_IG ? [] : ([['게시물 조회수 채우기', `한 번에 ${VIEW_FILL_LIMIT.free}개`, `한 번에 ${VIEW_FILL_LIMIT.pro}개`]] as [string, string, string][])),
  ['리드 찾기 · 비교 · 리포트 · 추첨', '전부', '전부'],
  ['앞으로 나올 업데이트', '—', '포함'],
];

const TRUST: [string, string][] = [
  ['서버 비용이 거의 없는 구조', '모으기·분석·내보내기가 전부 내 브라우저 안에서 돌아가요. 사용자가 늘어도 운영비가 거의 안 늘어서 평생 이용권이 가능해요.'],
  ['가격이 올라도 그대로', '나중에 가격을 올리거나 기능이 늘어도, 이미 산 평생 이용권은 추가 결제 없이 그대로 써요. 광고도 넣지 않아요.'],
  ['데이터는 내 손에', `모은 데이터는 운영자 서버가 아니라 내 브라우저에 남아요. 언제든 엑셀·CSV로 꺼내 둘 수 있어요. ${SITE} 화면이 바뀌어 수집이 막히면 고쳐서 업데이트해요.`],
];

export function Pricing({ license, onChange }: { license: LicenseState; onChange: () => void }) {
  const isPro = license.plan === 'pro';
  const scrollToLogin = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById('login')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="max-w-5xl space-y-6">
      {/* 이용권은 결제 이메일 = 확장 로그인 이메일로 찾는다. 다르면 결제해도 무료로 남으니 결제 전에 보여 준다 */}
      {isPro ? null : license.email ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-secondary px-4 py-3 text-sm">
          <span className="text-muted-foreground">지금 로그인한 이메일</span>
          <span className="font-bold">{license.email}</span>
          <span className="text-muted-foreground">
            · 그로블에서도 <b className="font-semibold text-foreground">이 이메일</b>로 결제해 주세요. 결제하면 바로 켜져요.
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            <b className="font-semibold text-foreground">결제 전에 먼저 로그인해 주세요.</b> 로그인한 구글 이메일과 그로블 결제 이메일이 같아야 이용권이 켜져요.
          </span>
          <a href="#login" onClick={scrollToLogin} className="font-semibold underline underline-offset-4">
            로그인하러 가기
          </a>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        {/* 무료 ↔ PRO 비교 */}
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="grid grid-cols-[1.3fr_1fr_1fr] border-b bg-secondary/60 px-5 py-3 text-sm font-semibold">
            <span className="text-muted-foreground">무엇이 열리나요</span>
            <span>무료</span>
            <span>
              <span className="mark">PRO</span>
            </span>
          </div>
          <ul className="divide-y text-sm">
            {ROWS.map(([k, free, pro]) => (
              <li key={k} className="grid grid-cols-[1.3fr_1fr_1fr] items-center px-5 py-3">
                <span className="text-foreground/80">{k}</span>
                <span className={cn('flex items-center gap-1.5', free === '—' ? 'text-muted-foreground/50' : 'text-muted-foreground')}>
                  {free === '—' ? <Minus className="size-3.5" /> : free}
                </span>
                <span className="flex items-center gap-1.5 font-semibold">
                  <Check className="size-3.5 shrink-0" strokeWidth={3} /> {pro}
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t px-5 py-3 text-xs text-muted-foreground">무료로 먼저 써 보고 결정해도 늦지 않아요. 모은 데이터는 무료로 돌아가도 그대로 남아요.</p>
        </section>

        {/* 사는 방법: 기능은 같고 기간만 다르다 */}
        <section className="flex flex-col gap-4">
          <div className="relative rounded-xl border-2 border-foreground bg-card p-5">
            <span className="absolute -top-3 left-5 rounded-md bg-mark px-2 py-0.5 text-xs font-bold text-black">추천 · 출시 기념</span>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-extrabold">평생 이용권</h2>
              <span className="text-xs text-muted-foreground">한 번 결제 · 계속 사용</span>
            </div>
            <div className="mt-2 text-4xl font-extrabold tracking-tight tabular-nums">20,000원</div>
            <p className="mt-1 text-sm text-foreground/80">
              <span className="mark font-semibold">월 이용권 두 달 값</span>으로 계속 써요. 업데이트도 전부 포함이에요.
            </p>
            {UPGRADE_URL_LIFETIME ? (
              <Button asChild size="lg" className="mt-4 w-full font-bold">
                <a href={UPGRADE_URL_LIFETIME} target="_blank" rel="noreferrer">
                  평생 이용권 사기
                </a>
              </Button>
            ) : (
              <Button size="lg" className="mt-4 w-full font-bold" disabled>
                결제 준비 중
              </Button>
            )}
          </div>

          <div className="rounded-xl border bg-card p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-extrabold">월 이용권</h2>
              <span className="text-xs text-muted-foreground">한 번 결제 · 30일 · 자동 결제 없음</span>
            </div>
            <div className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums">9,900원</div>
            <p className="mt-1 text-sm text-foreground/80">한 달만 필요할 때. 30일이 지나면 무료로 돌아가요.</p>
            {UPGRADE_URL_MONTHLY ? (
              <Button asChild variant="outline" className="mt-4 w-full">
                <a href={UPGRADE_URL_MONTHLY} target="_blank" rel="noreferrer">
                  30일 이용권 사기
                </a>
              </Button>
            ) : (
              <Button variant="outline" className="mt-4 w-full" disabled>
                결제 준비 중
              </Button>
            )}
          </div>

          {/* 묶음은 두 확장이 다 스토어에 있을 때만 (스레드 쪽은 인스타 스토어 주소가 생기면 보인다) */}
          {BUNDLE_URL && (IS_IG || !!import.meta.env.WXT_IG_STORE_URL) && (
            <a href={BUNDLE_URL} target="_blank" rel="noreferrer" className="block rounded-xl border border-dashed bg-card px-5 py-3 text-sm transition-colors hover:bg-muted/50">
              <span className="font-semibold">{IS_IG ? '스레드도 쓴다면' : '인스타도 쓴다면'}</span>{' '}
              <span className="text-muted-foreground">스레드 + 인스타 추출기 묶음 평생 30,000원 (따로 사면 40,000원) →</span>
            </a>
          )}
          <p className="text-xs text-muted-foreground">결제는 그로블에서 해요. 결제한 이메일로 확장에 로그인하면 바로 켜지고, 확장을 다시 깔아도 그대로예요.</p>
        </section>
      </div>

      {/* "평생이란 말은 큰 회사나 쓰는 것", "업데이트 멈추면 끝" 같은 의심에 먼저 답한다 */}
      <section className="rounded-xl border bg-card p-5">
        <h2 className="text-base font-bold">평생 이용권, 믿어도 될까요?</h2>
        <ul className="mt-3 grid gap-4 text-sm md:grid-cols-3">
          {TRUST.map(([title, body]) => (
            <li key={title}>
              <div className="font-semibold">{title}</div>
              <p className="mt-1 text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <div id="login">
        <LoginCard license={license} onChange={onChange} />
      </div>
    </div>
  );
}
