/**
 * AI한테 넘기기: 잘 터진 글 + 통계 + 요청문을 한 덩어리 마크다운으로.
 * 확장은 PC에 어떤 AI 앱이 깔렸는지 알 수 없으니, 클립보드에 복사하고 웹 AI를 열어 주거나 .md 파일로 저장한다.
 * API 호출 없음 → 비용 0, 데이터도 사용자가 붙여 넣는 곳으로만 간다.
 */
import { IS_IG, PRODUCT, WORD } from './platform';
import { DAY_LABEL, engagement, firstLine, hookPatterns, postStats } from './analysis';
import type { Row } from './types';
import { utcToLocal } from './time';

export type AiTask = 'analyze' | 'write' | 'plan';

export const AI_TASKS: { value: AiTask; label: string; hint: string }[] = [
  { value: 'analyze', label: '공통점 분석', hint: '잘 터진 글의 첫 줄·길이·말투·구성 공통점' },
  { value: 'write', label: '내 주제로 쓰기', hint: '형식만 빌려 내 주제로 새 글 5개' },
  { value: 'plan', label: '2주 계획', hint: '올릴 주제 10개와 시간표' },
];

export const AI_SITES = [
  // 버튼 색은 각 서비스 색: ChatGPT 흰색, Claude 주황. 우리 형광펜보다 튀지 않게 주황을 한 톤 눌렀다
  { id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com/', className: 'border border-foreground/20 bg-white text-black hover:bg-neutral-100' },
  { id: 'claude', label: 'Claude', url: 'https://claude.ai/new', className: 'border border-transparent bg-[#C8735A] text-white hover:bg-[#B4634B]' },
] as const;

const fmt = (n: number) => Math.round(n).toLocaleString('ko-KR');
const oneLine = (t: string, max: number) => {
  const s = t.replace(/\s*\n+\s*/g, ' / ').replace(/\|/g, '｜').trim();
  return s.length > max ? s.slice(0, max) + '…' : s;
};

/** "스레드 글" / "인스타 게시물" */
const POSTS = IS_IG ? '인스타 게시물' : '스레드 글';

function request(task: AiTask, who: string, topic: string): string {
  if (task === 'write') {
    const t = topic.trim() || '(여기에 내 주제를 적어 주세요)';
    return [
      `아래는 ${who}의 ${POSTS}을 반응이 좋은 순으로 정리한 데이터야.`,
      `이 글들의 **형식**(첫 줄 훅, 길이, 줄바꿈, 말투, 마무리)만 빌려서 "${t}" 주제로 ${IS_IG ? '인스타 게시물 캡션' : '스레드 글'} 5개를 써 줘.`,
      '- 내용과 문장은 베끼지 말고 형식만 참고해',
      '- 5개의 첫 줄은 서로 다른 패턴으로 (숫자, 질문, 경험담, 반전, 방법)',
      '- 각 글 아래에 어떤 잘된 글의 형식을 빌렸는지 한 줄로 적어 줘',
    ].join('\n');
  }
  if (task === 'plan') {
    return [
      `아래는 ${who}의 ${POSTS}을 반응이 좋은 순으로 정리한 데이터야. 반응이 좋았던 요일·시간도 같이 있어.`,
      '이걸 바탕으로 다음 2주 동안 올릴 글 계획을 표로 짜 줘.',
      '- 칸: 날짜, 요일, 올릴 시간, 주제, 첫 줄 초안, 참고한 잘된 글 순위',
      '- 10개, 반응 좋았던 시간대 위주로',
      '- 마지막에 이 계정에서 피해야 할 패턴 3가지도 적어 줘',
    ].join('\n');
  }
  return [
    `아래는 ${who}의 ${POSTS}을 반응이 좋은 순으로 정리한 데이터야.`,
    '잘 터진 글들의 공통점을 분석해 줘.',
    '1. 첫 줄(훅) 패턴 5가지와 각 예시',
    '2. 길이·줄바꿈·말투·마무리 방식의 특징',
    '3. 반응이 낮은 글과 무엇이 달랐는지',
    '4. 이 계정 형식을 내 글에 적용할 때 체크리스트 5줄',
  ].join('\n');
}

/** 마크다운 한 덩어리: 요청문 → 요약 통계 → 첫 줄 패턴 → 글 표 */
export function buildAiPack(rows: Row[], o: { who: string; task: AiTask; topic?: string; limit: number }): string {
  const sorted = [...rows].sort((a, b) => engagement(b.data) - engagement(a.data));
  const picked = sorted.slice(0, o.limit);
  const st = postStats(rows);
  const pats = hookPatterns(rows).filter((p) => p.lift >= 1.2).slice(0, 5);

  const lines: string[] = [];
  lines.push(`# ${o.who} ${POSTS} 분석 자료`, '', '## 요청', request(o.task, o.who, o.topic ?? ''), '');
  lines.push('## 요약');
  lines.push(`- 모은 글 ${fmt(st.total)}개 중 반응 상위 ${picked.length}개를 아래 표에 담았어`);
  lines.push(`- 평균 좋아요 ${fmt(st.avgLike)} · 평균 ${WORD.reply} ${fmt(st.avgReply)} · 반응 중앙값 ${fmt(st.medianEngagement)} (반응 = 좋아요 + ${IS_IG ? '댓글·리포스트' : '답글·리포스트·인용'} ×2)`);
  if (st.bestSlots.length) lines.push(`- 반응 좋았던 시간: ${st.bestSlots.slice(0, 3).map((s) => `${DAY_LABEL[s.day]}요일 ${s.hour}시(평균 ${fmt(s.avg)})`).join(', ')}`);
  if (pats.length) {
    lines.push('', '## 잘 터진 첫 줄 패턴 (규칙으로 센 값)');
    for (const p of pats) lines.push(`- ${p.label}: ${p.count}개, 나머지 글보다 반응 ${p.lift.toFixed(1)}배`);
  }
  // 인스타는 조회수(릴스)와 종류(릴스·사진·여러 장)가 반응을 크게 가른다
  const third = IS_IG ? '조회수' : '리포스트';
  lines.push('', '## 글 (반응 높은 순)', '', `| 순위 | 좋아요 | ${WORD.reply} | ${third} |${IS_IG ? ' 종류 |' : ''} 작성 시각 | 첫 줄 | 본문 |`, `|---|---|---|---|${IS_IG ? '---|' : ''}---|---|---|`);
  picked.forEach((r, i) => {
    const d = r.data;
    const thirdVal = IS_IG ? (d.play_count == null ? '-' : fmt(Number(d.play_count))) : fmt(Number(d.repost_count ?? 0));
    lines.push(
      `| ${i + 1} | ${fmt(Number(d.like_count ?? 0))} | ${fmt(Number(d.reply_count ?? 0))} | ${thirdVal} |${IS_IG ? ` ${String(d.product_type ?? '')} |` : ''} ${utcToLocal(String(d.taken_at ?? '')).slice(0, 16)} | ${oneLine(firstLine(d), 60)} | ${oneLine(String(d.text ?? ''), 400)} |`,
    );
  });
  lines.push('', `_${PRODUCT}로 정리한 자료_`);
  return lines.join('\n');
}
