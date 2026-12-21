/**
 * 로그인(카카오·구글)과 이용권 확인. Supabase Auth + `licenses` 표.
 * - 로그인 창은 chrome.identity.launchWebAuthFlow 로 띄우고, 돌아온 토큰으로 세션을 만든다.
 * - 세션은 chrome.storage.local 에 저장해 팝업·제어판·백그라운드가 같이 쓴다.
 * - 이용권은 로그인한 사용자의 licenses 행에서 읽어 LicenseState 로 저장한다.
 */
import { browser } from 'wxt/browser';
import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { LicenseState } from './license';
import { PLATFORM } from './platform';

export const SUPABASE_URL = (import.meta.env.WXT_SUPABASE_URL as string | undefined) || '';
export const SUPABASE_ANON_KEY = (import.meta.env.WXT_SUPABASE_ANON_KEY as string | undefined) || '';
export const authConfigured = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

export type Provider = 'kakao' | 'google';
export const PROVIDER_LABEL: Record<Provider, string> = { kakao: '카카오', google: '구글' };
/** 화면에 보여줄 로그인 수단. 카카오는 개발자 앱 등록 후 추가 */
export const ENABLED_PROVIDERS: Provider[] = ['google'];

const LICENSE_KEY = 'license';
const AUTH_KEY = 'sb-session';

/** supabase-js 가 세션을 chrome.storage.local 에 보관하도록 하는 어댑터 */
const storageAdapter = {
  async getItem(key: string) {
    const r = await browser.storage.local.get(`${AUTH_KEY}:${key}`);
    return (r[`${AUTH_KEY}:${key}`] as string | undefined) ?? null;
  },
  async setItem(key: string, value: string) {
    await browser.storage.local.set({ [`${AUTH_KEY}:${key}`]: value });
  },
  async removeItem(key: string) {
    await browser.storage.local.remove(`${AUTH_KEY}:${key}`);
  },
};

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!authConfigured) throw new Error('로그인 서버가 아직 연결되지 않았어요.');
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { storage: storageAdapter, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'implicit' },
    });
  }
  return client;
}

export async function getSession(): Promise<Session | null> {
  if (!authConfigured) return null;
  const { data } = await supabase().auth.getSession();
  return data.session;
}

export async function getUser(): Promise<User | null> {
  return (await getSession())?.user ?? null;
}

