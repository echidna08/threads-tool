import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { browser } from 'wxt/browser';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ExternalLink, Eye, Trash2 } from 'lucide-react';
import { db, deleteJob } from '@/core/db';
import { findSiteTab } from '@/core/control';
import { downloadBlob, safeFilename, stamp, toCsv, toJson, toXlsxBlob } from '@/core/export';
import type { ToContent } from '@/core/messages';
import { IS_IG } from '@/core/platform';
import { FREE_EXPORT_LIMIT, KIND_META, VIEW_FILL_LIMIT, type Job, type Row } from '@/core/types';
import type { LicenseState } from '@/core/license';
import { showValue } from '@/core/time';
import { THUMB_KEY, activeConditionCount, applyConditions, columnsFromFields, searchableKeys, useFields } from '@/core/fields';
import { mediaThumbKey } from '@/core/thumbs';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmButton } from '@/components/confirm-button';
import { DownloadDoneIcon, LockUnlockIcon, SuccessIcon } from '@/components/ui/animated-state-icons';
import { cn } from '@/lib/utils';
import { JobAvatar, jobTitle, shortDate } from './shared';

const STATUS: Record<Job['status'], { label: string; cls: string }> = {
  running: { label: '모으는 중', cls: 'bg-warning-muted text-warning' },
  done: { label: '완료', cls: 'bg-success-muted text-success' },
  stopped: { label: '멈춤', cls: 'bg-muted text-muted-foreground' },
  error: { label: '문제 생김', cls: 'bg-danger-muted text-danger' },
};

/** 숫자 열은 오른쪽 정렬 (빈 칸이 섞여 있어도 머리줄과 맞게 키 이름으로 판단) */
const isNumCol = (k: string) => /_count$|^count$|width|height|^duration$/.test(k);
/** 소개글·본문은 사업자가 제일 많이 읽는 칸 → 넓게, 두 줄까지. 이름 같은 칸은 좁게 잘라 자리를 내준다 */
const isLongCol = (k: string) => k === 'biography' || k === 'text' || k === 'link_title';
const colCls = (k: string) =>
  isLongCol(k) ? 'min-w-[260px] max-w-[420px] whitespace-normal' : k === 'full_name' ? 'max-w-[160px] truncate' : 'max-w-[220px] truncate';

type Sort = { key: string; dir: 'asc' | 'desc' } | null;

/** 정렬용 값: 숫자(숫자 모양 글자 포함)는 숫자로, 예/아니오는 1/0, 나머지는 글자. 빈 칸은 null → 방향과 상관없이 맨 뒤 */
const sortVal = (v: unknown): number | string | null => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = String(v);
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s;
};

const sortWord = (s: NonNullable<Sort>) =>
  s.key === 'taken_at' ? (s.dir === 'desc' ? '최신순' : '오래된 순') : isNumCol(s.key) ? (s.dir === 'desc' ? '많은 순' : '적은 순') : s.dir === 'asc' ? '가나다순' : '역순';

function sortRows(rows: Row[], sort: Sort): Row[] {
  if (!sort) return rows;
  const m = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortVal(a.data[sort.key]);
    const y = sortVal(b.data[sort.key]);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * m;
    return String(x).localeCompare(String(y), 'ko') * m;
  });
}

const StatusBadge = ({ s }: { s: Job['status'] }) => (
  <Badge className={cn('gap-1.5 border-transparent', STATUS[s].cls)}>
    {(s === 'running' || s === 'done') && <SuccessIcon size={12} active={s === 'done'} />}
    {STATUS[s].label}
  </Badge>
);

