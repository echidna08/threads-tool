import { KINDS, type JobKind } from '@/core/types';
import type { PageInfo } from '@/core/messages';
import { IG_RESERVED } from '@/core/platform';
import type { Availability } from '../threads/detect';

/** 화면에 실제로 보이는지 */
export const isShown = (e: Element) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** 맨 위에 떠 있는 창 (게시물을 그리드에서 열면 게시물도 창으로 뜬다) */
export function topDialog(doc: Document): HTMLElement | null {
  const all = [...doc.querySelectorAll<HTMLElement>('div[role="dialog"]')].filter(isShown);
  return all[all.length - 1] ?? null;
}

/** 창 제목: "Followers", "팔로잉", "Likes", "좋아요". 제목 태그가 없으면 창 글 첫 줄 */
export function dialogTitle(d: Element): string {
  const h = [...d.querySelectorAll('h1, h2, [role="heading"]')].find(isShown);
  const t = (h?.textContent ?? (d as HTMLElement).innerText ?? d.textContent ?? '').trim();
  return t.split('\n')[0].slice(0, 24);
}

const HANDLE_HREF = /^\/([A-Za-z0-9._]+)\/$/;

/** 창 안에서 보이는 프로필 링크의 아이디들 */
export function shownHandles(d: Element | null): string[] {
  const out: string[] = [];
  for (const a of d?.querySelectorAll<HTMLAnchorElement>('a[href^="/"]') ?? []) {
    const m = a.getAttribute('href')?.match(HANDLE_HREF);
    if (m && !IG_RESERVED.has(m[1].toLowerCase()) && isShown(a)) out.push(m[1]);
  }
  return [...new Set(out)];
}

interface Parsed {
  handle: string | null;
  /** 프로필 안의 탭: '' (게시물), 'reels', 'tagged' */
  sub: string;
  postCode: string | null;
  query: string | null;
  isSearch: boolean;
}

export function parsePath(u: URL): Parsed {
  const parts = u.pathname.split('/').filter(Boolean);
  const out: Parsed = { handle: null, sub: '', postCode: null, query: null, isSearch: false };
  // /p/코드/, /reel/코드/, /아이디/p/코드/, /아이디/reel/코드/
  const pi = parts.findIndex((p) => p === 'p' || p === 'reel' || p === 'tv');
  if (pi >= 0 && parts[pi + 1]) {
    out.postCode = parts[pi + 1];
    if (pi === 1 && !IG_RESERVED.has(parts[0].toLowerCase())) out.handle = parts[0];
    return out;
  }
  if (parts[0] === 'explore') {
    // 해시태그는 이제 검색 결과(/explore/search/keyword/?q=%23태그)로 넘어간다
    if (parts[1] === 'tags' && parts[2]) {
      out.isSearch = true;
      out.query = `#${decodeURIComponent(parts[2])}`;
    } else if (parts[1] === 'search') {
      out.isSearch = true;
      out.query = u.searchParams.get('q');
    }
    return out;
  }
  if (parts[0] && !IG_RESERVED.has(parts[0].toLowerCase()) && /^[A-Za-z0-9._]+$/.test(parts[0])) {
    out.handle = parts[0];
    out.sub = parts[1] ?? '';
  }
  return out;
}

const ORDER: JobKind[] = KINDS;

