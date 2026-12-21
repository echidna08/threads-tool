import { browser } from 'wxt/browser';
import type { Plan } from './types';
import { IS_IG } from './platform';

const KEY = 'license';

export interface LicenseState {
  plan: Plan;
  activatedAt?: number;
  expiresAt?: number | null;
  /** 어디서 받은 이용권인지 (그로블, 제작자 등) */
  label?: string;
  /** 로그인한 계정 */
  email?: string;
  userId?: string;
}

/** 그로블 상품 페이지 (결제는 그로블에서, 이용권은 웹훅으로 자동 등록) */
// 인스타 추출기 상품은 그로블에 만든 뒤 .env 의 WXT_IG_UPGRADE_MONTHLY / WXT_IG_UPGRADE_LIFETIME 에 넣는다
export const UPGRADE_URL_MONTHLY = IS_IG ? ((import.meta.env.WXT_IG_UPGRADE_MONTHLY as string | undefined) || '') : 'https://groble.im/products/9aCwRh';
export const UPGRADE_URL_LIFETIME = IS_IG ? ((import.meta.env.WXT_IG_UPGRADE_LIFETIME as string | undefined) || '') : 'https://groble.im/products/a5CmpJ';
/** 스레드+인스타 묶음 평생 이용권 (두 확장 공통). .env WXT_BUNDLE_UPGRADE */
export const BUNDLE_URL = (import.meta.env.WXT_BUNDLE_UPGRADE as string | undefined) || '';
/** 업그레이드 버튼 기본: 요금제 비교가 보이는 월 이용권 페이지 */
export const UPGRADE_URL = UPGRADE_URL_MONTHLY;
/** 의견 보내기: API가 있으면 POST, 없으면 메일 작성 창 */
export const FEEDBACK_API = (import.meta.env.WXT_FEEDBACK_API as string | undefined) || '';
export const FEEDBACK_EMAIL = (import.meta.env.WXT_FEEDBACK_EMAIL as string | undefined) || 'devmiya78@gmail.com';

/** 로컬에 저장된 이용권 상태. 서버 확인은 auth.refreshEntitlement 가 한다 */
export async function getLicense(): Promise<LicenseState> {
  const r = await browser.storage.local.get(KEY);
  const s = (r[KEY] as LicenseState | undefined) ?? { plan: 'free' };
  if (s.plan === 'pro' && s.expiresAt && s.expiresAt < Date.now()) {
    return { ...s, plan: 'free' };
  }
  return s;
}

export async function isPro() {
  return (await getLicense()).plan === 'pro';
}

export async function clearLicense() {
  await browser.storage.local.remove(KEY);
}
