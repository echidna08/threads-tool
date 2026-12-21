/**
 * 모은 데이터 위에서 돌아가는 분석. 전부 로컬, 서버 없음.
 * - 리드 점수: 소개글·팔로워 수·링크·연락처로 "장사하는 계정"인지 점수화
 * - 게시물 통계: 요일×시간대 반응, TOP 글, 첫 줄 훅
 * - 계정 비교: 두 리스트의 교집합/차집합
 * - 추첨: 조건 걸고 무작위 N명
 */
import type { Row } from './types';

type Data = Record<string, unknown>;
const s = (v: unknown) => (v == null ? '' : String(v));
const n = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

/* ───────── 리드 점수 ───────── */

export type LeadTag = '셀러' | '마케팅' | '연락처' | '인플루언서' | '인증' | '링크';

const SELLER_WORDS = ['공구', '공동구매', '쇼핑몰', '스토어', '스마트스토어', '판매', '도매', '사입', '브랜드', '대표', '창업', '수입', '소싱', '셀러', '마켓', '자사몰', '오픈마켓', '쿠팡', '네이버'];
const MARKETING_WORDS = ['마케팅', '대행', '광고', '협찬', '콜라보', '제휴', '비즈니스', '컨설팅', '강의', '클래스', '코칭', '에이전시', '브랜딩', 'pr'];
const CONTACT_WORDS = ['문의', '카톡', '오픈채팅', '오픈톡', 'dm', '디엠', '메일', 'mail', '@gmail', '@naver', '연락', '상담', 'contact'];

export interface Lead {
  score: number;
  tags: LeadTag[];
}

export function leadScore(d: Data): Lead {
  const bio = (s(d.biography) + ' ' + s(d.full_name)).toLowerCase();
  const followers = n(d.follower_count);
  const tags: LeadTag[] = [];
  let score = 0;

  const hit = (words: string[]) => words.filter((w) => bio.includes(w)).length;
  const seller = hit(SELLER_WORDS);
  const mk = hit(MARKETING_WORDS);
  const contact = hit(CONTACT_WORDS);

  if (seller) {
    tags.push('셀러');
    score += Math.min(3, seller) + 1;
  }
  if (mk) {
    tags.push('마케팅');
    score += Math.min(2, mk);
  }
  if (contact) {
    tags.push('연락처');
    score += 2;
  }
  if (s(d.bio_links)) {
    tags.push('링크');
    score += 1;
  }
  if (followers >= 100000) {
    tags.push('인플루언서');
    score += 3;
  } else if (followers >= 10000) {
    tags.push('인플루언서');
    score += 2;
  } else if (followers >= 1000) score += 1;
  if (d.is_verified === true) {
    tags.push('인증');
    score += 1;
  }
  return { score: Math.min(10, score), tags };
}

export interface LeadPreset {
  id: string;
  label: string;
  hint: string;
  test: (lead: Lead, d: Data) => boolean;
}

export const LEAD_PRESETS: LeadPreset[] = [
  { id: 'all', label: '전부', hint: '점수순으로 전부', test: () => true },
  { id: 'seller', label: '셀러·브랜드', hint: '소개글에 공구, 쇼핑몰, 대표 같은 말이 있는 계정', test: (l) => l.tags.includes('셀러') },
  { id: 'contact', label: '협업 가능', hint: '문의처(카톡, 메일, DM)를 적어 둔 계정', test: (l) => l.tags.includes('연락처') || l.tags.includes('링크') },
  { id: 'influencer', label: '인플루언서 1만+', hint: '팔로워 1만 명 이상', test: (_l, d) => n(d.follower_count) >= 10000 },
  { id: 'micro', label: '마이크로 1천~1만', hint: '팔로워 1천~1만. 협찬 단가가 낮고 반응이 좋은 구간', test: (_l, d) => n(d.follower_count) >= 1000 && n(d.follower_count) < 10000 },
  { id: 'hot', label: '점수 5 이상', hint: '여러 신호가 겹치는 계정', test: (l) => l.score >= 5 },
];

/* ───────── 게시물 통계 ───────── */

export const engagement = (d: Data) => n(d.like_count) + n(d.reply_count) * 2 + n(d.repost_count) * 2 + n(d.quote_count) * 2;

export interface PostStats {
  total: number;
  replies: number;
  avgLike: number;
  avgReply: number;
  avgEngagement: number;
  medianEngagement: number;
  /** [요일 0~6][시간 0~23] = { count, sum } */
  heat: { count: number; sum: number }[][];
  bestSlots: { day: number; hour: number; avg: number; count: number }[];
  top: Row[];
  hooks: { text: string; engagement: number; row: Row }[];
  byDay: { day: number; count: number; avg: number }[];
}

export const DAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'];