export function availability(page: PageInfo): Record<JobKind, Availability> {
  let parsed: Parsed = { handle: null, sub: '', postCode: null, query: null, isSearch: false };
  let onIg = false;
  try {
    const u = new URL(page.url);
    onIg = /(^|\.)instagram\.com$/.test(u.hostname);
    parsed = parsePath(u);
  } catch {
    /* 인스타 아님 */
  }
  const isProfile = !!page.handle && !page.postCode;
  const isPost = !!page.postCode;
  const r = (ok: boolean, reason: string): Availability => ({ ok, reason: onIg ? reason : '인스타그램 탭에서만 모을 수 있어요' });
  const no: Availability = { ok: false, reason: '인스타그램에는 없는 목록이에요' };

  return {
    profile: r(isProfile, '계정 프로필 페이지를 열어 주세요'),
    posts: r(isProfile && parsed.sub === '' && !page.dialogOpen, isProfile ? '프로필에서 게시물 탭을 골라 주세요' : '계정 프로필 페이지를 열어 주세요'),
    reels: r(isProfile && parsed.sub === 'reels' && !page.dialogOpen, isProfile ? '프로필에서 릴스 탭을 골라 주세요' : '계정 프로필에서 릴스 탭을 열어 주세요'),
    followers: r(isProfile && !!page.followersOpen, '프로필에서 팔로워 수를 눌러 목록 창을 열어 주세요'),
    following: r(isProfile && !!page.followingOpen, '프로필에서 팔로잉 수를 눌러 목록 창을 열어 주세요'),
    replies: r(isPost && !page.likesOpen, '게시물을 눌러 열어 주세요'),
    likers: r(isPost && !!page.likesOpen, '게시물에서 "좋아요 N개"나 "외 여러 명"을 눌러 목록 창을 열어 주세요'),
    search_posts: r(parsed.isSearch, '위쪽 검색에서 #해시태그나 검색어로 찾아 결과 화면을 열어 주세요'),
    search_users: no,
    reposters: no,
    quotes: no,
  };
}

/** 게시물 화면에서 작성자 아이디: 게시물 머리의 첫 프로필 링크 */
function postOwner(doc: Document): string | null {
  const root = topDialog(doc) ?? doc.querySelector('main') ?? doc.body;
  const scope = root.querySelector('header') ?? root;
  for (const a of scope.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
    const m = a.getAttribute('href')?.match(HANDLE_HREF);
    if (m && !IG_RESERVED.has(m[1].toLowerCase()) && isShown(a) && (a.textContent ?? '').trim()) return m[1];
  }
  return null;
}

export function detectPage(url: string, doc: Document | null): PageInfo {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { url, handle: null, postCode: null, query: null, dialogOpen: false, suggested: [], label: '인스타그램 페이지가 아니에요' };
  }
  const p = parsePath(u);
  const dialog = doc ? topDialog(doc) : null;
  const head = dialog ? dialogTitle(dialog) : '';
  // 게시물을 그리드에서 열면 게시물 자체가 창이라, 목록 창인지는 제목으로 가린다
  const followersOpen = !!dialog && /^(followers|팔로워)/i.test(head);
  const followingOpen = !!dialog && /^(following|팔로잉)/i.test(head);
  const likesOpen = !!dialog && /^(likes|좋아요)/i.test(head);
  const listOpen = followersOpen || followingOpen || likesOpen;
  const handle = p.handle ?? (p.postCode && doc ? postOwner(doc) : null);

  let label = '';
  if (p.postCode) label = `${handle ? `@${handle} ` : ''}게시물${likesOpen ? ' · 좋아요 목록' : ''}`;
  else if (p.isSearch) label = p.query ? `검색: ${p.query}` : '검색';
  else if (handle) label = `@${handle} ${p.sub === 'reels' ? '릴스' : p.sub === 'tagged' ? '태그됨' : '프로필'}${followersOpen ? ' · 팔로워 목록' : followingOpen ? ' · 팔로잉 목록' : ''}`;
  else if (u.pathname === '/') label = '홈 피드';
  else label = '인스타그램';

  let avatar: string | null = null;
  if (handle && doc) {
    const img = [...doc.querySelectorAll<HTMLImageElement>('img[alt]')].find(
      (i) => i.alt.toLowerCase().includes(handle.toLowerCase()) && !i.closest('div[role="dialog"]') && isShown(i),
    );
    avatar = img?.currentSrc || img?.src || null;
  }

  const base: PageInfo = {
    url,
    handle,
    postCode: p.postCode,
    query: p.query,
    dialogOpen: listOpen,
    followersOpen,
    followingOpen,
    likesOpen,
    avatar,
    suggested: [],
    label,
  };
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
      return `${h} 게시물`;
    case 'reels':
      return `${h} 릴스`;
    case 'replies':
      return `${h} 게시물 댓글`.trim();
    case 'likers':
      return `${h} 게시물 좋아요한 사람`.trim();
    case 'search_posts':
      return `검색 "${page.query ?? ''}" 게시물`;
    default:
      return `${h} ${kind}`;
  }
}
