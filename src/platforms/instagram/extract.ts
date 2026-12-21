/**
 * 인스타그램 응답(JSON)에서 사용자·게시물·댓글을 일반 탐색으로 뽑는다. 쿼리 이름에 의존하지 않고 필드 모양으로 판단.
 *
 * 2026-10 확인한 모양:
 * - 팔로워/팔로잉: GET /api/v1/friendships/<id>/followers|following/ → { users: [{ pk, username, full_name, is_private, is_verified, profile_pic_url }] } (12명씩)
 * - 좋아요: GET /api/v1/media/<id>/likers/ → { users: [...] } (약 100명에서 끝)
 * - 댓글: GET /api/v1/media/<id>/comments/ → { comments: [{ pk, text, created_at, type(0 댓글·2 답글), comment_like_count, child_comment_count, user }], caption(type 1) }
 * - 프로필 게시물: graphql PolarisProfilePostsTabContentQuery → xdt_api__v1__feed__user_timeline_graphql_connection.edges[].node
 *   { code, pk, taken_at, like_count, comment_count, media_repost_count, caption{text}, user, media_type, product_type }
 * - 릴스 탭: PolarisProfileReelsTabContentQuery → clips_connection.edges[].node.media { code, pk, play_count, like_count, comment_count, user } (캡션·시각 없음)
 * - 계정 정보: PolarisProfilePageContentQuery → data.user { follower_count, following_count, media_count, biography, category, external_url, bio_links, is_business }
 * - 검색·해시태그: PolarisKeywordSearchExplorePageRelayPaginationQuery → xdt_fbsearch__top_serp_graphql (게시물 모양 같음)
 */
import type { PostRecord, UserRecord } from '@/core/types';
import { profileUrl } from '@/core/platform';

type Obj = Record<string, any>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object';

