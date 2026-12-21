/** 분석 페이지들이 같이 쓰는 작은 조각들 */
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { KIND_ICON } from '@/components/kind-icon';
import { cn } from '@/lib/utils';
import { db } from '@/core/db';
import { PLATFORM } from '@/core/platform';
import { KIND_META, type Job, type JobKind, type Row, type RowType } from '@/core/types';
import { downloadBlob, safeFilename, stamp, toCsv, type Column } from '@/core/export';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function useJobsOf(rowType: RowType | 'any', kinds?: JobKind[]) {
  return (
    useLiveQuery(async () => {
      const all = await db.jobs.orderBy('createdAt').reverse().toArray();
      return all.filter((j) => j.count > 0 && (rowType === 'any' || KIND_META[j.kind].rowType === rowType) && (!kinds || kinds.includes(j.kind)));
    }, [rowType, kinds?.join(',')]) ?? []
  );
}

export function useRows(jobId: number | null): Row[] | undefined {
  return useLiveQuery(() => (jobId ? db.rows.where('jobId').equals(jobId).toArray() : Promise.resolve([] as Row[])), [jobId]);
}

export function JobPicker({ jobs, value, onChange, placeholder = '저장된 데이터 고르기', className }: { jobs: Job[]; value: number | null; onChange: (id: number) => void; placeholder?: string; className?: string }) {
  return (
    <Select value={value ? String(value) : undefined} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger className={className ?? 'w-full'}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {jobs.map((j) => (
          <SelectItem key={j.id} value={String(j.id)}>
            {jobTitle(j)} · {j.count.toLocaleString()}행
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** 분석 결과를 새 작업으로 저장 (저장된 데이터에서 다시 열고 내보낼 수 있게) */
export async function saveAsJob(label: string, kind: JobKind, rows: Row[], note?: string): Promise<number> {
  const jobId = (await db.jobs.add({
    platform: PLATFORM,
    kind,
    label,
    sourceUrl: '',
    status: 'done',
    count: rows.length,
    createdAt: Date.now(),
    finishedAt: Date.now(),
    note: note ?? '분석에서 만든 목록',
  } as Job)) as number;
  await db.rows.bulkAdd(rows.map((r) => ({ jobId, key: r.key, data: r.data })));
  return jobId;
}

export function exportCsv(label: string, rows: Row[], columns: Column[], maskFrom?: number) {
  downloadBlob(new Blob([toCsv(rows, columns, maskFrom)], { type: 'text/csv;charset=utf-8' }), `${safeFilename(label)}_${stamp()}.csv`);
}

export const fmt = (v: number, digits = 0) => v.toLocaleString('ko-KR', { maximumFractionDigits: digits });

/** 작업 이름. 이름에 종류("팔로워" 등)가 이미 들어 있으면 종류를 또 붙이지 않는다 */
export const jobTitle = (j: Job) => (j.label.includes(KIND_META[j.kind].label) ? j.label : `${j.label} · ${KIND_META[j.kind].label}`);

/** 10월 7일 오후 12:43 (초·연도 없이) */
export const shortDate = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** 작업 이름 속 계정 아이디 ("@choi.openai 팔로워" → choi.openai) */
export const jobHandle = (j: Job) => j.label.match(/@([\w.]+)/)?.[1] ?? null;

/**
 * 누구 명단인지 보여 주는 동그라미.
 * 시작할 때 저장한 프로필 사진 → (게시물 작업이면) 그 계정 글에 붙은 사진 → 아이디 첫 글자 → 계정이 없는 작업(피드·검색)은 종류 아이콘.
 */
export function JobAvatar({ job, size = 36, className }: { job: Job; size?: number; className?: string }) {
  const handle = jobHandle(job);
  const thumb = useLiveQuery(() => (handle ? db.thumbs.get(handle) : undefined), [handle]);
  const fromRows = useLiveQuery(async () => {
    if (job.avatar || !handle || KIND_META[job.kind].rowType !== 'post') return null;
    const r = await db.rows.where('jobId').equals(job.id!).filter((x) => String(x.data.username ?? '') === handle).first();
    return (r?.data.profile_pic_url as string | undefined) || null;
  }, [job.id, job.avatar, handle]);
  const [broken, setBroken] = useState<string | null>(null);
  const src = thumb?.d || job.avatar || fromRows || undefined;
  const box = cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground', className);
  const style = { width: size, height: size };

  if (!handle) {
    const Icon = KIND_ICON[job.kind];
    return (
      <span className={box} style={style}>
        <Icon style={{ width: size * 0.45, height: size * 0.45 }} strokeWidth={1.75} />
      </span>
    );
  }
  if (src && broken !== src) {
    return (
      <span className={box} style={style}>
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(src)} className="size-full object-cover" />
      </span>
    );
  }
  return (
    <span className={cn(box, 'font-bold uppercase text-foreground/70')} style={{ ...style, fontSize: size * 0.4 }}>
      {handle.replace(/[^a-z0-9]/gi, '').charAt(0) || '@'}
    </span>
  );
}
