# 스레드 추출기 · 인스타 추출기 (threads-tool)

한 레포에서 크롬 확장 두 개를 빌드한다.
- **스레드 추출기**: 스레드 팔로워·팔로잉·게시물·검색 결과·답글·좋아요·리포스트·인용 → CSV/엑셀
- **인스타 추출기**: 인스타그램 팔로워·팔로잉·게시물·릴스(조회수)·댓글·좋아요·해시태그 게시물 → CSV/엑셀

사용자 본인 브라우저의 로그인 세션 안에서만 동작하며 서버로 데이터를 보내지 않는다.
화면·저장·내보내기·분석·로그인은 같이 쓰고, 플랫폼별로 다른 건 `src/core/platform.ts`(이름·주소·말)와 `src/platforms/<플랫폼>/`(수집기)뿐이다.
빌드할 때 `PLATFORM` 환경변수로 고르고, 코드에선 `__PLATFORM__` 상수(`IS_IG`)로 갈린다.

## 구조

UI는 shadcn/ui (new-york, Tailwind v4, radix-ui). 컴포넌트 추가는 `npx shadcn@latest add <name>` (components.json 설정됨, 프레임워크 자동 감지는 안 되지만 add는 동작). 문구는 `.claude/skills/ux-writing-kr` 규칙(해요체, 번역투 금지, 에러에 다음 행동)을 따른다.

```
src/
  components/ui/   # shadcn 컴포넌트 (button, card, input, select, table, alert-dialog ...)
  components/confirm-button.tsx  # 되돌릴 수 없는 동작 앞 확인 다이얼로그
  lib/utils.ts     # cn()
  core/            # 플랫폼 공통: 타입, Dexie DB, 내보내기, 라이선스, 설정, 탭 제어
  platforms/threads/
    interceptor.ts # MAIN world: fetch/XHR 가로채 GraphQL 응답 전달
    collector.ts   # ISOLATED world: 응답 파싱, 자동 스크롤, DOM 폴백, 백그라운드로 전송
    extract.ts     # JSON 일반 탐색으로 사용자/게시물 객체 추출 (쿼리 이름 비의존)
    detect.ts      # URL/DOM으로 현재 화면 종류 판별
    columns.ts     # 내보내기 열 정의
  entrypoints/
    background.ts            # IndexedDB 쓰기, 제어판 열기
    threads-main.content.ts  # 인터셉터 주입 (document_start)
    threads.content.ts       # 수집기
    popup/                   # 툴바 팝업: 현재 탭 수집 시작/중지
    panel/                   # 제어판 (대시보드/요금제/수집기/저장된 데이터/설정)
```

## 개발

```bash
npm install
cp .env.example .env   # OWNER_CODE, UPGRADE_URL 설정
npm run dev            # 개발 모드 (자동 리로드)
npm run build          # 스레드: .output/chrome-mv3
npm run zip            # 웹스토어 업로드용 zip (STORE=1 이면 개발 키 빠짐)
npm run build:ig       # 인스타: .output-instagram/chrome-mv3
npm run zip:ig
```

개발용 확장 ID (wxt.config.ts 의 키로 고정): 스레드 `fakkbnhnklmfjfaefbppnopcpifkcmjk`, 인스타 `jkmgeelhooomcleedbkijcaflppndgal`.
아이콘은 `node dev/make-icons.mjs` / `PLATFORM=instagram node dev/make-icons.mjs` (인스타는 가운데 줄이 분홍).

크롬 → `chrome://extensions` → 개발자 모드 → "압축해제된 확장 프로그램 로드" → `.output/chrome-mv3`.

## 수집 방법

1. threads.com 에 로그인.
2. 수집할 화면을 연다. 팔로워: 프로필에서 팔로워 수 클릭 → 목록 창. 게시물: 프로필. 검색: 검색 결과.
3. 툴바 아이콘 → 종류 선택 → 수집 시작. 자동 스크롤하며 모으고 새 항목이 없으면 멈춘다.
4. 제어판 → 저장된 데이터 → 키워드 필터 → CSV/엑셀.

## 추가 기능

- **사용자 세부정보**: 프로필 페이지에서 팔로워 수·소개글·인증 여부를 1행으로 저장 (SPA 이동 시 stale 데이터 방지를 위해 현재 handle만 채택).
- **다중 URL 오프너** (`#/urls`): URL/@계정 목록을 간격 두고 탭으로 열기, 또는 열면서 프로필·게시물·팔로워를 한 작업으로 일괄 수집. 제어판 탭이 오케스트레이터라 열어둬야 함.
- **페이지 감시** (`#/watch`): `alarms`로 5분마다 깨어나 주기가 된 감시를 백그라운드 탭에서 재수집. 이전 결과와 키 비교(새 팔로워/언팔), 프로필은 팔로워 증감. 변화 시 크롬 알림. 무료 1개.
- **스레드 조회수**: 목록 응답엔 조회수가 없다. 글 페이지 HTML에만 따로 실려 와서(`impression_count`), 저장된 데이터의 "조회수 채우기"가 표 순서대로 위에서부터 스레드 탭에서 글 페이지를 하나씩 받아 채운다 (무료 한 번에 10개, PRO 50개, 글마다 2~4초). 문서 요청처럼 `Accept: text/html` 을 보내야 값이 같이 온다. 계정 정보 수집은 프로필에 공개된 최근 30일 조회수와 집계 기간을 같이 저장.
- 공통 러너 `src/core/runner.ts`: 탭 열기 → 콘텐츠 준비 대기 → (팔로워면 목록 창 자동 클릭) → 수집 → 종료 대기 → 탭 닫기.