export function postStats(rows: Row[]): PostStats {
  const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ count: 0, sum: 0 })));
  let like = 0,
    reply = 0,
    eng = 0,
    replies = 0;
  const engs: number[] = [];
  for (const r of rows) {
    const d = r.data;
    const e = engagement(d);
    engs.push(e);
    like += n(d.like_count);
    reply += n(d.reply_count);
    eng += e;
    if (d.is_reply === true) replies++;
    const t = s(d.taken_at);
    if (t) {
      // taken_at 은 UTC 'YYYY-MM-DD HH:mm:ss' → 로컬 시간으로
      const dt = new Date(t.replace(' ', 'T') + 'Z');
      if (!Number.isNaN(dt.getTime())) {
        const cell = heat[dt.getDay()][dt.getHours()];
        cell.count++;
        cell.sum += e;
      }
    }
  }
  const total = rows.length || 1;
  const sorted = [...engs].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;

  const slots: PostStats['bestSlots'] = [];
  heat.forEach((row, day) => row.forEach((c, hour) => c.count >= 2 && slots.push({ day, hour, avg: c.sum / c.count, count: c.count })));
  slots.sort((a, b) => b.avg - a.avg);

  const byDay = heat.map((row, day) => {
    const count = row.reduce((a, c) => a + c.count, 0);
    const sum = row.reduce((a, c) => a + c.sum, 0);
    return { day, count, avg: count ? sum / count : 0 };
  });

  const top = [...rows].sort((a, b) => engagement(b.data) - engagement(a.data)).slice(0, 10);
  const hooks = top
    .map((row) => ({ text: s(row.data.text).split('\n')[0].trim().slice(0, 60), engagement: engagement(row.data), row }))
    .filter((h) => h.text);

  return {
    total: rows.length,
    replies,
    avgLike: like / total,
    avgReply: reply / total,
    avgEngagement: eng / total,
    medianEngagement: median,
    heat,
    bestSlots: slots.slice(0, 5),
    top,
    hooks,
    byDay,
  };
}

/* ───────── 조회수·영상 길이 (인스타 릴스) ───────── */

export interface LengthBucket {
  label: string;
  count: number;
  /** 조회수가 있으면 평균 조회수, 없으면 평균 반응 */
  avg: number;
}

export interface ViewStats {
  /** 조회수가 있는 글 수 */
  withViews: number;
  avgViews: number;
  /** 좋아요 ÷ 조회수 (조회수가 있는 글만, 0~1) */
  likeRate: number;
  /** 조회수 기준으로 볼지 (절반 넘게 조회수가 있을 때) */
  byViews: boolean;
  /** 영상 길이별 (길이가 있는 글이 3개 이상일 때만) */
  lengths: LengthBucket[];
  topByViews: Row[];
}

const LENGTHS: { label: string; max: number }[] = [
  { label: '15초 이하', max: 15 },
  { label: '15~30초', max: 30 },
  { label: '30~60초', max: 60 },
  { label: '1분 넘게', max: Infinity },
];

export function viewStats(rows: Row[]): ViewStats {
  const viewed = rows.filter((r) => typeof r.data.play_count === 'number');
  const views = viewed.reduce((a, r) => a + n(r.data.play_count), 0);
  const likes = viewed.reduce((a, r) => a + n(r.data.like_count), 0);
  const byViews = viewed.length > 0 && viewed.length * 2 >= rows.length;
  const timed = rows.filter((r) => typeof r.data.duration === 'number' && n(r.data.duration) > 0);
  const lengths =
    timed.length >= 3
      ? LENGTHS.map((b, i) => {
          const min = i ? LENGTHS[i - 1].max : 0;
          const inB = timed.filter((r) => n(r.data.duration) > min && n(r.data.duration) <= b.max);
          const score = (r: Row) => (byViews ? n(r.data.play_count) : engagement(r.data));
          return { label: b.label, count: inB.length, avg: inB.length ? inB.reduce((a, r) => a + score(r), 0) / inB.length : 0 };
        })
      : [];
  return {
    withViews: viewed.length,
    avgViews: viewed.length ? views / viewed.length : 0,
    likeRate: views ? likes / views : 0,
    byViews,
    lengths,
    topByViews: [...viewed].sort((a, b) => n(b.data.play_count) - n(a.data.play_count)).slice(0, 10),
  };
}

/* ───────── 첫 줄 패턴: 어떤 첫 줄이 몇 배 잘 터졌나 ───────── */

export const firstLine = (d: Data) => s(d.text).split('\n')[0].trim();

interface PatternDef {
  id: string;
  label: string;
  hint: string;
  test: (line: string, d: Data) => boolean;
}

