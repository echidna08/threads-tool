/**
 * 스레드 GraphQL / 서버 렌더링 JSON에서 사용자·게시물 객체를 일반 탐색으로 뽑아낸다.
 * 쿼리 이름이나 경로에 의존하지 않아 내부 API가 바뀌어도 필드명만 유지되면 동작한다.
 */
import type { PostRecord, UserRecord } from '@/core/types';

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
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

export function toUser(o: Obj): UserRecord | null {
  const username = str(o.username);
  if (!username) return null;
  const pk = str(o.pk ?? o.id);
  const fs = isObj(o.friendship_status) ? o.friendship_status : {};
  const hd = Array.isArray(o.hd_profile_pic_versions) ? o.hd_profile_pic_versions : [];
  const bioLinks = Array.isArray(o.bio_links) ? o.bio_links.map((l: Obj) => str(l?.url)).filter(Boolean) : [];
  return {
    username,
    full_name: str(o.full_name),
    pk,
    is_verified: !!o.is_verified,
    is_private: !!(o.text_post_app_is_private ?? o.is_private),
    follower_count: num(o.follower_count),
    biography: str(o.biography ?? o.text_post_app_biography),
    profile_pic_url: str(o.profile_pic_url),
    hd_profile_pic_url: hd.length ? str(hd[hd.length - 1]?.url) : '',
    bio_links: bioLinks.join(' '),
    followed_by: bool(fs.followed_by),
    following: bool(fs.following),
    outgoing_request: bool(fs.outgoing_request),
    has_onboarded: bool(o.has_onboarded_to_text_post_app),
    transparency_label: str(o.transparency_label),
    url: `https://www.threads.com/@${username}`,
  };
}

function captionText(o: Obj): string {
  const direct = o.caption?.text;
  if (typeof direct === 'string' && direct) return direct;
  const frags = o.text_post_app_info?.text_fragments?.fragments;
  if (Array.isArray(frags)) {
    return frags.map((f: Obj) => f.plaintext ?? f.link_fragment?.display_text ?? f.mention_fragment?.plaintext ?? '').join('');
  }
  return '';
}

const REPLY_CONTROL: Record<number, string> = { 0: '모두', 1: '팔로워만', 2: '언급된 사람만', 3: '팔로우하는 사람만' };

export function toPost(o: Obj): PostRecord | null {
  const u = o.user;
  if (!isObj(u) || !u.username) return null;
  const code = str(o.code);
  const pk = str(o.pk ?? o.id);
  if (!code && !pk) return null;
  if (!('text_post_app_info' in o) && !('caption' in o) && !('like_count' in o)) return null;
  const info = isObj(o.text_post_app_info) ? o.text_post_app_info : {};
  const taken = num(o.taken_at);
  const link = isObj(info.link_preview_attachment) ? info.link_preview_attachment : null;
  const img = Array.isArray(o.image_versions2?.candidates) ? o.image_versions2.candidates[0] : null;
  const vid = Array.isArray(o.video_versions) ? o.video_versions[0] : null;
  const rc = num(info.reply_control);
  return {
    pk,
    code,
    username: str(u.username),
    full_name: str(u.full_name),
    user_pk: str(u.pk ?? u.id),
    is_verified: !!u.is_verified,
    profile_pic_url: str(u.profile_pic_url),
    text: captionText(o),
    like_count: num(o.like_count),
    reply_count: num(info.direct_reply_count),
    repost_count: num(info.repost_count),
    quote_count: num(info.quote_count),
    reshare_count: num(info.reshare_count),
    taken_at: taken ? new Date(taken * 1000).toISOString().replace('T', ' ').slice(0, 19) : '',
    is_reply: !!info.is_reply,
    media_type: num(o.media_type),
    image_url: str(img?.url),
    video_url: str(vid?.url),
    has_link_preview: !!link,
    link_url: str(link?.url),
    link_title: str(link?.title),
    reply_control: rc == null ? '' : (REPLY_CONTROL[rc] ?? String(rc)),
    original_width: num(o.original_width),
    original_height: num(o.original_height),
    url: code ? `https://www.threads.com/@${u.username}/post/${code}` : '',
  };
}

export function extractUsers(json: unknown): UserRecord[] {
  const out: UserRecord[] = [];
  const seen = new Set<string>();
  for (const o of walk(json)) {
    if ('text_post_app_info' in o || 'caption' in o) continue;
    const u = toUser(o);
    if (!u) continue;
    const key = u.pk || u.username;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(u);
  }
  return out;
}

