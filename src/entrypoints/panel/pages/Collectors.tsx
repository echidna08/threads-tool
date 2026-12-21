import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { ExternalLink, Play } from 'lucide-react';
import { KIND_ICON } from '@/components/kind-icon';
import { KIND_META, KINDS, type JobKind } from '@/core/types';
import { findSiteTab, startJob, tabStatus, type Tab } from '@/core/control';
import type { ContentStatus } from '@/core/messages';
import { availability } from '@/platforms/current';
import { HOME_URL, SITE } from '@/core/platform';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { HeartIcon, SuccessIcon } from '@/components/ui/animated-state-icons';
import { cn } from '@/lib/utils';

export function Collectors() {
  const [tab, setTab] = useState<Tab | null>(null);
  const [status, setStatus] = useState<ContentStatus | null>(null);
  const [err, setErr] = useState('');

  const refresh = async () => {
    const t = await findSiteTab(false);
    setTab(t);
    setStatus(t?.id ? await tabStatus(t.id) : null);
  };
  useEffect(() => {
    void refresh();
    const id = setInterval(refresh, 1500);
    return () => clearInterval(id);
  }, []);

  const start = async (kind: JobKind) => {
    if (!tab?.id) return;
    setErr('');
    const r = await startJob(tab.id, kind);
    if (!r.ok) setErr(r.error);
    else {
      await browser.tabs.update(tab.id, { active: true });
      location.hash = `#/data/${r.jobId}`;
    }
  };

  const av = status ? availability(status.page) : null;

  return (
    <div className="space-y-5">
      {/* 연결 상태는 카드 없이 한 줄로 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">지금 보는 화면</span>
          {!tab && <span>열린 {SITE} 탭이 없어요. 먼저 열어 볼까요?</span>}
          {tab && !status && <span>한 번 새로고침하면 연결돼요.</span>}
          {tab && status && <span className="font-medium">{status.page.label}</span>}
          {tab && status?.running && (
            <Badge className="gap-1.5 border-transparent bg-warning-muted text-warning">
              <SuccessIcon size={12} active={false} /> 모으는 중 {status.count.toLocaleString()}
            </Badge>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={() => browser.tabs.create({ url: HOME_URL })}>
          <ExternalLink /> {SITE} 열기
        </Button>
      </div>

      <Card className="gap-0 divide-y py-0">
        {/* 지금 화면에서 되는 종류를 위로 */}
        {[...KINDS]
          .sort((x, y) => Number(!!av?.[y]?.ok) - Number(!!av?.[x]?.ok))
          .map((k) => {
          const m = KIND_META[k];
          const a = av?.[k];
          const ok = !!a?.ok;
          const Icon = KIND_ICON[k];
          return (
            <div key={k} className={cn('flex items-center gap-4 px-4 py-3', status && !ok && 'opacity-70')}>
              <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-md', status && ok ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                {k === 'likers' && status && ok ? <HeartIcon size={22} active color="#fff" /> : <Icon className="size-[18px]" strokeWidth={1.75} />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {m.label}
                  {status && ok && <Badge className="border-transparent bg-mark font-semibold text-black">지금 바로 가능</Badge>}
                </div>
                <div className="text-xs text-muted-foreground">{m.hint}</div>
                {/* 안 되는 이유는 오류가 아니라 안내라서 회색. 지금 되는 줄만 눈에 띄게 */}
                <div className="text-xs text-muted-foreground/70">{status && !ok && a ? `→ ${a.reason}` : `어디서: ${m.where}`}</div>
              </div>
              <Button size="sm" disabled={!status || status.running || !ok} onClick={() => start(k)}>
                <Play /> 시작
              </Button>
            </div>
          );
        })}
      </Card>
      {err && <p className="text-sm text-destructive">{err}</p>}

      <Card className="border-foreground/15 bg-muted/30">
        <CardHeader>
          <CardTitle className="text-lg">이렇게 써요</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="grid gap-3 md:grid-cols-3">
            {[
              ['모을 화면을 열어요', `${SITE}에 로그인한 채로 프로필, 팔로워 목록 창, ${SITE === '스레드' ? '검색 결과' : '게시물'} 같은 화면을 열어요.`],
              ['시작을 눌러요', '툴바 아이콘이나 위 목록의 시작을 누르면 그 탭에서 자동으로 스크롤하며 모아요.'],
              ['끝나면 내보내요', '새 항목이 더 안 나오면 알아서 멈춰요. 저장된 데이터에서 보고 엑셀로 내보내요.'],
            ].map(([title, desc], i) => (
              <li key={i} className="flex gap-3 rounded-xl border bg-card p-4">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-bold text-background">{i + 1}</span>
                <div>
                  <div className="font-semibold text-foreground">{title}</div>
                  <div className="mt-0.5 text-sm text-foreground/80">{desc}</div>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-sm text-foreground/70">내 브라우저 안에서만 돌아가고 밖으로 보내지 않아요. 팔로우나 DM 같은 계정 조작은 하지 않아요.</p>
        </CardContent>
      </Card>
    </div>
  );
}