export function DataPage({ sub, license }: { sub: string; license: LicenseState }) {
  const id = Number(sub.replace(/^\//, '').split('?')[0]) || null;
  return id ? <JobDetail id={id} license={license} /> : <JobList />;
}

function JobList() {
  const jobs = useLiveQuery(() => db.jobs.orderBy('createdAt').reverse().toArray(), []);
  if (!jobs) return null;
  if (!jobs.length)
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        <div>
          아직 모은 데이터가 없어요.{' '}
          <a href="#/collectors" className="underline underline-offset-4">
            수집기에서 시작해 볼까요?
          </a>
        </div>
      </Card>
    );
  return (
    <Card className="gap-0 divide-y py-0">
      {jobs.map((j) => (
        // 행 전체가 열기. 삭제만 따로 작게
        <div key={j.id} className="group relative flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/50">
          <JobAvatar job={j} />
          <div className="min-w-0 flex-1">
            <a href={`#/data/${j.id}`} className="font-medium after:absolute after:inset-0">
              {jobTitle(j)}
            </a>
            <div className="truncate text-xs text-muted-foreground">
              {shortDate(j.createdAt)}
              {j.keyword ? ` · 키워드 "${j.keyword}"` : ''}
              {j.note ? ` · ${j.note}` : ''}
            </div>
          </div>
          <StatusBadge s={j.status} />
          <span className="w-20 text-right font-medium tabular-nums">{j.count.toLocaleString()}행</span>
          <ConfirmButton
            size="icon"
            variant="ghost"
            className="relative z-10 size-8 text-muted-foreground hover:bg-danger-muted hover:text-danger"
            aria-label="삭제"
            title={`"${j.label}"을 삭제할까요?`}
            description="삭제하면 되돌릴 수 없어요."
            confirmLabel="삭제"
            destructive
            onConfirm={() => deleteJob(j.id!)}
          >
            <Trash2 />
          </ConfirmButton>
        </div>
      ))}
    </Card>
  );
}

function JobDetail({ id, license }: { id: number; license: LicenseState }) {
  const job = useLiveQuery(() => db.jobs.get(id), [id]);
  const rows = useLiveQuery(() => db.rows.where('jobId').equals(id).toArray(), [id]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [justDone, setJustDone] = useState<'csv' | 'json' | 'xlsx' | null>(null);
  const [sort, setSort] = useState<Sort>(null);

  const kind = job?.kind ?? 'posts';
  const rowType = KIND_META[kind].rowType;
  const fields = useFields(kind);
  const columns = columnsFromFields(fields);
  const condCount = activeConditionCount(fields);
  const keys = searchableKeys(rowType);

  const filtered = useMemo(() => {
    if (!rows) return [] as Row[];
    const base = applyConditions(rows, fields);
    const terms = q
      .split(/[,\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const found = terms.length
      ? base.filter((r) => {
          const hay = keys.map((k) => String(r.data[k] ?? '')).join(' ').toLowerCase();
          return terms.some((t) => hay.includes(t));
        })
      : base;
    return sortRows(found, sort);
  }, [rows, q, keys, fields, sort]);

  // 한 계정의 글만 있으면 작성자 칸은 전부 같은 값 → 표에서는 빼고 본문에 자리를 준다 (내보내는 파일엔 그대로)
  const oneAuthor = useMemo(
    () => rowType === 'post' && (rows?.length ?? 0) > 1 && rows!.every((r) => r.data.username === rows![0].data.username),
    [rows, rowType],
  );
  const tableCols = oneAuthor ? columns.filter((c) => c.key !== 'username' && c.key !== 'full_name') : columns;

  // 머리줄 클릭: 숫자 칸은 큰 순 → 작은 순 → 원래대로, 글자 칸은 가나다 → 역순 → 원래대로
  const toggleSort = (key: string) =>
    key !== THUMB_KEY &&
    setSort((cur) => {
      const first = isNumCol(key) || key === 'taken_at' ? 'desc' : 'asc';
      if (cur?.key !== key) return { key, dir: first };
      if (cur.dir === first) return { key, dir: first === 'desc' ? 'asc' : 'desc' };
      return null;
    });

  // 표에 보이는 행(최대 500)의 저장된 사진
  const shown = useMemo(() => filtered.slice(0, 500), [filtered]);
  const faceMap = useLiveQuery(async () => {
    const ids = [...new Set(shown.map((r) => String(r.data.username ?? '')).filter(Boolean))];
    const th = await db.thumbs.bulkGet(ids);
    return new Map(ids.map((u, i) => [u, th[i]?.d] as const));
  }, [shown]);
  // 게시물 썸네일 (인스타): 썸네일 칸이 켜져 있을 때만
  const hasThumbCol = columns.some((c) => c.key === THUMB_KEY);
  const thumbMap = useLiveQuery(async () => {
    if (!hasThumbCol) return new Map<string, string | undefined>();
    const ids = [...new Set(shown.map((r) => String(r.data.pk ?? '')).filter(Boolean))];
    const th = await db.thumbs.bulkGet(ids.map(mediaThumbKey));
    return new Map(ids.map((pk, i) => [pk, th[i]?.d] as const));
  }, [shown, hasThumbCol]);

  const isPro = license.plan === 'pro';
  // 무료: 행은 전부 내보내되 FREE_EXPORT_LIMIT 다음부터는 값을 #로 가린다 (CSV만 열려 있다)
  const exportRows = filtered;
  const maskFrom = isPro ? undefined : FREE_EXPORT_LIMIT;

  const doExport = async (fmt: 'csv' | 'json' | 'xlsx') => {
    if (!job) return;
    setBusy(true);
    try {
      const base = `${safeFilename(job.label)}_${stamp()}`;
      if (fmt === 'csv') downloadBlob(new Blob([toCsv(exportRows, columns, maskFrom)], { type: 'text/csv;charset=utf-8' }), `${base}.csv`);
      else if (fmt === 'json') downloadBlob(new Blob([toJson(exportRows, columns)], { type: 'application/json' }), `${base}.json`);
      else {
        // 썸네일 칸이 켜져 있으면 내보낼 행 전부의 사본을 꺼내 그림으로 넣는다
        let thumbOf: ((r: Row) => string | undefined) | undefined;
        if (hasThumbCol) {
          const pks = exportRows.map((r) => String(r.data.pk ?? ''));
          const th = await db.thumbs.bulkGet(pks.map(mediaThumbKey));
          const map = new Map(pks.map((pk, i) => [pk, th[i]?.d] as const));
          thumbOf = (r) => map.get(String(r.data.pk ?? ''));
        }
        downloadBlob(await toXlsxBlob(exportRows, columns, KIND_META[job.kind].label, thumbOf), `${base}.xlsx`);
      }
      // CSV·JSON 엔 그림이 못 들어간다: 썸네일이 왜 없는지 바로 알 수 있게
      const noPics = hasThumbCol && fmt !== 'xlsx' ? ` ${fmt.toUpperCase()}엔 썸네일 사진이 빠져요. 사진은 엑셀로 받아 주세요.` : '';
      if (!isPro && filtered.length > FREE_EXPORT_LIMIT) {
        setNotice(`${filtered.length.toLocaleString()}행을 내보냈어요. 무료 플랜이라 ${FREE_EXPORT_LIMIT + 1}행부터 ${(filtered.length - FREE_EXPORT_LIMIT).toLocaleString()}행은 #로 가려져 있어요. 업그레이드하면 전부 보여요.${noPics}`);
      } else {
        setNotice(`${exportRows.length.toLocaleString()}행을 내보냈어요.${noPics}`);
      }
      setJustDone(fmt);
      setTimeout(() => setJustDone(null), 1800);
    } finally {
      setBusy(false);
    }
  };

  // 스레드 조회수 채우기: 목록 응답엔 조회수가 없어, 표 순서대로 위에서부터 글 페이지를 하나씩 받아 채운다
  const canFillViews = !IS_IG && rowType === 'post' && kind !== 'quotes';
  const fillLimit = isPro ? VIEW_FILL_LIMIT.pro : VIEW_FILL_LIMIT.free;
  const [fill, setFill] = useState<{ done: number; total: number } | null>(null);
  const stopFill = useRef(false);
  /** 확인했지만 조회수가 안 나온 글 (다시 눌렀을 때 같은 글에서 맴돌지 않게) */
  const noViews = useRef(new Set<number>());
  useEffect(() => () => void (stopFill.current = true), []);

  const fillViews = async () => {
    const targets = filtered.filter((r) => r.data.play_count == null && r.data.url && !noViews.current.has(r.id!)).slice(0, fillLimit);
    if (!targets.length) return setNotice('조회수를 채울 글이 없어요. 지금 보이는 글은 이미 다 확인했어요.');
    const tab = await findSiteTab(false);
    if (!tab?.id) return setNotice('스레드 탭이 열려 있어야 조회수를 받아 올 수 있어요. 스레드를 연 뒤 다시 눌러 주세요.');
    stopFill.current = false;
    setNotice('');
    setFill({ done: 0, total: targets.length });
    let got = 0;
    let fails = 0;
    for (let i = 0; i < targets.length && !stopFill.current; i++) {
      const r = targets[i];
      const res = (await browser.tabs
        .sendMessage(tab.id, { type: 'kx:post-views', url: String(r.data.url), pk: String(r.data.pk ?? '') || undefined } satisfies ToContent)
        .catch(() => null)) as { ok: boolean; views: number | null } | null;
      if (res?.ok) {
        fails = 0;
        if (typeof res.views === 'number') {
          const views = res.views;
          await db.rows.where('id').equals(r.id!).modify((row) => void (row.data.play_count = views));
          got++;
        } else noViews.current.add(r.id!);
      } else if (++fails >= 3) break; // 연달아 실패: 스레드가 막았거나 탭이 준비되지 않음
      setFill({ done: i + 1, total: targets.length });
      // 사람이 글을 여는 속도로 (계정 보호)
      if (i < targets.length - 1) await new Promise((res) => setTimeout(res, 2000 + Math.random() * 2000));
    }
    setFill(null);
    const left = filtered.filter((r) => r.data.play_count == null && r.data.url && !noViews.current.has(r.id!)).length - got;
    setNotice(
      fails >= 3
        ? `조회수를 ${got}개 채우고 멈췄어요. 스레드 탭을 새로고침한 뒤 잠시 있다가 다시 눌러 주세요.`
        : `조회수를 ${got}개 채웠어요.${left > 0 ? ` 남은 글 ${left.toLocaleString()}개는 다시 누르면 이어서 채워요.` : ''}${!isPro && left > 0 ? ` 유료 플랜은 한 번에 ${VIEW_FILL_LIMIT.pro}개씩 채워요.` : ''}`,
    );
  };

  if (!job) return <div className="text-sm text-muted-foreground">이 작업을 찾지 못했어요. 삭제됐을 수 있어요.</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <a href="#/data">
            <ArrowLeft /> 저장된 데이터
          </a>
        </Button>
        <JobAvatar job={job} size={32} />
        <h1 className="text-xl font-extrabold tracking-tight">{jobTitle(job)}</h1>
        <StatusBadge s={job.status} />
        <span className="text-sm text-muted-foreground">
          {job.count.toLocaleString()}행 · {shortDate(job.createdAt)}
        </span>
        <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground" asChild>
          <a href={job.sourceUrl} target="_blank" rel="noreferrer">
            원본 보기 <ExternalLink />
          </a>
        </Button>
      </div>

      {/* 도구 줄: 카드 없이 한 줄 */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-sm"
          placeholder={rowType === 'user' ? '소개글·이름에서 찾기 (예: 공구, 쇼핑몰)' : '본문에서 찾기 (쉼표로 여러 개)'}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="text-sm text-muted-foreground">
          {filtered.length.toLocaleString()} / {(rows?.length ?? 0).toLocaleString()}행
        </span>
        {condCount > 0 && (
          <a href="#/fields" className="text-xs text-warning underline underline-offset-4">
            조건 {condCount}개 적용 중
          </a>
        )}
        <a href="#/fields" className="text-xs text-muted-foreground underline underline-offset-4">
          열 설정
        </a>
        {sort && (
          <button type="button" onClick={() => setSort(null)} className="text-xs text-muted-foreground underline underline-offset-4">
            {columns.find((c) => c.key === sort.key)?.label ?? sort.key} {sortWord(sort)} · 원래 순서로
          </button>
        )}
        {canFillViews &&
          (fill ? (
            <Button variant="ghost" size="sm" onClick={() => (stopFill.current = true)}>
              <Eye /> 조회수 {fill.done}/{fill.total} · 멈추기
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              disabled={!filtered.length}
              title={`지금 표 순서대로 위에서 ${fillLimit}개 글의 조회수를 받아 와요. 글 하나에 2~4초 걸려요`}
              onClick={fillViews}
            >
              <Eye /> 조회수 채우기
            </Button>
          ))}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={busy || !filtered.length} title={hasThumbCol ? 'CSV엔 썸네일 사진이 빠져요' : ''} onClick={() => doExport('csv')}>
            <DownloadDoneIcon size={16} active={justDone === 'csv'} /> {busy ? '만드는 중...' : 'CSV'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !filtered.length || !isPro}
            title={isPro ? (hasThumbCol ? '썸네일 사진이 칸 안에 들어가요' : '') : '유료 플랜에서 열려요'}
            onClick={() => doExport('xlsx')}
          >
            {isPro ? <DownloadDoneIcon size={16} active={justDone === 'xlsx'} /> : <LockUnlockIcon size={16} active={false} />} 엑셀
          </Button>
          <Button variant="outline" size="sm" disabled={busy || !filtered.length || !isPro} title={isPro ? '' : '유료 플랜에서 열려요'} onClick={() => doExport('json')}>
            {isPro ? <DownloadDoneIcon size={16} active={justDone === 'json'} /> : <LockUnlockIcon size={16} active={false} />} JSON
          </Button>
        </div>
      </div>

      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {/* 높이를 화면에 맞춰 표 안에서 스크롤 → 머리줄이 붙어 있고 가로 스크롤바도 바로 보인다 */}
      <Card className="max-h-[calc(100vh-13.5rem)] min-h-64 gap-0 overflow-auto py-0">
        <Table className="text-xs">
          <TableHeader className="sticky top-0 z-10 bg-muted shadow-[inset_0_-1px_0_var(--border)]">
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              {tableCols.map((c) => (
                <TableHead key={c.key} className={cn('whitespace-nowrap', isNumCol(c.key) && 'text-right')} aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button
                    type="button"
                    onClick={() => toggleSort(c.key)}
                    title="눌러서 정렬"
                    className={cn('group/sort inline-flex items-center gap-1 hover:text-foreground', isNumCol(c.key) && 'flex-row-reverse', sort?.key === c.key && 'text-foreground')}
                  >
                    {c.label}
                    {sort?.key === c.key ? (
                      sort.dir === 'desc' ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />
                    ) : (
                      <ArrowUpDown className="size-3.5 opacity-30 transition-opacity group-hover/sort:opacity-70" />
                    )}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r, i) => (
              <Fragment key={r.id}>
              {/* 무료 경계: 왜 아래 행이 흐린지 그 자리에서 알려 준다 */}
              {!isPro && i === FREE_EXPORT_LIMIT && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={tableCols.length + 1} className="bg-muted/60 py-2">
                    <span className="sticky left-3 inline-flex items-center gap-2 text-muted-foreground">
                      <LockUnlockIcon size={14} active={false} />
                      여기부터 {(filtered.length - FREE_EXPORT_LIMIT).toLocaleString()}행은 무료 CSV에서 #로 가려져요.
                      {hasThumbCol && ' 썸네일 사진은 엑셀 파일에만 들어가요.'}
                      <a href="#/pricing" className="font-medium text-foreground underline underline-offset-4">
                        전부 내보내기
                      </a>
                    </span>
                  </TableCell>
                </TableRow>
              )}
              <TableRow className={cn(!isPro && i >= FREE_EXPORT_LIMIT && 'text-muted-foreground/60')}>
                <TableCell className="tabular-nums text-muted-foreground">{i + 1}</TableCell>
                {tableCols.map((c) => {
                  const v = showValue(c.key, r.data[c.key]);
                  const s = v == null ? '' : typeof v === 'boolean' ? (v ? 'Y' : 'N') : typeof v === 'number' ? v.toLocaleString() : String(v);
                  const isUrl = /^(https?:\/\/|data:image\/)/.test(s);
                  return (
                    <TableCell key={c.key} className={cn(colCls(c.key), (isNumCol(c.key) || typeof v === 'number') && 'text-right tabular-nums')} title={s}>
                      {c.key === THUMB_KEY ? (
                        thumbMap?.get(String(r.data.pk ?? '')) ? (
                          <a href={String(r.data.url ?? '')} target="_blank" rel="noreferrer" className="block w-10">
                            <img src={thumbMap.get(String(r.data.pk ?? ''))} alt="" className="max-h-16 w-10 rounded-sm object-cover" />
                          </a>
                        ) : (
                          <span className="block h-12 w-10 rounded-sm bg-muted" />
                        )
                      ) : s === '' ? (
                        <span className="text-muted-foreground/40">—</span>
                      ) : v === 0 ? (
                        <span className="text-muted-foreground/50">0</span>
                      ) : c.key === 'username' ? (
                        <span className="flex items-center gap-2">
                          <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-2xs font-bold uppercase text-muted-foreground">
                            {faceMap?.get(s) ? <img src={faceMap.get(s)} alt="" className="size-full object-cover" /> : s.replace(/[^a-z0-9]/gi, '').charAt(0)}
                          </span>
                          <span className="truncate font-medium">{s}</span>
                        </span>
                      ) : isUrl ? (
                        <a href={s} target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-2">
                          {/pic|image|video/.test(c.key) ? (c.key.includes('video') ? '영상' : '사진') : '링크'}
                        </a>
                      ) : isLongCol(c.key) ? (
                        <span className="line-clamp-2">{s}</span>
                      ) : (
                        s
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
              </Fragment>
            ))}
          </TableBody>
        </Table>
        {filtered.length > 500 && <div className="px-3 py-2 text-xs text-muted-foreground">여기선 500행까지만 보여요. 내보내기에는 전부 들어가요.</div>}
      </Card>
    </div>
  );
}
