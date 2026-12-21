import { installInterceptor } from '@/platforms/interceptor';

/** 인스타는 GraphQL 말고도 /api/v1/ 로 목록(팔로워·댓글·좋아요)을 받는다 */
const isWanted = (url: string) => /\/api\/graphql|\/graphql\/query|\/api\/v1\//.test(url);

export default defineContentScript({
  matches: ['https://www.instagram.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installInterceptor(isWanted);
  },
});
