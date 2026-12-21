/**
 * MAIN world에서 실행. 페이지의 fetch / XHR을 감싸 데이터 응답 본문을
 * CustomEvent로 ISOLATED world(콘텐츠 스크립트)에 넘긴다.
 * 페이지 동작은 바꾸지 않는다 (응답 clone만 읽음).
 *
 * 콘텐츠 스크립트는 페이지가 다 뜬 뒤(document_idle)에 붙어서, 그 전에 온 응답(인스타 계정 정보 등)은 놓친다.
 * 그래서 최근 응답 몇 개를 여기 쥐고 있다가 콘텐츠 스크립트가 `${NS}:replay` 를 보내면 다시 보낸다.
 */
import { NS } from '@/core/messages';

/** 스레드: GraphQL 응답만 */
export const isGraphql = (url: string) => /\/api\/graphql|\/graphql\/query/.test(url);

function friendlyName(body: unknown): string {
  try {
    if (typeof body === 'string') {
      return new URLSearchParams(body).get('fb_api_req_friendly_name') ?? '';
    }
    if (body instanceof URLSearchParams) return body.get('fb_api_req_friendly_name') ?? '';
    if (body instanceof FormData) return String(body.get('fb_api_req_friendly_name') ?? '');
  } catch {
    /* ignore */
  }
  return '';
}

const KEEP = 40;
const KEEP_BYTES = 16 * 1024 * 1024;
const recent: { url: string; name: string; text: string }[] = [];
let recentBytes = 0;

function dispatch(url: string, name: string, text: string) {
  document.dispatchEvent(new CustomEvent(`${NS}:graphql`, { detail: JSON.stringify({ url, name, text }) }));
}

function emit(url: string, name: string, text: string) {
  // JSON이 아닌 응답(영상 조각 등)은 버린다
  if (!/^\s*(for \(;;\);)?[[{]/.test(text.slice(0, 20))) return;
  recent.push({ url, name, text });
  recentBytes += text.length;
  while (recent.length > KEEP || recentBytes > KEEP_BYTES) recentBytes -= recent.shift()!.text.length;
  dispatch(url, name, text);
}

export function installInterceptor(isWanted: (url: string) => boolean = isGraphql) {
  const w = window as any;
  if (w[`${NS}_installed`]) return;
  w[`${NS}_installed`] = true;
  document.addEventListener(`${NS}:replay`, () => {
    for (const r of recent) dispatch(r.url, r.name, r.text);
  });

  const origFetch = window.fetch;
  window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    const res = await origFetch.call(this, input, init);
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (isWanted(url)) {
        const name = friendlyName(init?.body);
        res
          .clone()
          .text()
          .then((t) => emit(url, name, t))
          .catch(() => {});
      }
    } catch {
      /* never break the page */
    }
    return res;
  };

  const XHR = XMLHttpRequest.prototype;
  const origOpen = XHR.open;
  const origSend = XHR.send;
  XHR.open = function (this: XMLHttpRequest & { __kxUrl?: string }, method: string, url: string | URL, ...rest: any[]) {
    this.__kxUrl = typeof url === 'string' ? url : url.href;
    return (origOpen as any).call(this, method, url, ...rest);
  };
  XHR.send = function (this: XMLHttpRequest & { __kxUrl?: string }, body?: Document | XMLHttpRequestBodyInit | null) {
    const url = this.__kxUrl ?? '';
    if (isWanted(url)) {
      const name = friendlyName(body);
      this.addEventListener('load', () => {
        try {
          if (this.responseType === '' || this.responseType === 'text') emit(url, name, this.responseText);
        } catch {
          /* ignore */
        }
      });
    }
    return origSend.call(this, body as any);
  };
}
