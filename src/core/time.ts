/**
 * 시각은 UTC 'YYYY-MM-DD HH:mm:ss'로 저장한다(분석·정렬이 시간대에 흔들리지 않게).
 * 사람이 보는 곳(표·엑셀·AI 자료)에서만 내 컴퓨터 시간(한국이면 +9시간)으로 바꿔 보여 준다.
 */
export const TIME_KEYS = new Set(['taken_at', 'collected_at']);

const UTC_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/;

export function utcToLocal(s: string): string {
  if (!UTC_RE.test(s)) return s;
  const d = new Date(s.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return s;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 칸 값: 시각 칸이면 내 시간으로, 아니면 그대로 */
export const showValue = (key: string, v: unknown): unknown => (TIME_KEYS.has(key) && typeof v === 'string' ? utcToLocal(v) : v);
