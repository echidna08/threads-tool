import { useEffect, useMemo, useState } from 'react';
import { IS_IG, PLATFORM, PRODUCT } from '@/core/platform';
import { backfillThumbs } from '@/core/control';
import { refreshEntitlementSoon } from '@/core/auth';
import { browser } from 'wxt/browser';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, Bell, Command, CreditCard, Database, Gift, GitCompare, LayoutDashboard, Link2, MessageSquare, Play, Search, Settings, SlidersHorizontal, Target, X } from 'lucide-react';
import { db } from '@/core/db';
import { getLicense, type LicenseState } from '@/core/license';
import { KIND_META } from '@/core/types';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SidebarNav, WorkspaceSwitcher, type NavGroupData, type NavItemData } from '@/components/ui/dashboard-sidebar';
import { LockUnlockIcon, MenuCloseIcon } from '@/components/ui/animated-state-icons';
import { cn } from '@/lib/utils';
import { Dashboard } from './pages/Dashboard';
import { Pricing } from './pages/Pricing';
import { Collectors } from './pages/Collectors';
import { DataPage } from './pages/DataPage';
import { SettingsPage } from './pages/SettingsPage';
import { UrlsPage } from './pages/UrlsPage';
import { WatchPage } from './pages/WatchPage';
import { FieldsPage } from './pages/FieldsPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { LeadsPage } from './pages/LeadsPage';
import { ComparePage } from './pages/ComparePage';
import { ReportPage } from './pages/ReportPage';
import { DrawPage } from './pages/DrawPage';

type Route = '/' | '/pricing' | '/collectors' | '/data' | '/urls' | '/watch' | '/fields' | '/leads' | '/compare' | '/report' | '/draw' | '/feedback' | '/settings';
const ROUTES: Route[] = ['/pricing', '/collectors', '/data', '/urls', '/watch', '/fields', '/leads', '/compare', '/report', '/draw', '/feedback', '/settings', '/'];

const TITLE: Record<Route, string> = {
  '/': '대시보드',
  '/pricing': '요금제',
  '/collectors': '수집기',
  '/data': '저장된 데이터',
  '/urls': 'URL 묶음 열기',
  '/watch': '페이지 감시',
  '/fields': '열 설정',
  '/leads': '리드 찾기',
  '/compare': '계정 비교',
  '/report': '반응 리포트',
  '/draw': '참여자 추첨',
  '/feedback': '의견 보내기',
  '/settings': '설정',
};

/** 다른 추출기의 크롬 웹스토어 주소. 인스타 추출기는 스토어에 올린 뒤 .env WXT_IG_STORE_URL 에 넣으면 스레드 추출기에서도 열린다 */
const STORE_URL: Record<string, string> = {
  threads: 'https://chromewebstore.google.com/detail/khnagfmboloejibgelaknfappkgccohb',
  instagram: (import.meta.env.WXT_IG_STORE_URL as string | undefined) || '',
};

const OTHER = IS_IG ? 'threads' : 'instagram';
const PRODUCTS = [
  { id: PLATFORM, label: PRODUCT, sub: '' },
  STORE_URL[OTHER]
    ? { id: OTHER, label: IS_IG ? '스레드 추출기' : '인스타 추출기', sub: '웹스토어 ↗' }
    : { id: OTHER, label: IS_IG ? '스레드 추출기' : '인스타 추출기', sub: '준비 중', disabled: true },
];