/** 카카오/구글 로그인 창을 띄우고 세션을 저장한 뒤 이용권을 확인한다 */
export async function signIn(provider: Provider): Promise<{ ok: true; user: User } | { ok: false; error: string }> {
  if (!authConfigured) return { ok: false, error: '로그인 서버가 아직 연결되지 않았어요.' };
  try {
    const redirectTo = browser.identity.getRedirectURL();
    const { data, error } = await supabase().auth.signInWithOAuth({
      provider,
      options: { redirectTo, skipBrowserRedirect: true, queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined },
    });
    if (error || !data.url) return { ok: false, error: error?.message ?? '로그인 주소를 만들지 못했어요.' };

    const resultUrl = await browser.identity.launchWebAuthFlow({ url: data.url, interactive: true });
    if (!resultUrl) return { ok: false, error: '로그인 창이 닫혔어요. 다시 시도해 주세요.' };

    const hash = new URL(resultUrl).hash.replace(/^#/, '');
    const params = new URLSearchParams(hash);
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');
    if (!access_token || !refresh_token) {
      const desc = params.get('error_description') || new URL(resultUrl).searchParams.get('error_description');
      return { ok: false, error: desc ? decodeURIComponent(desc) : '로그인 정보를 받지 못했어요. 다시 시도해 주세요.' };
    }
    const { data: s, error: e2 } = await supabase().auth.setSession({ access_token, refresh_token });
    if (e2 || !s.user) return { ok: false, error: e2?.message ?? '세션을 저장하지 못했어요.' };
    await refreshEntitlement();
    return { ok: true, user: s.user };
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (/canceled|cancelled|closed/i.test(msg)) return { ok: false, error: '로그인 창이 닫혔어요. 다시 시도해 주세요.' };
    // 로그인 서버가 이 확장 주소로 돌려보내기를 거부하면 크롬이 이 문구를 낸다 (Supabase Redirect URLs에 확장 ID 미등록)
    if (/authorization page could not be loaded/i.test(msg)) {
      console.warn('[로그인] Supabase Redirect URLs에 이 주소를 추가해야 해요:', `${browser.identity.getRedirectURL()}*`);
      return { ok: false, error: '로그인 창을 열지 못했어요. 잠시 뒤 다시 시도해 주세요. 계속 안 되면 의견 보내기로 알려 주세요.' };
    }
    return { ok: false, error: msg };
  }
}

export async function signOut() {
  if (authConfigured) await supabase().auth.signOut().catch(() => {});
  await browser.storage.local.remove(LICENSE_KEY);
}

export interface LicenseRow {
  plan: 'pro';
  expires_at: string | null;
  source: string | null;
  note: string | null;
  activated_at?: string | null;
  /** 어느 제품 이용권인지: 'threads' | 'instagram' | 'all'(묶음). 열이 없던 시절 행은 스레드 */
  product?: string | null;
}

/** 이 확장에서 쓸 수 있는 이용권인지 */
const forThisProduct = (r: LicenseRow) => (r.product || 'threads') === PLATFORM || r.product === 'all';

/**
 * 로그인한 사용자의 이용권을 서버에서 읽어 로컬에 저장한다.
 * 하루 한 번 백그라운드에서도 호출해 만료·해지를 반영한다.
 */
export async function refreshEntitlement(): Promise<LicenseState> {
  const free: LicenseState = { plan: 'free' };
  if (!authConfigured) return free;
  const prev = ((await browser.storage.local.get(LICENSE_KEY))[LICENSE_KEY] as LicenseState | undefined) ?? free;
  const sess = await supabase().auth.getSession();
  // 토큰 갱신이 네트워크 문제로 실패한 경우: 로그아웃이 아니라 '잠깐 못 확인한 것'이므로 지난 상태 유지
  if (sess.error) return prev;
  const user = sess.data.session?.user ?? null;
  if (!user) {
    await browser.storage.local.set({ [LICENSE_KEY]: free });
    return free;
  }
  const query = (cols: string) =>
    supabase()
      .from('licenses')
      .select(cols)
      .or(`user_id.eq.${user.id},email.eq.${(user.email ?? '').toLowerCase()}`)
      .order('expires_at', { ascending: false, nullsFirst: true })
      .limit(10);
  let { data, error } = await query('plan, expires_at, source, note, activated_at, product');
  // product 열을 아직 안 만든 서버: 전부 스레드 이용권으로 본다
  if (error && /product/.test(error.message ?? '')) ({ data, error } = await query('plan, expires_at, source, note, activated_at'));
  if (error) return prev; // 서버가 잠깐 안 되면 지난 상태를 유지한다
  const now = Date.now();
  const rows = ((data ?? []) as unknown as LicenseRow[]).filter(forThisProduct);
  const active = rows.find((r) => r.plan === 'pro' && (!r.expires_at || new Date(r.expires_at).getTime() > now));
  // 처음 켠 순간을 서버에 남긴다 (환불 판단용: 한 번도 안 켰으면 변심 환불 가능). 실패해도 이용권엔 영향 없음
  if (active && rows.some((r) => !r.activated_at && (!r.expires_at || new Date(r.expires_at).getTime() > now))) {
    void supabase().rpc('claim_licenses').then(() => {}, () => {});
  }
  const state: LicenseState = active
    ? {
        plan: 'pro',
        activatedAt: now,
        expiresAt: active.expires_at ? new Date(active.expires_at).getTime() : null,
        label: active.source ?? '로그인',
        email: user.email ?? undefined,
        userId: user.id,
      }
    : { plan: 'free', email: user.email ?? undefined, userId: user.id };
  await browser.storage.local.set({ [LICENSE_KEY]: state });
  return state;
}

let lastCheck = 0;
/**
 * 화면을 열거나 다시 볼 때 이용권을 서버에서 다시 확인 (1분에 한 번까지).
 * 그로블에서 결제하면 서버가 바로 등록하므로, 결제 탭에서 돌아오면 곧장 PRO로 바뀐다.
 */
export async function refreshEntitlementSoon(minGapMs = 60_000) {
  if (!authConfigured || Date.now() - lastCheck < minGapMs) return;
  lastCheck = Date.now();
  await refreshEntitlement().catch(() => {});
}
