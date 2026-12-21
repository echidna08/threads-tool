import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/core/db';
import { Download, Save } from 'lucide-react';
import { LEAD_PRESETS, leadScore, type Lead } from '@/core/analysis';
import { FREE_EXPORT_LIMIT, type Row } from '@/core/types';
import type { LicenseState } from '@/core/license';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { FaceWall, sortFaces, type Face } from '@/components/face-wall';
import { exportCsv, fmt, JobPicker, saveAsJob, useJobsOf, useRows } from './shared';

const COLUMNS = [
  { key: 'lead_score', label: '리드 점수' },
  { key: 'lead_tags', label: '태그' },
  { key: 'username', label: '사용자명' },
  { key: 'full_name', label: '이름' },
  { key: 'follower_count', label: '팔로워 수' },
  { key: 'biography', label: '소개글' },
  { key: 'bio_links', label: '소개 링크' },
  { key: 'url', label: '프로필 링크' },
];

/** 태그는 회색 칩이 기본. 돈 되는 신호(셀러·연락처)만 진하게 강조 */
const TAG_CLS: Record<string, string> = {
  셀러: 'bg-foreground text-background',
  연락처: 'bg-foreground text-background',
  마케팅: 'bg-muted text-foreground',
  인플루언서: 'bg-muted text-foreground',
  인증: 'bg-muted text-foreground',
  링크: 'bg-muted text-muted-foreground',
};