function useHashRoute(): [Route, string] {
  const parse = (): [Route, string] => {
    const h = location.hash.replace(/^#/, '') || '/';
    const [path, rest = ''] = h.split('?');
    const base = ROUTES.find((r) => (r === '/' ? path === '/' : path === r || path.startsWith(r + '/'))) ?? '/';
    return [base, path.slice(base.length) + (rest ? '?' + rest : '')];
  };
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => setR(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

export function App() {
  const [route, sub] = useHashRoute();
  const [license, setLicense] = useState<LicenseState>({ plan: 'free' });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const reloadLicense = () => getLicense().then(setLicense);
  useEffect(() => {
    void reloadLicense();
  }, [route]);
  // 예전에 모은 계정 중 사진 사본이 없는 것: 열린 스레드 탭이 있으면 채워 달라고 맡긴다
  useEffect(() => {
    void backfillThumbs().catch(() => {});
  }, []);
  // 이용권: 열 때, 그리고 다른 탭(그로블 결제)에서 돌아올 때 서버에 다시 확인
  useEffect(() => {
    void refreshEntitlementSoon(0);
    const onVisible = () => document.visibilityState === 'visible' && void refreshEntitlementSoon();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  // 다른 창(팝업, 백그라운드)에서 이용권이 바뀌면 바로 반영
  useEffect(() => {
    const on = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && 'license' in changes) void reloadLicense();
    };
    browser.storage.onChanged.addListener(on);
    return () => browser.storage.onChanged.removeListener(on);
  }, []);

  const jobCount = useLiveQuery(() => db.jobs.count(), []) ?? 0;
  const runningCount = useLiveQuery(() => db.jobs.where('status').equals('running').count(), []) ?? 0;
  const watchCount = useLiveQuery(() => db.watches.count(), []) ?? 0;
  const isPro = license.plan === 'pro';

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const groups: NavGroupData[] = [
    {
      items: [
        { id: 'search', title: '검색', icon: Search, shortcut: 'Ctrl K' },
        { id: '/', title: '대시보드', icon: LayoutDashboard },
        { id: '/data', title: '저장된 데이터', icon: Database, badge: runningCount ? `${runningCount} 진행` : jobCount || undefined },
      ],
    },
    {
      heading: '수집',
      items: [
        { id: '/collectors', title: '수집기', icon: Play },
        { id: '/urls', title: 'URL 묶음 열기', icon: Link2 },
        { id: '/watch', title: '페이지 감시', icon: Bell, badge: watchCount || undefined },
        { id: '/fields', title: '열 설정', icon: SlidersHorizontal },
      ],
    },
    {
      heading: '분석',
      items: [
        { id: '/leads', title: '리드 찾기', icon: Target },
        { id: '/compare', title: '계정 비교', icon: GitCompare },
        { id: '/report', title: '반응 리포트', icon: BarChart3 },
        { id: '/draw', title: '참여자 추첨', icon: Gift },
      ],
    },
    { heading: '계정', items: [{ id: '/pricing', title: '요금제', icon: CreditCard }] },
  ];
  const bottomItems: NavItemData[] = [
    { id: '/settings', title: '설정', icon: Settings },
    { id: '/feedback', title: '의견 보내기', icon: MessageSquare },
  ];

  const onSelect = (id: string) => {
    if (id === 'search') return setSearchOpen(true);
    location.hash = `#${id}`;
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <div className={cn('h-full shrink-0 overflow-hidden border-r border-border/70 bg-secondary/50 transition-all duration-300 ease-in-out', sidebarOpen ? 'w-[260px] opacity-100' : 'w-0 border-none opacity-0')}>
        <SidebarNav
          className="w-[260px] border-none bg-transparent"
          groups={groups}
          bottomItems={bottomItems}
          activeId={route}
          onSelect={onSelect}
          header={
            <WorkspaceSwitcher
              logo={<BrandMark size={32} />}
              options={PRODUCTS.map((p) => (p.id === PLATFORM ? { ...p, sub: isPro ? 'PRO 플랜' : '무료 플랜' } : p))}
              selected={PLATFORM}
              onSelect={(id) => {
                // 다른 추출기는 따로 설치하는 확장이라 웹스토어 페이지를 연다
                if (id !== PLATFORM && STORE_URL[id]) void browser.tabs.create({ url: STORE_URL[id] });
              }}
              footer={
                <a href="#/pricing" className="mx-1 flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-black/5 dark:hover:bg-white/5">
                  <span className="mb-0.5 text-base leading-none">+</span> 다른 플랫폼 사전예약
                </a>
              }
            />
          }
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col bg-background transition-all duration-300">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-border/50 bg-card px-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/5"
              aria-label={sidebarOpen ? '사이드바 접기' : '사이드바 펼치기'}
            >
              <MenuCloseIcon size={20} active={sidebarOpen} />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              <span className="hidden truncate sm:inline">{PRODUCT}</span>
              <span className="hidden sm:inline">/</span>
              <span className="truncate font-medium text-foreground">{TITLE[route]}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              onClick={() => setSearchOpen(true)}
              className="hidden h-8 w-56 items-center gap-2 rounded-md bg-black/5 px-3 text-xs text-muted-foreground transition-colors hover:bg-black/10 xl:flex dark:bg-white/5"
            >
              <Search className="size-3.5" strokeWidth={1.5} />
              <span className="flex-1 text-left">페이지나 데이터 찾기</span>
              <kbd className="font-mono text-2xs">Ctrl K</kbd>
            </button>
            <div className="flex items-center gap-1.5">
              <LockUnlockIcon size={20} active={isPro} className={isPro ? 'text-success' : 'text-muted-foreground'} />
              {isPro ? (
                <Badge className="border-transparent bg-success text-white">PRO</Badge>
              ) : (
                <Button size="sm" asChild>
                  <a href="#/pricing">업그레이드</a>
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 md:p-8">
          {route !== '/' && !(route === '/data' && sub.replace(/^\//, '')) && <h1 className="mb-6 text-title font-extrabold tracking-tight">{TITLE[route]}</h1>}
          {route === '/' && <Dashboard license={license} />}
          {route === '/pricing' && <Pricing license={license} onChange={reloadLicense} />}
          {route === '/collectors' && <Collectors />}
          {route === '/data' && <DataPage sub={sub} license={license} />}
          {route === '/urls' && <UrlsPage license={license} />}
          {route === '/watch' && <WatchPage license={license} />}
          {route === '/fields' && <FieldsPage />}
          {route === '/leads' && <LeadsPage license={license} />}
          {route === '/compare' && <ComparePage />}
          {route === '/report' && <ReportPage license={license} />}
          {route === '/draw' && <DrawPage />}
          {route === '/feedback' && <FeedbackPage />}
          {route === '/settings' && <SettingsPage license={license} onLicenseChange={reloadLicense} />}
        </div>
      </div>

      {searchOpen && <SearchOverlay onClose={() => setSearchOpen(false)} />}
    </div>
  );
}

function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const jobs = useLiveQuery(() => db.jobs.orderBy('createdAt').reverse().limit(200).toArray(), []) ?? [];
  const pages = (Object.keys(TITLE) as Route[]).map((r) => ({ id: r, title: TITLE[r] }));
  const term = q.trim().toLowerCase();

  const results = useMemo(() => {
    const p = pages.filter((x) => !term || x.title.toLowerCase().includes(term)).map((x) => ({ key: `p${x.id}`, label: x.title, sub: '페이지', href: `#${x.id}` }));
    const j = jobs
      .filter((x) => !term || x.label.toLowerCase().includes(term) || KIND_META[x.kind].label.includes(term))
      .slice(0, 8)
      .map((x) => ({ key: `j${x.id}`, label: x.label, sub: `${KIND_META[x.kind].label} · ${x.count.toLocaleString()}행`, href: `#/data/${x.id}` }));
    return [...p, ...j];
  }, [term, jobs]);

  const go = (href: string) => {
    location.hash = href;
    onClose();
  };

  return (
    <div className="absolute inset-0 z-50 flex items-start justify-center bg-background/40 px-4 pt-[15vh] backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-border/50 bg-card shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center border-b border-border/50 px-4">
          <Search className="mr-3 size-[18px] shrink-0 text-muted-foreground/70" strokeWidth={1.5} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results[0]) go(results[0].href);
            }}
            className="flex-1 bg-transparent py-4 text-sm text-foreground outline-none placeholder:text-muted-foreground/50"
            placeholder="페이지 이름이나 수집한 계정으로 찾기"
          />
          <kbd onClick={onClose} className="ml-2 hidden h-5 cursor-pointer items-center justify-center rounded-sm border border-black/10 bg-black/5 px-1.5 font-mono text-2xs font-medium text-muted-foreground/70 hover:text-foreground sm:inline-flex">
            ESC
          </kbd>
          <button onClick={onClose} className="ml-3 rounded-md p-1 text-muted-foreground/70 transition-colors hover:bg-black/5 hover:text-foreground" aria-label="닫기">
            <X className="size-[18px]" strokeWidth={1.5} />
          </button>
        </div>
        {results.length ? (
          <div className="max-h-[50vh] overflow-y-auto p-2">
            {results.map((r) => (
              <button key={r.key} onClick={() => go(r.href)} className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-black/5 dark:hover:bg-white/5">
                <span className="truncate">{r.label}</span>
                <span className="ml-3 shrink-0 text-2xs text-muted-foreground">{r.sub}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center p-2 py-8">
            <Command className="mb-2 size-6 text-muted-foreground/30" strokeWidth={1.5} />
            <p className="text-sm font-medium text-muted-foreground">"{q}"에 맞는 게 없어요. 다른 말로 찾아볼까요?</p>
          </div>
        )}
      </div>
    </div>
  );
}