export function extractPosts(json: unknown): PostRecord[] {
  const out: PostRecord[] = [];
  const seen = new Set<string>();
  for (const o of walk(json)) {
    const p = toPost(o);
    if (!p) continue;
    const key = p.pk || p.code;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/**
 * 인용 목록 (게시물 오른쪽 "인용" 패널과 더 보기 창).
 * 일반 게시물 객체가 아니라 알림형 항목으로 온다:
 *   { __typename: 'XDTFeedbackHubItem', actor: {사용자}, extra: { icon_name: 'quote', content: 본문, context: 이름 },
 *     destination: 'media?id=<글pk>_<작성자pk>&shortcode=<코드>', timestamp }
 * 반응 수는 없다.
 */
export function extractQuotes(json: unknown): PostRecord[] {
  const out: PostRecord[] = [];
  const seen = new Set<string>();
  for (const o of walk(json)) {
    const extra = o.extra;
    const actor = o.actor;
    if (!isObj(extra) || !isObj(actor) || extra.icon_name !== 'quote' || !actor.username) continue;
    const dest = str(o.destination);
    const q = new URLSearchParams(dest.includes('?') ? dest.slice(dest.indexOf('?') + 1) : '');
    const code = q.get('shortcode') ?? '';
    const pk = (q.get('id') ?? '').split('_')[0] || str(o.pk);
    const key = pk || code;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const ts = num(o.timestamp);
    const username = str(actor.username);
    out.push({
      pk,
      code,
      username,
      full_name: str(extra.context),
      user_pk: str(actor.pk ?? actor.id),
      is_verified: !!actor.is_verified,
      profile_pic_url: str(actor.profile_pic_url),
      text: str(extra.content),
      like_count: null,
      reply_count: null,
      repost_count: null,
      quote_count: null,
      reshare_count: null,
      taken_at: ts ? new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19) : '',
      is_reply: false,
      media_type: null,
      image_url: '',
      video_url: '',
      has_link_preview: false,
      link_url: '',
      link_title: '',
      reply_control: '',
      original_width: null,
      original_height: null,
      url: code ? `https://www.threads.com/@${username}/post/${code}` : '',
    });
  }
  return out;
}

/**
 * 게시물 페이지 HTML에서 그 글의 조회수 (화면의 "조회 N회"와 같은 값).
 * 목록 응답엔 없고 글 페이지에만 따로 실려 온다:
 *   "media":{"text_post_app_info":{"impression_count":676775,"id":"XDTTextPostAppMediaInfo:…"},"id":"<글pk>_<작성자pk>",...}
 */
export function parsePostViews(html: string, pk?: string): number | null {
  const tagged = [...html.matchAll(/"impression_count":(\d+)[^{}]{0,80}\},"id":"(\d+)_\d+"/g)];
  if (pk && tagged.length) {
    const mine = tagged.find((m) => m[2] === pk);
    return mine ? Number(mine[1]) : null; // 다른 글의 값만 있으면 버린다
  }
  const m = tagged[0] ?? html.match(/"impression_count":(\d+)/);
  return m ? Number(m[1]) : null;
}

/** 프로필 페이지 HTML에서 최근 30일 계정 조회수와 집계 기간. 공개하지 않는 계정은 null */
export function parseProfileViews(html: string): { count: number; period: string } | null {
  const m = html.match(/"text_post_app_public_view_count":"?(\d+)"?/);
  if (!m) return null;
  const from = html.match(/"text_post_app_public_view_count_start_date_str":"([^"]*)"/)?.[1] ?? '';
  const to = html.match(/"text_post_app_public_view_count_end_date_str":"([^"]*)"/)?.[1] ?? '';
  return { count: Number(m[1]), period: from && to ? `${from} ~ ${to}` : '' };
}

/** 페이지에 서버 렌더링으로 박혀 있는 Relay 프리로드 JSON들을 파싱 */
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

/** 스트리밍 응답(여러 JSON이 줄바꿈으로 이어짐)도 처리 */
export function parseResponseText(text: string): unknown[] {
  const trimmed = text.replace(/^for \(;;\);/, '').trim();
  if (!trimmed) return [];
  try {
    return [JSON.parse(trimmed)];
  } catch {
    const out: unknown[] = [];
    for (const line of trimmed.split('\n')) {
      const l = line.trim();
      if (!l) continue;
      try {
        out.push(JSON.parse(l));
      } catch {
        /* skip */
      }
    }
    return out;
  }
}