// AI 없이 규칙으로만 나눈다 (비용 0, 결과가 늘 같음)
const PATTERNS: PatternDef[] = [
  { id: 'digit', label: '숫자로 시작', hint: '"3년 동안", "10만 원으로"처럼 숫자가 맨 앞', test: (l) => /^[\d０-９]/.test(l) },
  { id: 'count', label: '숫자·목록', hint: '"5가지", "TOP 3", "2배" 같은 숫자 표현', test: (l) => /\d+\s*(가지|개|단계|년|개월|만|천|억|%|위|배|원)|top\s*\d/i.test(l) },
  { id: 'question', label: '질문형', hint: '첫 줄에 물음표', test: (l) => /[?？]/.test(l) },
  { id: 'howto', label: '방법·꿀팁', hint: '"~하는 법", "방법", "노하우", "꿀팁"', test: (l) => /(하는\s*법|방법|비법|노하우|꿀팁|팁)/.test(l) },
  { id: 'story', label: '경험담·후기', hint: '"해봤더니", "써보니", "후기"', test: (l) => /(해봤|해 봤|써봤|써 봤|했더니|해보니|후기|경험|겪)/.test(l) },
  { id: 'twist', label: '반전·강조', hint: '"사실", "아무도", "솔직히", "충격"', test: (l) => /(사실|진짜|충격|몰랐|아무도|절대|대박|미쳤|솔직히)/.test(l) },
  { id: 'emoji', label: '이모지 시작', hint: '첫 글자가 이모지', test: (l) => /^\p{Extended_Pictographic}/u.test(l) },
  { id: 'short', label: '짧은 첫 줄', hint: '15자 이하', test: (l) => l.length > 0 && l.length <= 15 },
  { id: 'long', label: '긴 첫 줄', hint: '40자 이상', test: (l) => l.length >= 40 },
  { id: 'media', label: '사진·영상', hint: '사진이나 영상이 붙은 글', test: (_l, d) => !!(s(d.image_url) || s(d.video_url)) },
  { id: 'link', label: '링크 첨부', hint: '링크 미리보기가 붙은 글', test: (_l, d) => d.has_link_preview === true },
];

export interface HookPattern {
  id: string;
  label: string;
  /** 어떤 첫 줄이 이 패턴인지 (마우스 올리면 보여 줌) */
  hint: string;
  count: number;
  avg: number;
  /** 이 패턴이 아닌 글 평균 대비 몇 배 */
  lift: number;
  examples: string[];
}

/** 패턴별로 맞는 글과 아닌 글의 평균 반응을 비교. 양쪽에 3개 이상 있어야 계산 */
export function hookPatterns(rows: Row[]): HookPattern[] {
  const out: HookPattern[] = [];
  for (const p of PATTERNS) {
    let inN = 0, inSum = 0, outN = 0, outSum = 0;
    const hits: { line: string; e: number }[] = [];
    for (const r of rows) {
      const line = firstLine(r.data);
      const e = engagement(r.data);
      if (p.test(line, r.data)) {
        inN++;
        inSum += e;
        if (line) hits.push({ line, e });
      } else {
        outN++;
        outSum += e;
      }
    }
    if (inN < 3 || outN < 3) continue;
    const avg = inSum / inN;
    const base = outSum / outN;
    out.push({
      id: p.id,
      label: p.label,
      hint: p.hint,
      count: inN,
      avg,
      lift: base > 0 ? avg / base : avg > 0 ? 9.9 : 1,
      examples: hits.sort((a, b) => b.e - a.e).slice(0, 2).map((h) => h.line.slice(0, 50)),
    });
  }
  return out.sort((a, b) => b.lift - a.lift);
}

/* ───────── 계정 비교 ───────── */

export interface Compare {
  both: Row[];
  onlyA: Row[];
  onlyB: Row[];
}

const userKey = (r: Row) => s(r.data.username).toLowerCase() || r.key;

export function compareLists(a: Row[], b: Row[]): Compare {
  const bk = new Map(b.map((r) => [userKey(r), r]));
  const ak = new Set(a.map(userKey));
  const both: Row[] = [];
  const onlyA: Row[] = [];
  for (const r of a) (bk.has(userKey(r)) ? both : onlyA).push(r);
  const onlyB = b.filter((r) => !ak.has(userKey(r)));
  return { both, onlyA, onlyB };
}

export function mergeUnique(lists: Row[][]): Row[] {
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const list of lists)
    for (const r of list) {
      const k = userKey(r);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r);
    }
  return out;
}

/* ───────── 추첨 ───────── */

export interface DrawOpts {
  count: number;
  keyword?: string;
  excludeUsernames?: string[];
  uniqueByUser?: boolean;
}

export function draw(rows: Row[], o: DrawOpts): { winners: Row[]; pool: number } {
  const kw = (o.keyword ?? '').trim().toLowerCase();
  const excl = new Set((o.excludeUsernames ?? []).map((u) => u.replace(/^@/, '').toLowerCase()));
  let pool = rows.filter((r) => {
    const u = s(r.data.username).toLowerCase();
    if (excl.has(u)) return false;
    if (kw && !(s(r.data.text) + ' ' + s(r.data.biography)).toLowerCase().includes(kw)) return false;
    return true;
  });
  if (o.uniqueByUser !== false) pool = mergeUnique([pool]);
  const arr = [...pool];
  const rnd = new Uint32Array(arr.length);
  crypto.getRandomValues(rnd);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rnd[i] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return { winners: arr.slice(0, Math.max(0, o.count)), pool: pool.length };
}