export function LeadsPage({ license }: { license: LicenseState }) {
  const jobs = useJobsOf('user');
  const [jobId, setJobId] = useState<number | null>(null);
  const rows = useRows(jobId);
  const [preset, setPreset] = useState('all');
  const [saved, setSaved] = useState<number | null>(null);
  const isPro = license.plan === 'pro';

  const scored = useMemo(() => {
    const p = LEAD_PRESETS.find((x) => x.id === preset) ?? LEAD_PRESETS[0];
    return (rows ?? [])
      .map((r) => ({ r, lead: leadScore(r.data) }))
      .filter(({ r, lead }) => p.test(lead, r.data))
      .sort((a, b) => b.lead.score - a.lead.score || Number(b.r.data.follower_count ?? 0) - Number(a.r.data.follower_count ?? 0));
  }, [rows, preset]);

  const counts = useMemo(() => {
    const all = (rows ?? []).map((r) => ({ r, lead: leadScore(r.data) }));
    return Object.fromEntries(LEAD_PRESETS.map((p) => [p.id, all.filter(({ r, lead }) => p.test(lead, r.data)).length]));
  }, [rows]);

  // 얼굴 벽: 목록 앞쪽 사람들. 'all'이면 셀러만 칠하고, 필터를 고르면 맞는 사람만 남긴다
  const wall = useMemo(() => {
    const p = LEAD_PRESETS.find((x) => x.id === preset) ?? LEAD_PRESETS[0];
    const seen = new Set<string>();
    const out: Face[] = [];
    for (const r of rows ?? []) {
      const u = String(r.data.username ?? '');
      if (!u || seen.has(u)) continue;
      seen.add(u);
      const lead = leadScore(r.data);
      const match = preset === 'all' ? lead.tags.includes('셀러') : p.test(lead, r.data);
      out.push({ id: u, image: String(r.data.profile_pic_url ?? '') || undefined, lead: match, dim: preset !== 'all' && !match });
      if (out.length >= 400) break;
    }
    return out;
  }, [rows, preset]);
  // 저장해 둔 작은 사진으로 바꿔 끼우기 (원래 주소는 며칠 뒤 만료)
  const wallThumbs = useLiveQuery(() => db.thumbs.bulkGet(wall.map((f) => f.id)), [wall]);
  // 필터를 고르면 맞는 사람 먼저, 그 안에선 진짜 사진 먼저 (보이는 두 줄에 결과가 먼저 보이게)
  const wallFaces = useMemo(
    () => sortFaces(wall.map((f, i) => (wallThumbs?.[i] ? { ...f, image: wallThumbs[i]!.d } : f)), preset !== 'all' ? (f) => f.lead : undefined).slice(0, 120),
    [wall, wallThumbs, preset],
  );

  const withScore = (x: { r: Row; lead: Lead }): Row => ({ ...x.r, data: { ...x.r.data, lead_score: x.lead.score, lead_tags: x.lead.tags.join(' ') } });
  const job = jobs.find((j) => j.id === jobId);
  const presetLabel = LEAD_PRESETS.find((x) => x.id === preset)?.label ?? '';

  const doExport = () => {
    const list = scored.map(withScore);
    exportCsv(`${job?.label ?? '리드'}_${presetLabel}`, list, COLUMNS, isPro ? undefined : FREE_EXPORT_LIMIT);
  };
  const doSave = async () => {
    const id = await saveAsJob(`${job?.label ?? ''} 리드 · ${presetLabel}`, 'search_users', scored.map(withScore), '리드 찾기에서 만든 목록');
    setSaved(id);
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3 border-b pb-6">
        <div>
          <h2 className="text-base font-bold">어느 목록에서 찾을까요?</h2>
          <p className="text-sm text-muted-foreground">팔로워, 팔로잉, 검색 계정, 좋아요한 사람 목록 전부 돼요. 소개글·팔로워 수·링크·연락처를 보고 점수를 매겨요.</p>
        </div>
        {jobs.length ? (
          <JobPicker jobs={jobs} value={jobId} onChange={setJobId} className="max-w-xl" />
        ) : (
          <p className="text-sm text-muted-foreground">
            아직 계정 목록이 없어요.{' '}
            <a href="#/collectors" className="underline underline-offset-4">
              팔로워부터 모아 볼까요?
            </a>
          </p>
        )}
      </section>

      {jobId && rows && (
        <>
          <div className="flex items-center gap-6 rounded-xl border bg-card p-4">
            <div className="shrink-0">
              <div className="text-xs text-muted-foreground">{preset === 'all' ? '전체' : presetLabel}</div>
              <div className="text-3xl font-extrabold tracking-tight tabular-nums">
                <span className="mark">{fmt(scored.length)}</span>
                <span className="ml-0.5 text-base font-bold">명</span>
              </div>
            </div>
            <FaceWall faces={wallFaces} className="h-[78px] flex-1 [mask-image:linear-gradient(to_right,black_80%,transparent)]" />
          </div>

          <div className="flex flex-wrap gap-2">
            {LEAD_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPreset(p.id)}
                title={p.hint}
                className={cn('rounded-md border px-3 py-1.5 text-sm transition-colors', preset === p.id ? 'border-foreground bg-foreground text-background' : 'bg-card hover:bg-muted')}
              >
                {p.label} <span className={cn('ml-1 tabular-nums', preset === p.id ? 'text-background/70' : 'text-muted-foreground')}>{fmt(counts[p.id] ?? 0)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{LEAD_PRESETS.find((x) => x.id === preset)?.hint}</p>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              {fmt(scored.length)}명 / 전체 {fmt(rows.length)}명
            </span>
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm" onClick={doSave} disabled={!scored.length}>
                <Save /> 목록으로 저장
              </Button>
              <Button size="sm" onClick={doExport} disabled={!scored.length}>
                <Download /> CSV{!isPro && ` (${FREE_EXPORT_LIMIT}행까지 보임)`}
              </Button>
            </div>
          </div>
          {saved && (
            <p className="text-sm text-success">
              저장했어요.{' '}
              <a href={`#/data/${saved}`} className="underline underline-offset-4">
                저장된 데이터에서 열기
              </a>
            </p>
          )}

          <Card className="max-h-[calc(100vh-14rem)] min-h-64 gap-0 overflow-auto py-0">
            <Table className="text-xs">
              <TableHeader className="sticky top-0 z-10 bg-muted shadow-[inset_0_-1px_0_var(--border)]">
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>점수</TableHead>
                  <TableHead>태그</TableHead>
                  <TableHead>계정</TableHead>
                  <TableHead className="text-right">팔로워</TableHead>
                  <TableHead>소개글</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scored.slice(0, 300).map(({ r, lead }, i) => (
                  <TableRow key={r.id} className={cn(!isPro && i >= FREE_EXPORT_LIMIT && 'text-muted-foreground/60')}>
                    <TableCell className="tabular-nums text-muted-foreground">{i + 1}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                          <div className="h-full bg-foreground" style={{ width: `${lead.score * 10}%` }} />
                        </div>
                        <span className="tabular-nums">{lead.score}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {/* 태그가 많아도 행 높이가 늘지 않게 한 줄, 3개까지 + 나머지 수 */}
                      <div className="flex gap-1 whitespace-nowrap" title={lead.tags.join(', ')}>
                        {lead.tags.slice(0, 3).map((t) => (
                          <Badge key={t} className={cn('border-transparent text-2xs', TAG_CLS[t])}>
                            {t}
                          </Badge>
                        ))}
                        {lead.tags.length > 3 && <span className="text-2xs text-muted-foreground">+{lead.tags.length - 3}</span>}
                      </div>
                    </TableCell>
                    {/* 계정은 두 줄(아이디 / 이름)로 좁게 → 소개글 자리 확보 */}
                    <TableCell className="max-w-[180px]">
                      <a href={String(r.data.url)} target="_blank" rel="noreferrer" className="block truncate font-medium hover:underline">
                        @{String(r.data.username)}
                      </a>
                      {r.data.full_name ? <div className="truncate text-muted-foreground">{String(r.data.full_name)}</div> : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.data.follower_count != null ? fmt(Number(r.data.follower_count)) : '—'}</TableCell>
                    <TableCell className="min-w-[260px] max-w-[420px] whitespace-normal" title={String(r.data.biography ?? '')}>
                      <span className="line-clamp-2">{String(r.data.biography ?? '')}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {scored.length > 300 && <div className="px-3 py-2 text-xs text-muted-foreground">여기선 300명까지만 보여요. 저장·내보내기엔 전부 들어가요.</div>}
          </Card>
          <p className="text-xs text-muted-foreground">
            팔로워 수·소개글이 비어 있는 행이 많으면 목록 창에서 모은 데이터예요. URL 묶음 열기에서 "계정 정보"로 한 번 더 돌리면 소개글과 팔로워 수가 채워져 점수가 정확해져요.
          </p>
        </>
      )}
    </div>
  );
}
