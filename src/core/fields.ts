/**
 * 사용자 지정 필드: 수집 종류별로 어떤 열을, 어떤 이름과 순서로, 어떤 조건으로 내보낼지.
 * chrome.storage.local 의 `fields` 키에 JobKind 별로 저장. 없으면 rowType 기본값.
 */
import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { Column } from './export';
import { KIND_META, type JobKind, type Row, type RowType } from './types';
import { IS_IG } from './platform';

export type CondOp = 'contains' | 'not_contains' | 'equals' | 'not_empty' | 'gte' | 'lte';

export interface FieldCond {
  op: CondOp;
  value: string;
}

export interface FieldDef {
  key: string;
  label: string;
  enabled: boolean;
  cond?: FieldCond | null;
}

export const COND_LABEL: Record<CondOp, string> = {
  contains: '포함',
  not_contains: '포함하지 않음',
  equals: '같음',
  not_empty: '비어 있지 않음',
  gte: '이상',
  lte: '이하',
};

const THREADS_USER: FieldDef[] = [
  { key: 'username', label: '사용자명', enabled: true },
  { key: 'full_name', label: '이름', enabled: true },
  { key: 'follower_count', label: '팔로워 수', enabled: true },
  { key: 'recent_view_count', label: '최근 30일 조회수', enabled: true },
  { key: 'recent_view_period', label: '조회수 집계 기간', enabled: false },
  { key: 'biography', label: '소개글', enabled: true },
  { key: 'is_verified', label: '인증', enabled: true },
  { key: 'is_private', label: '비공개', enabled: true },
  { key: 'url', label: '프로필 링크', enabled: true },
  { key: 'profile_pic_url', label: '프로필 사진', enabled: true },
  { key: 'hd_profile_pic_url', label: '프로필 사진 (고화질)', enabled: false },
  { key: 'bio_links', label: '소개 링크', enabled: true },
  { key: 'followed_by', label: '나를 팔로우함', enabled: false },
  { key: 'following', label: '내가 팔로우함', enabled: false },
  { key: 'outgoing_request', label: '팔로우 요청 보냄', enabled: false },
  { key: 'has_onboarded', label: '스레드 가입함', enabled: false },
  { key: 'transparency_label', label: '투명성 라벨', enabled: false },
  { key: 'pk', label: 'ID', enabled: false },
  { key: 'collected_at', label: '수집 시각', enabled: false },
];

const THREADS_POST: FieldDef[] = [
  { key: 'username', label: '작성자', enabled: true },
  { key: 'full_name', label: '작성자 이름', enabled: false },
  { key: 'text', label: '본문', enabled: true },
  { key: 'play_count', label: '조회수', enabled: true },
  { key: 'like_count', label: '좋아요', enabled: true },
  { key: 'reply_count', label: '답글', enabled: true },
  { key: 'repost_count', label: '리포스트', enabled: true },
  { key: 'quote_count', label: '인용', enabled: true },
  { key: 'reshare_count', label: '공유', enabled: true },
  { key: 'taken_at', label: '작성 시각', enabled: true },
  { key: 'is_reply', label: '답글 여부', enabled: true },
  { key: 'url', label: '게시물 링크', enabled: true },
  { key: 'media_type', label: '미디어 종류', enabled: false },
  { key: 'image_url', label: '이미지 링크', enabled: false },
  { key: 'video_url', label: '영상 링크', enabled: false },
  { key: 'has_link_preview', label: '링크 첨부 여부', enabled: false },
  { key: 'link_url', label: '첨부 링크', enabled: false },
  { key: 'link_title', label: '첨부 링크 제목', enabled: false },
  { key: 'reply_control', label: '답글 허용 범위', enabled: false },
  { key: 'original_width', label: '원본 가로', enabled: false },
  { key: 'original_height', label: '원본 세로', enabled: false },
  { key: 'is_verified', label: '작성자 인증', enabled: false },
  { key: 'profile_pic_url', label: '작성자 사진', enabled: false },
  { key: 'user_pk', label: '작성자 ID', enabled: false },
  { key: 'code', label: '코드', enabled: false },
  { key: 'pk', label: 'ID', enabled: false },
];

