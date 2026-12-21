import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Trash2 } from 'lucide-react';
import { getSettings, saveSettings } from '@/core/settings';
import { DEFAULT_SETTINGS, SPEEDS, speedOf, type Settings, type SpeedId } from '@/core/types';
import { clearAll, db } from '@/core/db';
import type { LicenseState } from '@/core/license';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmButton } from '@/components/confirm-button';
import { LoginCard } from '@/components/login-card';
import { Segmented } from '@/components/segmented';

const MAX_ROWS = [
  { value: '1000', label: '1,000' },
  { value: '5000', label: '5,000' },
  { value: '20000', label: '20,000' },
];

/** 컴포넌트 밖에 둬야 렌더마다 새 타입이 되지 않아 입력 중 포커스가 안 빠진다 */
const Field = ({ id, label, hint, children }: { id?: string; label: string; hint?: string; children: React.ReactNode }) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    {children}
  </div>
);

export function SettingsPage({ license, onLicenseChange }: { license: LicenseState; onLicenseChange: () => void }) {
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    getSettings().then(setS);
  }, []);

  // 바꾸면 바로 저장 (저장 버튼 없음)
  const set = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    void saveSettings(next).then(() => {
      setSaved(true);
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(false), 1500);
    });
  };

  const speed = speedOf(s);
  const speedHint = SPEEDS.find((x) => x.value === speed)?.hint ?? '직접 정한 간격이에요. 아래 "더 자세히"에서 바꿀 수 있어요.';

  // 저장 공간: 모은 행, 사진 사본, 브라우저가 알려 주는 사용량
  const usage = useLiveQuery(async () => ({ rows: await db.rows.count(), thumbs: await db.thumbs.count() }), []);
  const [bytes, setBytes] = useState<number | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setBytes(e.usage ?? null)).catch(() => {});
  }, [usage?.rows, usage?.thumbs]);

  return (
    <div className="max-w-xl space-y-6">
      <LoginCard license={license} onChange={onLicenseChange} />

      <section className="space-y-5 border-t pt-6">
        <div className="flex items-baseline justify-between">
          <div>
            <h2 className="text-base font-bold">수집</h2>
            <p className="text-sm text-muted-foreground">바꾸면 바로 저장돼요.</p>
          </div>
          <span className={`text-xs text-success transition-opacity ${saved ? 'opacity-100' : 'opacity-0'}`} aria-live="polite">
            저장했어요
          </span>
        </div>

        <Field label="속도" hint={speedHint}>
          <div>
            <Segmented<SpeedId> options={SPEEDS.map((x) => ({ value: x.value, label: x.label, hint: x.hint }))} value={speed} onChange={(v) => {
              const p = SPEEDS.find((x) => x.value === v)!;
              set({ scrollMinMs: p.min, scrollMaxMs: p.max });
            }} />
          </div>
        </Field>

        <Field label="한 번에 최대" hint="이만큼 모으면 알아서 멈춰요.">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented options={MAX_ROWS} value={MAX_ROWS.some((m) => Number(m.value) === s.maxRows) ? String(s.maxRows) : null} onChange={(v) => set({ maxRows: Number(v) })} />
            <Input type="number" aria-label="최대 행 수 직접 입력" min={10} className="w-28" value={s.maxRows} onChange={(e) => set({ maxRows: Number(e.target.value) || 100 })} />
            <span className="text-sm text-muted-foreground">행</span>
          </div>
        </Field>

        <details className="group rounded-lg border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-foreground/80">더 자세히</summary>
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field id="minMs" label="스크롤 간격 최소 (ms)">
                <Input id="minMs" type="number" min={300} value={s.scrollMinMs} onChange={(e) => set({ scrollMinMs: Number(e.target.value) || 700 })} />
              </Field>
              <Field id="maxMs" label="스크롤 간격 최대 (ms)">
                <Input id="maxMs" type="number" min={300} value={s.scrollMaxMs} onChange={(e) => set({ scrollMaxMs: Number(e.target.value) || 1500 })} />
              </Field>
            </div>
            <Field id="idle" label="멈추는 기준 (번)" hint="이만큼 스크롤해도 새 항목이 없으면 끝난 걸로 봐요.">
              <Input id="idle" type="number" min={2} className="w-28" value={s.idleRounds} onChange={(e) => set({ idleRounds: Number(e.target.value) || 8 })} />
            </Field>
          </div>
        </details>
      </section>

      <section className="space-y-3 border-t pt-6">
        <div>
          <h2 className="text-base font-bold">저장 공간</h2>
          <p className="text-sm text-muted-foreground">모은 데이터는 이 브라우저 안에만 있어요.</p>
        </div>
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border bg-border text-sm">
          {[
            ['모은 행', usage ? usage.rows.toLocaleString() : '—'],
            ['저장한 사진', usage ? `${usage.thumbs.toLocaleString()}장` : '—'],
            ['쓰는 용량', bytes != null ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : '—'],
          ].map(([k, v]) => (
            <div key={k} className="bg-card p-3">
              <div className="text-xs text-muted-foreground">{k}</div>
              <div className="mt-0.5 font-bold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3 border-t pt-6">
        <div>
          <h2 className="text-base font-bold text-danger">데이터 전부 지우기</h2>
          <p className="text-sm text-muted-foreground">모은 데이터, 저장한 사진, 감시 목록을 전부 지워요. 로그인과 이용권은 그대로예요. 지우면 되돌릴 수 없어요.</p>
        </div>
        <ConfirmButton
          variant="outline"
          className="text-danger hover:text-danger"
          title="모든 데이터를 지울까요?"
          description="지우면 되돌릴 수 없어요. 로그인과 이용권은 남아요."
          confirmLabel="전부 지우기"
          destructive
          onConfirm={clearAll}
        >
          <Trash2 /> 전부 지우기
        </ConfirmButton>
      </section>
    </div>
  );
}
