/**
 * 프로필 사진 작은 사본(64px).
 * 스레드 사진 주소는 며칠 뒤 만료되고("URL signature expired"), 확장 화면에서는 아예 막히기도 한다(ERR_BLOCKED_BY_RESPONSE).
 * 그래서 사진이 잘 열리는 스레드 탭 안(콘텐츠 스크립트)에서 모을 때 작게 줄여 data URL로 만들고,
 * 백그라운드가 확장 저장소(thumbs 표)에 넣는다. 얼굴 벽·리드 찾기·저장된 데이터 동그라미는 이 사본만 쓴다.
 * 작업마다 앞쪽 PER_JOB 명까지만 (벽에 보이는 범위) 만들어 용량과 요청 수를 줄인다.
 *
 * 게시물 썸네일(인스타)도 같은 길로: 키는 `m:<게시물 pk>`, 가로 160px 비율 유지, JPEG (엑셀에 그림으로 넣으려고. 엑셀은 webp를 못 읽는다).
 * 페이지가 이미 불러온 이미지 서버(CDN)에서 받으므로 인스타 API 요청은 늘지 않는다.
 */

const SIZE = 64;
const PER_JOB = 400;
const MEDIA_PER_JOB = 600;
const MEDIA_W = 160;
/** 9:16 릴스 커버까지 */
const MEDIA_MAX_H = 284;

export const mediaThumbKey = (pk: string) => `m:${pk}`;
const CONCURRENCY = 3;
const BATCH = 20;

export interface ThumbItem {
  u: string;
  d: string;
}

/**
 * 사진을 받아 작은 data URL로.
 * - 프로필 사진(기본): 가운데를 정사각형으로 잘라 64px webp (보통 1~2KB)
 * - 게시물 썸네일(media): 가로 160px, 비율 유지(세로 최대 284px), JPEG (보통 6~12KB)
 */
export async function makeThumb(url: string, kind: 'face' | 'media' = 'face'): Promise<string | null> {
  try {
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    let canvas: OffscreenCanvas;
    if (kind === 'media') {
      const h = Math.min(MEDIA_MAX_H, Math.round((bmp.height / bmp.width) * MEDIA_W));
      // 너무 긴 이미지는 가운데를 잘라 세로 최대 높이에 맞춘다
      const srcH = Math.min(bmp.height, Math.round((h / MEDIA_W) * bmp.width));
      canvas = new OffscreenCanvas(MEDIA_W, h);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bmp, 0, (bmp.height - srcH) / 2, bmp.width, srcH, 0, 0, MEDIA_W, h);
    } else {
      canvas = new OffscreenCanvas(SIZE, SIZE);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const s = Math.min(bmp.width, bmp.height);
      ctx.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, SIZE, SIZE);
    }
    bmp.close();
    const blob = await canvas.convertToBlob(kind === 'media' ? { type: 'image/jpeg', quality: 0.8 } : { type: 'image/webp', quality: 0.75 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${blob.type};base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

/** 작업 하나 동안 쓰는 줄. 만든 사본은 BATCH 개씩 sink 로 넘긴다 */
export function createThumbQueue(sink: (items: ThumbItem[]) => void) {
  const queue: { u: string; url: string; kind: 'face' | 'media' }[] = [];
  const seen = new Set<string>();
  let out: ThumbItem[] = [];
  let active = 0;
  let rows = 0;
  let media = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!out.length) return;
    sink(out);
    out = [];
  };
  const pump = () => {
    while (active < CONCURRENCY && queue.length) {
      const it = queue.shift()!;
      active++;
      makeThumb(it.url, it.kind)
        .then((d) => {
          if (!d) return;
          out.push({ u: it.u, d });
          if (out.length >= BATCH) flush();
          else if (!timer) timer = setTimeout(flush, 800);
        })
        .finally(() => {
          active--;
          pump();
        });
    }
  };
  const add = (u: string | null | undefined, url: string | null | undefined, kind: 'face' | 'media' = 'face') => {
    if (!u || !url || seen.has(u)) return;
    seen.add(u);
    queue.push({ u, url, kind });
    pump();
  };

  return {
    /** 화면 주인(누구 명단인지) 사진: 개수 제한 없이 */
    add,
    /** 수집된 행: 작업당 PER_JOB 명까지 */
    addRows(list: { data: Record<string, unknown> }[]) {
      // 게시물 썸네일 (인스타 게시물·릴스 행에 thumb_url 이 있다)
      for (const r of list) {
        const pk = String(r.data.pk ?? '');
        const url = String(r.data.thumb_url ?? '');
        if (!pk || !url || media >= MEDIA_PER_JOB) continue;
        media++;
        add(mediaThumbKey(pk), url, 'media');
      }
      for (const r of list) {
        if (rows >= PER_JOB) return;
        const u = String(r.data.username ?? '');
        const url = String(r.data.profile_pic_url ?? '');
        if (!u || !url || seen.has(u)) continue;
        rows++;
        add(u, url);
      }
    },
    flush,
  };
}
