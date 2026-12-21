import { IS_IG, SITE, type Platform } from './platform';

export type { Platform };

export type JobKind =
  | 'profile'
  | 'followers'
  | 'following'
  | 'posts'
  | 'replies'
  | 'search_posts'
  | 'search_users'
  | 'likers'
  | 'reposters'
  | 'quotes'
  /** 인스타 릴스 탭 (조회수) */
  | 'reels';

export type RowType = 'user' | 'post';

export interface KindMeta {
  label: string;
  rowType: RowType;
  hint: string;
  /** 사용자가 열어야 하는 화면 설명 */
  where: string;
}

const BASE_META: Record<JobKind, KindMeta> = {
  profile: {
    label: '계정 정보',
    rowType: 'user',
    hint: '팔로워 수, 소개글, 인증 여부를 한 줄로 저장해요',
    where: '계정 프로필 페이지',
  },
  followers: {
    label: '팔로워',
    rowType: 'user',
    hint: '이 계정을 팔로우하는 사람 전부',
    where: '프로필에서 팔로워 수를 눌러 목록 창을 연 상태',
  },
  following: {
    label: '팔로잉',
    rowType: 'user',
    hint: '이 계정이 팔로우하는 사람 전부',
    where: '팔로워 목록 창에서 팔로잉 탭을 고른 상태',
  },
  posts: {
    label: '게시물',
    rowType: 'post',
    hint: '이 계정의 글과 좋아요·답글·리포스트 수',
    where: '계정 프로필 페이지',
  },
  replies: {
    label: '답글',
    rowType: 'post',
    hint: '한 게시물에 달린 답글 전부. 공구·이벤트 참여자 모을 때',
    where: '게시물 상세 페이지',
  },
  search_posts: {
    label: '검색 게시물',
    rowType: 'post',
    hint: '검색어로 나온 게시물',
    where: '검색 결과 페이지',
  },
  search_users: {
    label: '검색 계정',
    rowType: 'user',
    hint: '검색어로 나온 계정. 소개글로 타겟을 찾을 때',
    where: '검색 결과의 계정 탭',
  },
  likers: {
    label: '좋아요한 사람',
    rowType: 'user',
    hint: '게시물에 좋아요를 누른 계정. 스레드가 최근 약 100명까지만 보여 줘요',
    where: '게시물 상세 페이지 아래 "활동 보기"를 누르고 좋아요를 연 상태',
  },
  reposters: {
    label: '리포스트한 사람',
    rowType: 'user',
    hint: '게시물을 리포스트한 계정. 스레드가 최근 약 100명까지만 보여 줘요',
    where: '게시물 상세 페이지 아래 "활동 보기"를 누르고 리포스트를 연 상태',
  },
  quotes: {
    label: '인용한 글',
    rowType: 'post',
    hint: '게시물을 인용해 자기 말을 붙인 글과 쓴 사람. 인용 이벤트 참여자 모을 때',
    where: '게시물 상세 페이지 오른쪽 "인용"에서 더 보기를 눌러 목록 창을 연 상태',
  },
  reels: {
    label: '릴스',
    rowType: 'post',
    hint: '릴스 조회수·좋아요·댓글 수',
    where: '계정 프로필의 릴스 탭',
  },
};

/** 인스타에서 이름·안내가 달라지는 종류 */
const IG_META: Partial<Record<JobKind, Partial<KindMeta>>> = {
  followers: {
    hint: '이 계정을 팔로우하는 사람. 팔로워가 아주 많은 계정은 인스타가 일부만 보여 줘요',
    where: '프로필에서 팔로워 수를 눌러 목록 창을 연 상태',
  },
  following: {
    hint: '이 계정이 팔로우하는 사람 전부',
    where: '프로필에서 팔로잉 수를 눌러 목록 창을 연 상태',
  },
  posts: {
    hint: '이 계정의 게시물과 좋아요·댓글 수',
    where: '계정 프로필의 게시물 탭',
  },
  reels: {
    hint: '릴스 조회수·좋아요·댓글 수. 게시물 탭을 먼저 내려 보면 캡션·올린 시각도 채워져요',
  },
  replies: {
    label: '댓글',
    hint: '한 게시물에 달린 댓글 전부. 공구·이벤트 참여자 모을 때',
    where: '게시물을 눌러 연 상태',
  },
  likers: {
    hint: '게시물에 좋아요를 누른 계정. 인스타가 약 100명까지만 보여 줘요',
    where: '게시물에서 "좋아요 N개"나 "외 여러 명"을 눌러 목록 창을 연 상태',
  },
  search_posts: {
    label: '해시태그·검색 게시물',
    hint: '해시태그나 검색어로 나온 게시물',
    where: '검색 결과 화면 (#해시태그로 검색)',
  },
};

export const KIND_META: Record<JobKind, KindMeta> = IS_IG
  ? (Object.fromEntries(Object.entries(BASE_META).map(([k, m]) => [k, { ...m, ...IG_META[k as JobKind] }])) as Record<JobKind, KindMeta>)
  : BASE_META;

/** 이 확장에서 모을 수 있는 종류 (화면 목록 순서) */
export const KINDS: JobKind[] = IS_IG
  ? ['followers', 'following', 'replies', 'likers', 'posts', 'reels', 'profile', 'search_posts']
  : ['followers', 'following', 'quotes', 'reposters', 'likers', 'replies', 'posts', 'profile', 'search_posts', 'search_users'];

export type JobStatus = 'running' | 'done' | 'stopped' | 'error';

