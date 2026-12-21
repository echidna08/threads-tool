/**
 * 플랫폼별로 달라지는 이름·주소·말. 한 레포에서 스레드 추출기와 인스타 추출기를 따로 빌드한다.
 * 값은 빌드할 때 정해진다 (__PLATFORM__). 다른 모듈을 import 하지 않는다 (순환 방지).
 */
export type Platform = 'threads' | 'instagram';

export const PLATFORM: Platform = __PLATFORM__;
export const IS_IG = PLATFORM === 'instagram';

/** 문장 속 사이트 이름: "스레드 탭", "인스타 탭" */
export const SITE = IS_IG ? '인스타' : '스레드';
/** 제품 이름 */
export const PRODUCT = IS_IG ? '인스타 추출기' : '스레드 추출기';
export const HOME_URL = IS_IG ? 'https://www.instagram.com/' : 'https://www.threads.com/';
/** browser.tabs.query 용 */
export const TAB_MATCH = IS_IG ? ['https://www.instagram.com/*'] : ['https://www.threads.com/*', 'https://www.threads.net/*'];
export const TAB_RE = IS_IG ? /^https:\/\/www\.instagram\.com\// : /^https:\/\/www\.threads\.(com|net)\//;

export const profileUrl = (handle: string) => (IS_IG ? `https://www.instagram.com/${handle}/` : `https://www.threads.com/@${handle}`);

/** 반응 이름: 스레드는 답글, 인스타는 댓글 */
export const WORD = {
  reply: IS_IG ? '댓글' : '답글',
  repost: '리포스트',
};

/** 인스타에서 /아이디/ 가 아닌 첫 경로 (프로필로 오인하지 않게) */
export const IG_RESERVED = new Set([
  'explore', 'reels', 'reel', 'p', 'tv', 'stories', 'direct', 'accounts', 'about', 'legal', 'developer', 'emails', 'challenge',
  'web', 'api', 'graphql', 'ajax', 'privacy', 'session', 'notifications', 'your_activity', 'meta-verified', 'lite', 'download', 'oauth',
]);

/**
 * 사용자가 붙여 넣은 주소·@아이디를 수집할 주소로 바꾼다 (일괄 수집·페이지 감시).
 * 이 플랫폼 주소가 아니면 null.
 */
export function toPageUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (/^@?[A-Za-z0-9._]+$/.test(s)) return profileUrl(s.replace(/^@/, ''));
  if (!/^https?:\/\//.test(s)) s = `https://${s}`;
  if (IS_IG ? !/(^|\.)instagram\.com\//.test(s) : !/threads\.(com|net)\//.test(s)) return null;
  return s;
}