/** 인스타: 목록 창(팔로워·좋아요)엔 아이디·이름·사진·공개 여부만 온다. 팔로워 수·소개글 등은 계정 정보 수집에서 */
const IG_USER: FieldDef[] = [
  { key: 'username', label: '사용자명', enabled: true },
  { key: 'full_name', label: '이름', enabled: true },
  { key: 'follower_count', label: '팔로워 수', enabled: true },
  { key: 'following_count', label: '팔로잉 수', enabled: false },
  { key: 'media_count', label: '게시물 수', enabled: false },
  { key: 'biography', label: '소개글', enabled: true },
  { key: 'category', label: '카테고리', enabled: false },
  { key: 'external_url', label: '웹사이트', enabled: false },
  { key: 'bio_links', label: '소개 링크', enabled: true },
  { key: 'is_business', label: '비즈니스 계정', enabled: false },
  { key: 'is_verified', label: '인증', enabled: true },
  { key: 'is_private', label: '비공개', enabled: true },
  { key: 'url', label: '프로필 링크', enabled: true },
  { key: 'profile_pic_url', label: '프로필 사진', enabled: true },
  { key: 'hd_profile_pic_url', label: '프로필 사진 (고화질)', enabled: false },
  { key: 'followed_by', label: '나를 팔로우함', enabled: false },
  { key: 'following', label: '내가 팔로우함', enabled: false },
  { key: 'pk', label: 'ID', enabled: false },
  { key: 'collected_at', label: '수집 시각', enabled: false },
];

/** 'thumbnail' 은 행 데이터가 아니라 수집 중에 만든 썸네일 사본(thumbs 표 m:<pk>). 엑셀에는 그림으로 들어가고 CSV·JSON엔 빠진다 */
export const THUMB_KEY = 'thumbnail';

const IG_POST: FieldDef[] = [
  { key: THUMB_KEY, label: '썸네일', enabled: true },
  { key: 'username', label: '작성자', enabled: true },
  { key: 'full_name', label: '작성자 이름', enabled: false },
  { key: 'text', label: '본문', enabled: true },
  { key: 'like_count', label: '좋아요', enabled: true },
  { key: 'reply_count', label: '댓글', enabled: true },
  { key: 'play_count', label: '조회수', enabled: true },
  { key: 'repost_count', label: '리포스트', enabled: false },
  { key: 'taken_at', label: '작성 시각', enabled: true },
  { key: 'product_type', label: '종류', enabled: true },
  { key: 'duration', label: '영상 길이(초)', enabled: true },
  { key: 'audio', label: '음원', enabled: true },
  { key: 'url', label: '게시물 링크', enabled: true },
  { key: 'tagged_users', label: '태그된 계정', enabled: false },
  { key: 'coauthors', label: '공동 작성자', enabled: false },
  { key: 'carousel_count', label: '사진 장수', enabled: false },
  { key: 'is_paid_partnership', label: '유료 광고 표시', enabled: false },
  { key: 'location', label: '위치', enabled: false },
  { key: 'image_url', label: '이미지 링크', enabled: false },
  { key: 'video_url', label: '영상 링크', enabled: false },
  { key: 'original_width', label: '원본 가로', enabled: false },
  { key: 'original_height', label: '원본 세로', enabled: false },
  { key: 'is_verified', label: '작성자 인증', enabled: false },
  { key: 'profile_pic_url', label: '작성자 사진', enabled: false },
  { key: 'user_pk', label: '작성자 ID', enabled: false },
  { key: 'code', label: '코드', enabled: false },
  { key: 'pk', label: 'ID', enabled: false },
];

/** 인스타 댓글: 좋아요는 댓글의 좋아요, 댓글 수는 그 댓글에 달린 답글 수 */
const IG_COMMENT: FieldDef[] = [
  { key: 'username', label: '작성자', enabled: true },
  { key: 'full_name', label: '작성자 이름', enabled: true },
  { key: 'text', label: '댓글', enabled: true },
  { key: 'like_count', label: '좋아요', enabled: true },
  { key: 'reply_count', label: '답글', enabled: true },
  { key: 'taken_at', label: '작성 시각', enabled: true },
  { key: 'is_reply', label: '답글 여부', enabled: true },
  { key: 'url', label: '댓글 링크', enabled: true },
  { key: 'is_verified', label: '작성자 인증', enabled: false },
  { key: 'profile_pic_url', label: '작성자 사진', enabled: false },
  { key: 'user_pk', label: '작성자 ID', enabled: false },
  { key: 'pk', label: 'ID', enabled: false },
];

const USER_DEFAULTS = IS_IG ? IG_USER : THREADS_USER;
const POST_DEFAULTS = IS_IG ? IG_POST : THREADS_POST;

/** 영상 길이·음원은 릴스에서만 기본으로 켠다 (게시물·검색 결과는 사진이 섞여 대부분 빈 칸) */
const REELS_ONLY = new Set(['duration', 'audio']);

/** 인용 목록 응답엔 반응 수가 없다 → 늘 비는 칸은 기본으로 끈다 */
const QUOTE_OFF = new Set(['play_count', 'like_count', 'reply_count', 'repost_count', 'quote_count', 'reshare_count', 'is_reply']);