function* walk(node: unknown, depth = 0): Generator<Obj> {
  if (!isObj(node) || depth > 40) return;
  if (Array.isArray(node)) {
    for (const v of node) yield* walk(v, depth + 1);
    return;
  }
  yield node;
  for (const k in node) {
    const v = node[k];
    if (isObj(v)) yield* walk(v, depth + 1);
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
const time = (sec: number | null) => (sec ? new Date(sec * 1000).toISOString().replace('T', ' ').slice(0, 19) : '');

/** 게시물·댓글처럼 생긴 객체 (사용자 목록에서 빼려고) */
const looksLikeMedia = (o: Obj) => 'code' in o || 'caption' in o || 'comment_like_count' in o || ('text' in o && 'created_at' in o);

export function toUser(o: Obj): UserRecord | null {
  const username = str(o.username);
  if (!username || looksLikeMedia(o)) return null;
  const fs = isObj(o.friendship_status) ? o.friendship_status : {};
  const bioLinks = Array.isArray(o.bio_links) ? o.bio_links.map((l: Obj) => str(l?.url ?? l?.lynx_url)).filter(Boolean) : [];
  const hd = isObj(o.hd_profile_pic_url_info) ? str(o.hd_profile_pic_url_info.url) : '';
  return {
    username,
    full_name: str(o.full_name),
    pk: str(o.pk ?? o.pk_id ?? o.id),
    is_verified: !!o.is_verified,
    is_private: !!o.is_private,
    follower_count: num(o.follower_count) ?? num(o.edge_followed_by?.count),
    following_count: num(o.following_count) ?? num(o.edge_follow?.count),
    media_count: num(o.media_count),
    biography: str(o.biography),
    category: str(o.category ?? o.category_name),
    external_url: str(o.external_url),
    is_business: bool(o.is_business ?? o.is_business_account),
    profile_pic_url: str(o.profile_pic_url),
    hd_profile_pic_url: hd,
    bio_links: bioLinks.join(' '),
    followed_by: bool(fs.followed_by),
    following: bool(fs.following),
    outgoing_request: bool(fs.outgoing_request),
    has_onboarded: null,
    transparency_label: str(o.transparency_label),
    url: profileUrl(username),
  };
}

const KIND_NAME: Record<string, string> = { clips: '릴스', carousel_container: '여러 장', feed: '사진' };

function productLabel(o: Obj): string {
  const p = str(o.product_type);
  if (KIND_NAME[p]) return KIND_NAME[p];
  const t = num(o.media_type);
  return t === 8 ? '여러 장' : t === 2 ? '영상' : t === 1 ? '사진' : p;
}

/** 영상 길이: dash manifest 의 mediaPresentationDuration="PT1M5.2S" (그리드 응답엔 video_duration 칸이 없다) */
function duration(o: Obj): number | null {
  const direct = num(o.video_duration);
  if (direct != null) return Math.round(direct * 10) / 10;
  const m = str(o.video_dash_manifest).match(/mediaPresentationDuration="PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?"/);
  if (!m) return null;
  const sec = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return sec ? Math.round(sec * 10) / 10 : null;
}

/** 음원: 라이선스 음악이면 "곡명 - 가수", 아니면 원본 오디오 제목 */
function audio(o: Obj): string {
  const cm = isObj(o.clips_metadata) ? o.clips_metadata : null;
  if (!cm) return '';
  const mi = cm.music_info?.music_asset_info;
  if (isObj(mi) && mi.title) return [str(mi.title), str(mi.display_artist)].filter(Boolean).join(' - ');
  const os = cm.original_sound_info;
  if (isObj(os)) return str(os.original_audio_title) || '원본 오디오';
  return '';
}

/** 썸네일용: 가로 240~480 사이 가장 작은 후보 (원본 1080px를 받지 않게) */
function thumbSrc(o: Obj): string {
  const c: Obj[] = Array.isArray(o.image_versions2?.candidates) ? o.image_versions2.candidates : [];
  const fit = c.filter((x) => num(x.width) != null && x.width >= 240 && x.width <= 480).sort((a, b) => a.width - b.width)[0];
  return str((fit ?? c[c.length - 1] ?? c[0])?.url);
}

export function toPost(o: Obj): PostRecord | null {
  const code = str(o.code);
  const u = o.user ?? o.owner;
  if (!code || !isObj(u) || !u.username) return null;
  if (!('like_count' in o) && !('play_count' in o) && !('comment_count' in o)) return null;
  const pk = str(o.pk ?? o.id).split('_')[0];
  const img = Array.isArray(o.image_versions2?.candidates) ? o.image_versions2.candidates[0] : null;
  const vid = Array.isArray(o.video_versions) ? o.video_versions[0] : null;
  const isReel = str(o.product_type) === 'clips';
  return {
    pk,
    code,
    username: str(u.username),
    full_name: str(u.full_name),
    user_pk: str(u.pk ?? u.id),
    is_verified: !!u.is_verified,
    profile_pic_url: str(u.profile_pic_url),
    text: str(o.caption?.text),
    like_count: num(o.like_count),
    reply_count: num(o.comment_count),
    repost_count: num(o.media_repost_count),
    quote_count: null,
    reshare_count: null,
    play_count: num(o.play_count) ?? num(o.ig_play_count) ?? num(o.view_count),
    taken_at: time(num(o.taken_at)),
    is_reply: false,
    media_type: num(o.media_type),
    product_type: productLabel(o),
    is_paid_partnership: !!o.is_paid_partnership,
    location: str(o.location?.name),
    duration: duration(o),
    audio: audio(o),
    tagged_users: Array.isArray(o.usertags?.in) ? o.usertags.in.map((t: Obj) => str(t?.user?.username)).filter(Boolean).join(' ') : '',
    coauthors: Array.isArray(o.coauthor_producers) ? o.coauthor_producers.map((u: Obj) => str(u?.username)).filter(Boolean).join(' ') : '',
    carousel_count: num(o.carousel_media_count),
    thumb_url: thumbSrc(o),
    image_url: str(img?.url),
    video_url: str(vid?.url),
    has_link_preview: false,
    link_url: '',
    link_title: '',
    reply_control: '',
    original_width: num(o.original_width),
    original_height: num(o.original_height),
    url: `https://www.instagram.com/${isReel ? 'reel' : 'p'}/${code}/`,
  };
}

/** 댓글 하나 → 게시물 모양의 행. 캡션(type 1)은 댓글이 아니다 */
export function toComment(o: Obj, postCode: string | null): PostRecord | null {
  const u = o.user;
  if (!isObj(u) || !u.username || typeof o.text !== 'string' || !('created_at' in o)) return null;
  const type = num(o.type);
  if (type === 1 || !('comment_like_count' in o || 'child_comment_count' in o || type === 0 || type === 2)) return null;
  const pk = str(o.pk ?? o.id);
  if (!pk) return null;
  return {
    pk,
    code: postCode ?? '',
    username: str(u.username),
    full_name: str(u.full_name),
    user_pk: str(u.pk ?? u.id),
    is_verified: !!u.is_verified,
    profile_pic_url: str(u.profile_pic_url),
    text: o.text,
    like_count: num(o.comment_like_count),
    reply_count: num(o.child_comment_count) ?? (type === 2 ? null : 0),
    repost_count: null,
    quote_count: null,
    reshare_count: null,
    taken_at: time(num(o.created_at_utc) ?? num(o.created_at)),
    is_reply: type === 2 || !!o.parent_comment_id,
    media_type: null,
    image_url: '',
    video_url: '',
    has_link_preview: false,
    link_url: '',
    link_title: '',
    reply_control: '',
    original_width: null,
    original_height: null,
    url: postCode ? `https://www.instagram.com/p/${postCode}/c/${pk}/` : profileUrl(str(u.username)),
  };
}

function uniq<T extends { pk: string; username?: string; code?: string }>(items: Iterable<T | null>, key: (t: T) => string): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    if (!it) continue;
    const k = key(it);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

export function extractUsers(json: unknown): UserRecord[] {
  return uniq([...walk(json)].map(toUser), (u) => u.pk || u.username);
}

export function extractPosts(json: unknown): PostRecord[] {
  return uniq([...walk(json)].map(toPost), (p) => p.pk || p.code);
}

export function extractComments(json: unknown, postCode: string | null): PostRecord[] {
  return uniq([...walk(json)].map((o) => toComment(o, postCode)), (p) => p.pk);
}

/** 서버 렌더링으로 박혀 있는 JSON (첫 화면 게시물 등) */
export function parseEmbeddedJson(doc: Document): unknown[] {
  const out: unknown[] = [];
  for (const s of doc.querySelectorAll<HTMLScriptElement>('script[type="application/json"]')) {
    const t = s.textContent || '';
    if (!t.includes('"username"')) continue;
    try {
      out.push(JSON.parse(t));
    } catch {
      /* ignore */
    }
  }
  return out;
}

export { parseResponseText } from '../threads/extract';