export interface Job {
  id?: number;
  platform: Platform;
  kind: JobKind;
  label: string;
  sourceUrl: string;
  status: JobStatus;
  count: number;
  createdAt: number;
  finishedAt?: number;
  note?: string;
  /** 수집 중 적용한 키워드 필터 */
  keyword?: string;
  /** 누구의 명단인지: 시작할 때 본 계정의 프로필 사진 (스레드 사진 주소는 시간이 지나면 만료될 수 있다) */
  avatar?: string;
}

/** 프로필 사진 작은 사본: u = 아이디, d = data URL, t = 만든 시각 */
export interface Thumb {
  u: string;
  d: string;
  t: number;
}

export interface Row {
  id?: number;
  jobId: number;
  key: string;
  data: Record<string, unknown>;
}

export interface UserRecord {
  username: string;
  full_name: string;
  pk: string;
  is_verified: boolean;
  is_private: boolean;
  follower_count: number | null;
  biography: string;
  profile_pic_url: string;
  hd_profile_pic_url: string;
  bio_links: string;
  followed_by: boolean | null;
  following: boolean | null;
  outgoing_request: boolean | null;
  has_onboarded: boolean | null;
  transparency_label: string;
  url: string;
  collected_at?: string;
  /** 스레드 계정 정보: 프로필에 공개된 최근 30일 조회수와 그 집계 기간 ("2026-11-03 ~ 2026-12-02") */
  recent_view_count?: number | null;
  recent_view_period?: string;
  /** 인스타 계정 정보에만 있는 값 */
  following_count?: number | null;
  media_count?: number | null;
  category?: string;
  external_url?: string;
  is_business?: boolean | null;
}

export interface PostRecord {
  pk: string;
  code: string;
  username: string;
  full_name: string;
  user_pk: string;
  is_verified: boolean;
  profile_pic_url: string;
  text: string;
  like_count: number | null;
  reply_count: number | null;
  repost_count: number | null;
  quote_count: number | null;
  reshare_count: number | null;
  taken_at: string;
  is_reply: boolean;
  media_type: number | null;
  image_url: string;
  video_url: string;
  has_link_preview: boolean;
  link_url: string;
  link_title: string;
  reply_control: string;
  original_width: number | null;
  original_height: number | null;
  url: string;
  /** 조회수. 인스타는 수집할 때 같이 오고, 스레드는 저장된 데이터의 "조회수 채우기"로 글마다 따로 받는다 */
  play_count?: number | null;
  /** 인스타 게시물에만 있는 값 */
  product_type?: string;
  is_paid_partnership?: boolean;
  location?: string;
  /** 영상 길이(초) */
  duration?: number | null;
  /** 음원: "곡명 - 가수" 또는 "원본 오디오" */
  audio?: string;
  tagged_users?: string;
  coauthors?: string;
  carousel_count?: number | null;
  /** 썸네일을 만들 작은 이미지 주소 (내보내기 칸 아님. 수집 중에 사본을 만들고 버린다) */
  thumb_url?: string;
}

export interface Settings {
  maxRows: number;
  scrollMinMs: number;
  scrollMaxMs: number;
  idleRounds: number;
  defaultFormat: 'csv' | 'xlsx' | 'json';
}

export const DEFAULT_SETTINGS: Settings = {
  maxRows: 5000,
  scrollMinMs: 700,
  scrollMaxMs: 1500,
  idleRounds: 8,
  defaultFormat: 'csv',
};

/** 스크롤 속도 단계 (설정 화면). ms 숫자 대신 이 셋 중 하나를 고른다 */
export const SPEEDS = [
  { value: 'slow', label: '느긋하게', hint: '계정 보호가 먼저. 많이 모을 때 추천', min: 1200, max: 2400 },
  { value: 'normal', label: '보통', hint: '대부분 이걸로 충분해요', min: 700, max: 1500 },
  { value: 'fast', label: '빠르게', hint: `${SITE}가 잠시 막을 수 있어요`, min: 400, max: 900 },
] as const;
export type SpeedId = (typeof SPEEDS)[number]['value'];
export const speedOf = (s: Pick<Settings, 'scrollMinMs' | 'scrollMaxMs'>): SpeedId | null =>
  SPEEDS.find((x) => x.min === s.scrollMinMs && x.max === s.scrollMaxMs)?.value ?? null;

export const FREE_EXPORT_LIMIT = 10;
export const FREE_WATCH_LIMIT = 1;
/** 스레드 조회수 채우기: 한 번 누를 때 확인하는 글 수 (글마다 페이지를 한 번씩 받아야 해서 묶어서 제한) */
export const VIEW_FILL_LIMIT = { free: 10, pro: 50 } as const;

export type Plan = 'free' | 'pro';

/** 페이지 감시: 주기적으로 같은 화면을 다시 수집해 변화를 기록 */
export interface Watch {
  id?: number;
  url: string;
  kind: JobKind;
  label: string;
  intervalMin: number;
  enabled: boolean;
  createdAt: number;
  lastRunAt?: number;
  lastJobId?: number;
  lastCount?: number;
  prevCount?: number;
  /** 사용자 목록이면 새로 생긴/사라진 키 수, 프로필이면 팔로워 수 증감 */
  lastDiff?: { added: number; removed: number; followerDelta?: number | null };
  lastError?: string;
  running?: boolean;
}

export const WATCH_INTERVALS: { label: string; min: number }[] = [
  { label: '1시간마다', min: 60 },
  { label: '6시간마다', min: 360 },
  { label: '12시간마다', min: 720 },
  { label: '매일', min: 1440 },
];