/** 스레드 최근 30일 조회수는 계정 정보 수집에서만 온다 (팔로워 목록 등엔 늘 빈 칸) */
const PROFILE_ONLY = new Set(['recent_view_count', 'recent_view_period']);

export function defaultFields(kind: JobKind): FieldDef[] {
  const base = KIND_META[kind].rowType === 'user' ? USER_DEFAULTS : IS_IG && kind === 'replies' ? IG_COMMENT : POST_DEFAULTS;
  return base.map((f) => ({
    ...f,
    ...(kind === 'quotes' && QUOTE_OFF.has(f.key) ? { enabled: false } : {}),
    ...(IS_IG && kind !== 'reels' && REELS_ONLY.has(f.key) ? { enabled: false } : {}),
    ...(kind !== 'profile' && PROFILE_ONLY.has(f.key) ? { enabled: false } : {}),
  }));
}

type Store = Partial<Record<JobKind, FieldDef[]>>;
const KEY = 'fields';

async function readStore(): Promise<Store> {
  const r = await browser.storage.local.get(KEY);
  return (r[KEY] as Store | undefined) ?? {};
}

/** 저장된 설정에 기본값에만 있는 새 필드가 생겼으면 뒤에 붙여 준다 */
function merge(kind: JobKind, saved?: FieldDef[]): FieldDef[] {
  const defaults = defaultFields(kind);
  if (!saved) return defaults;
  const known = new Set(saved.map((f) => f.key));
  return [...saved.filter((f) => defaults.some((d) => d.key === f.key)), ...defaults.filter((d) => !known.has(d.key))];
}

export async function getFields(kind: JobKind): Promise<FieldDef[]> {
  return merge(kind, (await readStore())[kind]);
}

export async function saveFields(kind: JobKind, fields: FieldDef[]) {
  const s = await readStore();
  s[kind] = fields;
  await browser.storage.local.set({ [KEY]: s });
}

export async function resetFields(kind: JobKind) {
  const s = await readStore();
  delete s[kind];
  await browser.storage.local.set({ [KEY]: s });
}

export function useFields(kind: JobKind): FieldDef[] {
  const [fields, setFields] = useState<FieldDef[]>(() => defaultFields(kind));
  useEffect(() => {
    let alive = true;
    setFields(defaultFields(kind)); // 종류가 바뀌면 이전 종류의 설정이 잠깐 남지 않게
    getFields(kind).then((f) => alive && setFields(f));
    const on = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && changes[KEY]) {
        const s = (changes[KEY].newValue as Store | undefined) ?? {};
        setFields(merge(kind, s[kind]));
      }
    };
    browser.storage.onChanged.addListener(on);
    return () => {
      alive = false;
      browser.storage.onChanged.removeListener(on);
    };
  }, [kind]);
  return fields;
}

export const columnsFromFields = (fields: FieldDef[]): Column[] => fields.filter((f) => f.enabled).map((f) => ({ key: f.key, label: f.label }));

export function matchesCond(value: unknown, cond: FieldCond | null | undefined): boolean {
  if (!cond) return true;
  const s = value == null ? '' : String(value);
  const v = cond.value ?? '';
  switch (cond.op) {
    case 'contains':
      return !v || s.toLowerCase().includes(v.toLowerCase());
    case 'not_contains':
      return !v || !s.toLowerCase().includes(v.toLowerCase());
    case 'equals':
      return s.toLowerCase() === v.toLowerCase();
    case 'not_empty':
      return s.trim() !== '' && s !== 'false' && s !== '0';
    case 'gte': {
      const n = Number(s), m = Number(v);
      return !Number.isFinite(m) || (Number.isFinite(n) && n >= m);
    }
    case 'lte': {
      const n = Number(s), m = Number(v);
      return !Number.isFinite(m) || (Number.isFinite(n) && n <= m);
    }
  }
}

/** 조건이 걸린 필드가 하나라도 있으면 그 조건을 전부 만족하는 행만 남긴다 */
export function applyConditions(rows: Row[], fields: FieldDef[]): Row[] {
  const conds = fields.filter((f) => f.cond && (f.cond.op === 'not_empty' || f.cond.value !== ''));
  if (!conds.length) return rows;
  return rows.filter((r) => conds.every((f) => matchesCond(r.data[f.key], f.cond)));
}

export const activeConditionCount = (fields: FieldDef[]) => fields.filter((f) => f.cond && (f.cond.op === 'not_empty' || f.cond.value !== '')).length;

export const searchableKeys = (t: RowType) => (t === 'user' ? ['username', 'full_name', 'biography'] : ['username', 'text']);
