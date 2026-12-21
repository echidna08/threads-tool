import type { Job, JobKind } from './types';

/** 팝업/제어판 → 콘텐츠 스크립트 */
export type ToContent =
  | {
      type: 'kx:start';
      jobId: number;
      kind: JobKind;
      maxRows: number;
      scrollMinMs: number;
      scrollMaxMs: number;
      idleRounds: number;
      /** 여러 탭이 한 작업에 쌓는 모드: 콘텐츠가 finish를 보내지 않음 */
      batch?: boolean;
      /** 이 말이 들어간 항목만 저장 (쉼표로 여러 개, 하나라도 포함되면 통과) */
      keyword?: string;
    }
  | { type: 'kx:stop' }
  | { type: 'kx:status' }
  | { type: 'kx:open-dialog'; which: 'followers' | 'following' }
  /** 저장된 사진 사본이 없는 계정들: 이 탭에서 사본을 만들어 달라 (예전에 모은 데이터 채우기) */
  | { type: 'kx:make-thumbs'; items: { u: string; url: string }[] }
  /** 스레드: 게시물 하나의 조회수를 그 글 페이지에서 읽어 달라. 응답 { ok, views } (조회수가 안 나오는 글은 views: null) */
  | { type: 'kx:post-views'; url: string; pk?: string };

export interface ContentStatus {
  ok: true;
  running: boolean;
  jobId: number | null;
  kind: JobKind | null;
  count: number;
  page: PageInfo;
}

export interface PageInfo {
  url: string;
  handle: string | null;
  postCode: string | null;
  query: string | null;
  dialogOpen: boolean;
  /** 열린 창이 인용 목록("인용 48개" / "48 quotes")인지. 좋아요 목록 창과 구분 */
  quotesOpen?: boolean;
  /** 열린 창이 리포스트한 사람 목록("Reposts" / "리포스트")인지. 내 게시물 "활동 보기" 안 */
  repostsOpen?: boolean;
  /** 열린 창이 좋아요 누른 사람 목록("52 likes" / "좋아요")인지 */
  likesOpen?: boolean;
  /** 인스타: 열린 창이 팔로워 / 팔로잉 목록인지 (스레드는 한 창에서 탭으로 바뀌어 dialogOpen 하나로 본다) */
  followersOpen?: boolean;
  followingOpen?: boolean;
  /** 화면 주인(프로필·게시물 작성자)의 프로필 사진 주소. 저장된 데이터에서 누구 명단인지 보여 줄 때 */
  avatar?: string | null;
  suggested: JobKind[];
  label: string;
}

/** 콘텐츠 스크립트 → 백그라운드 */
export type ToBackground =
  | { type: 'kx:rows'; jobId: number; rows: { key: string; data: Record<string, unknown> }[] }
  | { type: 'kx:started'; jobId: number; batch: boolean }
  | { type: 'kx:finish'; jobId: number; status: 'done' | 'stopped' | 'error'; note?: string }
  | { type: 'kx:create-job'; job: Omit<Job, 'id'> }
  | { type: 'kx:open-panel'; hash?: string }
  | { type: 'kx:run-watch'; watchId: number }
  /** 콘텐츠 스크립트가 만든 프로필 사진 작은 사본 */
  | { type: 'kx:thumbs'; items: { u: string; d: string }[] };

export const NS = '__threads_tool__';
