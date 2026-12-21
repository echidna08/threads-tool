import { KIND_META, type JobKind } from '@/core/types';
import type { PageInfo } from '@/core/messages';

export interface Availability {
  ok: boolean;
  /** 안 될 때, 어디로 가야 하는지 한 줄 */
  reason: string;
}

const ORDER: JobKind[] = ['followers', 'following', 'quotes', 'reposters', 'likers', 'replies', 'posts', 'profile', 'search_posts', 'search_users'];

/** 현재 화면에서 수집 종류별로 가능한지와 안 되면 어디로 가야 하는지 */
export function availability(page: PageInfo): Record<JobKind, Availability> {
  let path = '/';
  try {
    path = new URL(page.url).pathname;
  } catch {
    /* 스레드 아님 */
  }
  const onThreads = /threads\.(com|net)/.test(page.url);
  const isSearch = path.startsWith('/search');
  const isProfile = !!page.handle && !page.postCode;
  const isPost = !!page.postCode;
  const isHome = onThreads && path === '/';

  const r = (ok: boolean, reason: string): Availability => ({ ok, reason: onThreads ? reason : '스레드 탭에서만 모을 수 있어요' });

  return {
    profile: r(isProfile, '계정 프로필 페이지를 열어 주세요'),
    posts: r(isProfile || isHome, '계정 프로필이나 홈 피드에서 시작할 수 있어요'),
    replies: r(isPost, '게시물을 눌러 상세 페이지를 열어 주세요'),
    followers: r(isProfile && page.dialogOpen, '프로필에서 팔로워 수를 눌러 목록 창을 열어 주세요'),
    following: r(isProfile && page.dialogOpen, '프로필에서 팔로워 수를 누르고 팔로잉 탭을 골라 주세요'),
    likers: r(isPost && !!page.likesOpen, '게시물 상세 페이지 아래 "활동 보기" → 좋아요를 눌러 주세요'),
    reposters: r(isPost && !!page.repostsOpen, '게시물 상세 페이지 아래 "활동 보기" → 리포스트를 눌러 주세요'),
    quotes: r(isPost && !!page.quotesOpen, '게시물 상세 페이지 오른쪽 "인용"에서 더 보기를 눌러 주세요 (창이 넓어야 보여요)'),
    search_posts: r(isSearch, '위쪽 검색에서 검색어를 입력해 결과 페이지로 가 주세요'),
    search_users: r(isSearch, '검색 결과에서 계정 탭을 골라 주세요'),
    reels: { ok: false, reason: '스레드에는 없는 목록이에요' },
  };
}

/** 화면에 실제로 보이는지 (활동 보기는 지나온 화면을 숨긴 채 DOM에 남겨 둔다) */
export const isShown = (e: Element) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/**
 * 맨 위에 떠 있는 목록 창. "활동 보기" → 좋아요/리포스트는 창이 하나 더 겹쳐 뜨거나,
 * 같은 창 안에서 화면만 바뀐다. 문서 순서상 마지막 보이는 창이 가장 안쪽·최근 창.
 */
export function topDialog(doc: Document): HTMLElement | null {
  const all = [...doc.querySelectorAll<HTMLElement>('div[role="dialog"]')].filter(isShown);
  return all[all.length - 1] ?? null;
}

/** 창 제목: 보이는 h1("266 reposts", "48 quotes", "Post activity"). 없으면 창 글 앞부분 */
export function dialogTitle(d: Element): string {
  const h = [...d.querySelectorAll('h1, h2, [role="heading"]')].find(isShown);
  return (h?.textContent ?? d.textContent ?? '').trim().slice(0, 24);
}

/** 창 안에서 보이는 프로필 링크의 아이디들 (숨겨진 지난 화면 목록은 빼고) */
export function shownHandles(d: Element | null): string[] {
  const out: string[] = [];
  for (const a of d?.querySelectorAll<HTMLAnchorElement>('a[href^="/@"]') ?? []) {
    const m = a.getAttribute('href')?.match(/^\/@([^/?#]+)$/);
    if (m && isShown(a)) out.push(m[1]);
  }
  return out;
}

export function detectPage(url: string, doc: Document | null): PageInfo {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { url, handle: null, postCode: null, query: null, dialogOpen: false, suggested: [], label: '스레드 페이지가 아니에요' };
  }
  const path = u.pathname;
  const handle = path.match(/^\/@([^/]+)/)?.[1] ?? null;
  const postCode = path.match(/\/post\/([^/?#]+)/)?.[1] ?? null;
  const query = u.searchParams.get('q');
  const dialog = doc ? topDialog(doc) : null;
  const dialogOpen = !!dialog;
  // 창 제목으로 어떤 목록인지 구분: "48 quotes" / "인용 48개", 활동 보기 안의 "266 reposts" / "리포스트".
  // 활동 보기 첫 화면 제목은 "Post activity"(좋아요·리포스트가 섞인 목록)라 어느 쪽에도 안 걸린다
  const head = dialog ? dialogTitle(dialog) : '';
  const quotesOpen = !!dialog && /quotes?|인용/i.test(head);
  const repostsOpen = !!dialog && !quotesOpen && /reposts?|리포스트/i.test(head);
  const likesOpen = !!dialog && !quotesOpen && !repostsOpen && /likes?|좋아요/i.test(head);

  let label = '';
  if (postCode) label = `@${handle} 게시물${quotesOpen ? ' · 인용 목록' : repostsOpen ? ' · 리포스트 목록' : likesOpen ? ' · 좋아요 목록' : dialogOpen ? ' · 목록 창' : ''}`;
  else if (path.startsWith('/search')) label = query ? `검색: ${query}` : '검색';
  else if (handle) label = `@${handle} 프로필${dialogOpen ? ' · 목록 창' : ''}`;
  else if (path === '/') label = '홈 피드';
  else label = '스레드';

  // 프로필 사진: alt에 아이디가 들어간 이미지 ("아이디님의 프로필 사진" / "아이디's profile picture")
  let avatar: string | null = null;
  if (handle && doc) {
    const img = [...doc.querySelectorAll<HTMLImageElement>('img[alt]')].find((i) => i.alt.toLowerCase().includes(handle.toLowerCase()) && !i.closest('div[role="dialog"]'));
    avatar = img?.currentSrc || img?.src || null;
  }

  const base: PageInfo = { url, handle, postCode, query, dialogOpen, quotesOpen, repostsOpen, likesOpen, avatar, suggested: [], label };
  const av = availability(base);
  base.suggested = ORDER.filter((k) => av[k].ok);
  return base;
}

export function labelFor(kind: JobKind, page: PageInfo): string {
  const h = page.handle ? `@${page.handle}` : '';
  switch (kind) {
    case 'profile':
      return `${h} 계정 정보`;
    case 'followers':
      return `${h} 팔로워`;
    case 'following':
      return `${h} 팔로잉`;
    case 'posts':
      return `${h || '피드'} 게시물`;
    case 'replies':
      return `${h} 게시물 답글`;
    case 'likers':
      return `${h} 게시물 좋아요한 사람`;
    case 'reposters':
      return `${h} 게시물 리포스트한 사람`;
    case 'quotes':
      return `${h} 게시물 인용한 글`;
    case 'search_posts':
      return `검색 "${page.query ?? ''}" 게시물`;
    case 'search_users':
      return `검색 "${page.query ?? ''}" 계정`;
    case 'reels':
      return `${h} 릴스`;
  }
}

export const kindLabel = (k: JobKind) => KIND_META[k].label;
