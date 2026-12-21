import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { Check, Database, LayoutDashboard } from 'lucide-react';
import { findSiteTab, openPanel, startJob, stopJob, tabStatus, type Tab } from '@/core/control';
import type { ContentStatus } from '@/core/messages';
import { KIND_META, KINDS, type JobKind } from '@/core/types';
import { HOME_URL, PRODUCT, SITE } from '@/core/platform';
import { getLicense } from '@/core/license';
import { refreshEntitlementSoon } from '@/core/auth';
import { availability } from '@/platforms/current';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PlayPauseIcon, SuccessIcon } from '@/components/ui/animated-state-icons';
import { cn } from '@/lib/utils';
import { BrandMark } from '@/components/brand-mark';
import { LiveFaces } from '@/components/live-faces';

const ALL_KINDS = KINDS;

export function Popup() {
  const [tab, setTab] = useState<Tab | null>(null);
  const [status, setStatus] = useState<ContentStatus | null>(null);
  const [needsReload, setNeedsReload] = useState(false);
  const [kind, setKind] = useState<JobKind | null>(null);
  const kindRef = useRef<JobKind | null>(null);
  const [keyword, setKeyword] = useState('');
  const [err, setErr] = useState('');
  const [plan, setPlan] = useState<'free' | 'pro'>('free');
  /** 드롭다운이 열려 있는 동안은 갱신을 멈춘다 (목록 스크롤이 튀는 것 방지) */
  const selectOpenRef = useRef(false);
  const lastStatusRef = useRef('');

  const pick = (k: JobKind | null) => {
    kindRef.current = k;
    setKind(k);
  };

  const refresh = async () => {
    if (selectOpenRef.current) return;
    const t = await findSiteTab(true);
    setTab((prev) => (prev?.id === t?.id && prev?.url === t?.url ? prev : t));
    if (!t?.id) {
      setStatus(null);
      lastStatusRef.current = '';
      return;
    }
    const s = await tabStatus(t.id);
    // 내용이 같으면 다시 그리지 않는다
    const sig = s ? JSON.stringify([s.running, s.jobId, s.count, s.page]) : 'null';
    if (sig !== lastStatusRef.current) {
      lastStatusRef.current = sig;
      setStatus(s);
      setNeedsReload(!s);
    }
    // 처음 한 번만 지금 화면에서 되는 걸 기본 선택. 이후엔 사용자가 고른 걸 그대로 둔다.
    if (s && !kindRef.current && s.page.suggested[0]) pick(s.page.suggested[0]);
  };

  useEffect(() => {
    void refresh();
    getLicense().then((l) => setPlan(l.plan));
    // 서버에 이용권 다시 확인 → 바뀌면 표시도 갱신
    void refreshEntitlementSoon(0).then(() => getLicense().then((l) => setPlan(l.plan)));
    const id = setInterval(refresh, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onStart = async () => {
    if (!tab?.id || !kind) return;
    setErr('');
    const r = await startJob(tab.id, kind, keyword);
    if (!r.ok) setErr(r.error);
    await refresh();
  };

  const onStop = async () => {
    if (!tab?.id) return;
    await stopJob(tab.id);
    await refresh();
  };

  const av = status ? availability(status.page) : null;
  const canStart = !!(kind && av && av[kind].ok);
  const others = ALL_KINDS.filter((k) => !status?.page.suggested.includes(k));

  return (
    <div className="w-[340px] space-y-3 bg-background p-4 text-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BrandMark size={26} />
          <span className="text-lg font-black tracking-[-0.04em]">{PRODUCT}</span>
        </div>
        <Badge variant={plan === 'pro' ? 'default' : 'outline'} className={cn(plan !== 'pro' && 'text-muted-foreground')}>
          {plan === 'pro' ? 'PRO' : '무료'}
        </Badge>
      </div>

      {!tab && (
        <Card className="gap-3 p-4">
          <p className="text-muted-foreground">아직 {SITE}가 열려 있지 않아요.</p>
          <Button className="w-full" onClick={() => browser.tabs.create({ url: HOME_URL })}>
            {SITE} 열기
          </Button>
        </Card>
      )}

      {tab && needsReload && (
        <Card className="gap-3 p-4">
          <p className="text-muted-foreground">방금 설치돼서 한 번만 새로고침하면 돼요.</p>
          <Button className="w-full" onClick={() => tab.id && browser.tabs.reload(tab.id)}>
            새로고침
          </Button>
        </Card>
      )}

      {tab && status && av && (
        <>
          <div className="rounded-lg bg-secondary px-3 py-2.5">
            <div className="text-2xs font-medium text-muted-foreground">지금 보는 화면</div>
            <div className="truncate font-semibold">{status.page.label}</div>
            <div className="mt-0.5 truncate text-xs text-muted-foreground">
              {status.page.suggested.length ? `여기서 모을 수 있는 것: ${status.page.suggested.map((k) => KIND_META[k].label).join(', ')}` : '여기서는 모을 게 없어요. 프로필이나 목록 창을 열어 주세요.'}
            </div>
          </div>

          {!status.running ? (
            <div className="space-y-2">
              <Label htmlFor="kind" className="pt-1 font-bold">
                무엇을 모을까요?
              </Label>
              <Select
                value={kind ?? undefined}
                onValueChange={(v) => pick(v as JobKind)}
                onOpenChange={(o) => {
                  selectOpenRef.current = o;
                  if (!o) void refresh();
                }}
              >
                <SelectTrigger id="kind" className="w-full">
                  <SelectValue placeholder="골라 주세요" />
                </SelectTrigger>
                <SelectContent>
                  {status.page.suggested.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>지금 화면에서 바로</SelectLabel>
                      {status.page.suggested.map((k) => (
                        <SelectItem key={k} value={k}>
                          {KIND_META[k].label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {others.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>다른 화면으로 가야 해요</SelectLabel>
                      {others.map((k) => (
                        <SelectItem key={k} value={k}>
                          {KIND_META[k].label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>

              {kind && canStart && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-success">
                  <Check className="size-3.5" strokeWidth={2.5} /> 지금 화면에서 바로 모을 수 있어요
                </p>
              )}

              <div className="space-y-1">
                <Label htmlFor="kw" className="text-xs text-muted-foreground">
                  키워드로 거르기 <span className="font-normal">(선택)</span>
                </Label>
                <Input
                  id="kw"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={kind && KIND_META[kind].rowType === 'user' ? '예: 공구, 쇼핑몰 (소개글·이름에서 찾아요)' : '예: 참여, 신청 (본문에서 찾아요)'}
                  className="h-9 text-xs"
                />
                {keyword.trim() && <p className="text-2xs text-muted-foreground">쉼표로 나누면 하나라도 들어간 것만 모아요. 스크롤은 똑같이 하고 저장만 걸러요.</p>}
              </div>
              {kind && !canStart && (
                <div className="rounded-md border border-warning-border bg-warning-muted px-3 py-2 text-xs text-warning">
                  <div className="font-medium">지금 화면에서는 {KIND_META[kind].label} 수집이 안 돼요</div>
                  <div className="mt-0.5">{av[kind].reason}. 그 화면이 열리면 이 버튼이 켜져요.</div>
                </div>
              )}

              <Button className="h-11 w-full text-base font-bold" onClick={onStart} disabled={!canStart}>
                <PlayPauseIcon size={16} active={false} /> {keyword.trim() ? `"${keyword.trim()}" 들어간 것만 수집` : '수집 시작'}
              </Button>
            </div>
          ) : (
            <Card className="gap-2 p-4 shadow-none">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-medium">
                  <SuccessIcon size={18} active={false} />
                  {status.kind && KIND_META[status.kind].label} 모으는 중
                </span>
                <span className="mark text-2xl font-extrabold tabular-nums">{status.count.toLocaleString()}</span>
              </div>
              {status.kind && KIND_META[status.kind].rowType === 'user' && <LiveFaces jobId={status.jobId} />}
              <p className="text-xs text-muted-foreground">자동으로 스크롤하고 있어요. 이 탭은 그대로 두세요.</p>
              <Button variant="outline" className="w-full" onClick={onStop}>
                <PlayPauseIcon size={16} active /> 멈추기
              </Button>
            </Card>
          )}
          {err && <p className="text-xs text-destructive">{err}</p>}
        </>
      )}

      {/* 아래 이동은 가볍게: 주 버튼(수집 시작)과 겨루지 않게 */}
      <div className="flex items-center justify-between border-t pt-2">
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => openPanel('#/data')}>
          <Database /> 저장된 데이터
        </Button>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => openPanel('#/')}>
          <LayoutDashboard /> 제어판 열기
        </Button>
      </div>
    </div>
  );
}
