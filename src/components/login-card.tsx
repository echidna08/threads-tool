import { useEffect, useState } from 'react';
import { ArrowLeftRight, LogOut, RefreshCw } from 'lucide-react';
import { authConfigured, ENABLED_PROVIDERS, getUser, PROVIDER_LABEL, refreshEntitlement, signIn, signOut, type Provider } from '@/core/auth';
import type { LicenseState } from '@/core/license';
import { Button } from '@/components/ui/button';
import { LockUnlockIcon } from '@/components/ui/animated-state-icons';
import { GoogleButton } from '@/components/google-button';
import { cn } from '@/lib/utils';

/** 로그인·이용권 카드. 설정 탭과 요금제 탭에서 같이 쓴다 */
export function LoginCard({ license, onChange, compact }: { license: LicenseState; onChange: () => void; compact?: boolean }) {
  const [busy, setBusy] = useState<Provider | 'refresh' | null>(null);
  const [err, setErr] = useState('');
  const isPro = license.plan === 'pro';
  // 로그인 여부는 실제 세션으로 판단 (이용권 확인이 한 번 실패해 저장된 이메일이 비어도 로그아웃·계정 바꾸기가 보이게)
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  useEffect(() => {
    getUser()
      .then((u) => setSessionEmail(u ? (u.email ?? '이메일 없는 계정') : null))
      .catch(() => {});
  }, [license]);
  const email = license.email ?? sessionEmail ?? undefined;
  const loggedIn = !!email;

  const login = async (p: Provider) => {
    setBusy(p);
    setErr('');
    const r = await signIn(p);
    setBusy(null);
    if (!r.ok) setErr(r.error);
    onChange();
  };

  const refresh = async () => {
    setBusy('refresh');
    await refreshEntitlement();
    setBusy(null);
    onChange();
  };

  const logout = async () => {
    await signOut();
    setSessionEmail(null);
    onChange();
  };

  // 다른 구글 계정으로: 로그아웃하고 바로 계정 고르기 창
  const switchAccount = async () => {
    await signOut();
    setSessionEmail(null);
    await login('google');
  };

  return (
    // 가운데 큰 카드 대신, 다른 화면과 같은 왼쪽 정렬 한 줄 (계정 · 이용권 상태 · 버튼)
    <section className={cn('rounded-xl border bg-card p-4', compact && 'max-w-xl')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold uppercase',
            isPro ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
          )}
          aria-hidden="true"
        >
          {loggedIn ? (email ?? '?').charAt(0) : <LockUnlockIcon size={18} active={false} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-bold">{loggedIn ? email : '로그인'}</span>
            {isPro ? (
              <span className="rounded-md bg-mark px-1.5 py-0.5 text-2xs font-bold text-black">PRO</span>
            ) : loggedIn ? (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-2xs font-semibold text-muted-foreground">무료</span>
            ) : null}
          </div>
          <div className="text-xs text-muted-foreground">
            {isPro
              ? `${license.label ?? '이용권'} · ${license.expiresAt ? `${new Date(license.expiresAt).toLocaleDateString('ko-KR')}까지` : '평생'} · 다른 PC에서도 이 계정으로 로그인하면 그대로예요`
              : loggedIn
                ? '이 계정에는 이용권이 없어요. 결제한 이메일과 같은지 확인해 주세요.'
                : '로그인하면 구매한 이용권이 바로 켜지고, 확장을 다시 깔아도 그대로예요.'}
          </div>
        </div>
        {loggedIn ? (
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={refresh} disabled={busy === 'refresh'}>
              <RefreshCw className={cn(busy === 'refresh' && 'animate-spin')} /> 다시 확인
            </Button>
            <Button variant="ghost" size="sm" onClick={switchAccount} disabled={!!busy}>
              <ArrowLeftRight /> 계정 바꾸기
            </Button>
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut /> 로그아웃
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {ENABLED_PROVIDERS.includes('kakao') && (
              <Button onClick={() => login('kakao')} disabled={!authConfigured || !!busy} className="bg-[#FEE500] text-[#191919] hover:bg-[#f5dc00]">
                {busy === 'kakao' ? '여는 중...' : `${PROVIDER_LABEL.kakao}로 로그인`}
              </Button>
            )}
            {ENABLED_PROVIDERS.includes('google') && (
              <GoogleButton onClick={() => login('google')} disabled={!authConfigured || !!busy}>
                {busy === 'google' ? '여는 중...' : 'Google로 계속하기'}
              </GoogleButton>
            )}
          </div>
        )}
      </div>
      {!authConfigured && <p className="mt-3 text-xs text-warning">로그인 서버가 아직 연결되지 않았어요. 빌드 설정(.env)에 Supabase 주소와 키를 넣으면 켜져요.</p>}
      {err && <p className="mt-3 text-xs text-destructive">{err}</p>}
      {!isPro && loggedIn && (
        <p className="mt-3 text-xs text-muted-foreground">구매는 했는데 안 켜지면 "다시 확인"을 누르거나, 결제한 이메일로 계정을 바꿔 보세요. 그래도 안 되면 의견 보내기로 알려 주세요.</p>
      )}
    </section>
  );
}
