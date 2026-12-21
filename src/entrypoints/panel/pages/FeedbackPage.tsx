import { useState } from 'react';
import { IS_IG, PRODUCT } from '@/core/platform';
import { Star } from 'lucide-react';
import { browser } from 'wxt/browser';
import { FEEDBACK_API, FEEDBACK_EMAIL } from '@/core/license';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SendIcon, SuccessIcon } from '@/components/ui/animated-state-icons';
import { cn } from '@/lib/utils';

export function FeedbackPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [via, setVia] = useState<'api' | 'mail' | 'local'>('local');

  const send = async () => {
    setBusy(true);
    setErr('');
    const payload = {
      product: IS_IG ? 'insta-tool' : 'threads-tool',
      version: browser.runtime.getManifest().version,
      stars,
      text: text.trim(),
      email: email.trim(),
      at: new Date().toISOString(),
    };
    try {
      if (FEEDBACK_API) {
        const res = await fetch(FEEDBACK_API, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ ...payload, _subject: `[${PRODUCT}] 의견 ${'★'.repeat(stars)}`, _replyto: payload.email || undefined }),
        });
        if (!res.ok) throw new Error('bad status');
        setVia('api');
      } else if (FEEDBACK_EMAIL) {
        const body = `별점: ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}\n\n${payload.text}\n\n답장 받을 메일: ${payload.email || '(없음)'}\n버전: ${payload.version}`;
        window.open(`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(`[${PRODUCT}] 의견 ${'★'.repeat(stars)}`)}&body=${encodeURIComponent(body)}`);
        setVia('mail');
      } else setVia('local');
      // 로컬에도 남겨 둔다 (전송 경로가 없어도 유실되지 않게)
      const prev = ((await browser.storage.local.get('feedback')).feedback as unknown[] | undefined) ?? [];
      await browser.storage.local.set({ feedback: [...prev.slice(-19), payload] });
      setStep(3);
    } catch {
      setErr('보내지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 3)
    return (
      <Card className="max-w-xl">
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <SuccessIcon size={48} active className="text-success" />
          <div className="text-lg font-semibold">{via === 'mail' ? '메일 앱이 열렸어요' : '고마워요. 전부 읽어요'}</div>
          <p className="text-sm text-muted-foreground">
            {via === 'mail'
              ? `내용이 채워져 있어요. 거기서 보내기만 누르면 ${FEEDBACK_EMAIL}로 도착해요.`
              : email.trim()
                ? '곧 메일로 답할게요.'
                : '답장이 필요하면 다음엔 메일 주소도 남겨 주세요.'}
          </p>
          {via === 'mail' && (
            <p className="text-xs text-muted-foreground">
              메일 앱이 안 열렸다면 {FEEDBACK_EMAIL}로 직접 보내 주세요.
            </p>
          )}
          <Button
            variant="outline"
            onClick={() => {
              setStep(1);
              setStars(0);
              setText('');
            }}
          >
            하나 더 보내기
          </Button>
        </CardContent>
      </Card>
    );

  return (
    <div className="max-w-xl space-y-6">
      <div className="text-xs text-muted-foreground">{step} / 2</div>

      {step === 1 && (
        <>
          <div className="text-xl font-semibold">{PRODUCT}, 쓸 만한가요?</div>
          <div className="flex gap-2" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                onClick={() => setStars(n)}
                onMouseEnter={() => setHover(n)}
                className={cn('flex h-16 w-24 items-center justify-center rounded-md border bg-card transition-colors', (hover || stars) >= n ? 'border-warning-border bg-warning-muted' : 'hover:bg-muted')}
                aria-label={`${n}점`}
              >
                <Star className={cn('size-7', (hover || stars) >= n ? 'fill-foreground text-foreground' : 'text-muted-foreground/40')} />
              </button>
            ))}
          </div>
          <Button onClick={() => setStep(2)} disabled={!stars}>
            다음
          </Button>
        </>
      )}

      {step === 2 && (
        <>
          <div className="text-xl font-semibold">{stars >= 4 ? '좋았던 점이나 더 바라는 게 있나요?' : '어디가 불편했는지 알려 주세요'}</div>
          <div className="space-y-1.5">
            <Label htmlFor="fb-text">의견</Label>
            <Textarea id="fb-text" className="h-36" placeholder="안 되는 것, 헷갈리는 것, 더 뽑고 싶은 데이터 뭐든지요" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fb-email">답장 받을 메일 (선택)</Label>
            <Input id="fb-email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <p className="text-xs text-muted-foreground">답장할 때만 써요. 다른 데는 안 보내요.</p>
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              이전
            </Button>
            <Button onClick={send} disabled={busy || !text.trim()}>
              <SendIcon size={16} active={busy} /> {busy ? '보내는 중...' : '의견 보내기'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