## 플랜

- 무료: 수집 무제한, CSV만. 행은 전부 내보내되 11행부터는 값을 `#`로 가림.
- PRO: 무제한, CSV/JSON/XLSX. **로그인(카카오·구글)하면 그 이메일에 등록된 이용권이 자동 적용.** 확장을 지웠다 깔아도, 다른 PC여도 로그인만 하면 복원.

## 로그인·이용권 서버 설정 (Supabase, 무료)

1. https://supabase.com 에서 프로젝트 생성 → Settings → API 에서 `Project URL` 과 `anon public` 키를 `.env` 의 `WXT_SUPABASE_URL`, `WXT_SUPABASE_ANON_KEY` 에 넣고 빌드.
2. SQL Editor 에 `server/supabase.sql` 내용을 붙여 넣고 실행 (licenses 표 + 권한).
3. Authentication → URL Configuration → Redirect URLs 에 확장의 주소를 추가 (개발용 ID는 wxt.config.ts 의 키로 고정: fakkbnhnklmfjfaefbppnopcpifkcmjk):
   `https://<확장ID>.chromiumapp.org/*`  (확장ID는 chrome://extensions 에서 확인. 웹스토어 등록 후에는 스토어가 준 ID로 바꿔야 함)
4. Authentication → Providers
   - **Google**: Google Cloud Console 에서 OAuth 클라이언트(웹 애플리케이션) 생성, 승인된 리디렉션 URI 에 Supabase 가 보여주는 콜백 주소(`https://<프로젝트>.supabase.co/auth/v1/callback`) 추가 → Client ID/Secret 입력.
   - **Kakao**: https://developers.kakao.com 앱 생성 → 카카오 로그인 활성화, Redirect URI 에 같은 Supabase 콜백 주소 추가, 동의 항목에서 "카카오계정(이메일)" 필수 → REST API 키와 Client Secret(보안 탭에서 생성) 입력.
5. 판매 후 적용: Supabase Table Editor 에서 `licenses` 에 구매자 이메일 한 줄 추가 (평생이면 `expires_at` 비움, 월구독이면 만료일). 사용자는 설정 탭에서 "다시 확인"을 누르거나 6시간마다 자동 반영.
6. 제작자 본인 해금: 본인 이메일 행을 넣으면 끝.

이메일이 없는 카카오 계정(이메일 동의 안 함)은 매칭이 안 되므로 카카오 동의 항목에서 이메일을 필수로 두어야 한다.

## 인스타 추출기 메모 (2026-10 확인)

- 팔로워·팔로잉: 목록 창을 내리면 `/api/v1/friendships/<id>/followers|following/` 이 12명씩. 아주 큰 계정(@instagram 등)은 `should_limit_list_of_followers` 로 48명에서 끝난다. 작은 계정은 끝까지.
- 팔로워 목록 응답엔 아이디·이름·사진·공개 여부만 있다(팔로워 수·소개글 없음). 그런 값은 "계정 정보" 수집이나 일괄 수집으로.
- 좋아요 명단: 약 100명에서 끝 (REST `/likers/` 또는 GraphQL `PolarisPostLikedByListDialogQuery`).
- 댓글: 그리드에서 연 게시물 창은 "댓글 더 보기(⊕)" 버튼 → REST `/comments/?min_id=`, 게시물 주소로 바로 연 화면은 GraphQL `PolarisPostCommentsContainerQuery` + 댓글 상자 스크롤. 캡션은 type 1 이라 뺀다.
- 릴스 탭 응답엔 조회수(play_count)는 있지만 캡션·올린 시각이 없다 → 같은 탭에서 본 게시물 응답으로 채운다.
- 한 화면에 추천 계정·경로 정의 등 사용자 모양 응답이 섞여서, 종류마다 받는 응답을 주소·쿼리 이름으로 고른다 (`collector.ts` ACCEPT).
- 인스타가 막으면(`Please wait a few minutes`) 바로 멈추고 안내. 팔로워·팔로잉·좋아요 목록은 스크롤 간격 3~5초 (경쟁 확장은 4초).
- 게시물·릴스 칸: 영상 길이(`video_dash_manifest` 의 mediaPresentationDuration), 음원(`clips_metadata.music_info` 곡명·가수, 없으면 원본 오디오), 태그된 계정(`usertags.in`), 공동 작성자, 사진 장수.
- 썸네일: 수집 중 인스타 탭에서 가로 160px JPEG 사본을 만들어 thumbs 표에 `m:<pk>` 로 저장 (CDN 주소는 며칠 뒤 만료). 표에 보이고, 엑셀은 ExcelJS로 칸 안에 그림으로 넣는다 (SheetJS 무료판은 그림 불가). CSV·JSON 엔 빠진다.
- 이용권은 `licenses.product` 로 구분('threads' | 'instagram' | 'all'). `server/supabase.sql` 맨 아래.

## 플랫폼 추가

`src/platforms/<name>/` 에 `extract/detect/columns/collector` 를 만들고 entrypoints 에 콘텐츠 스크립트 2개를 추가하면 된다. core 는 그대로.
