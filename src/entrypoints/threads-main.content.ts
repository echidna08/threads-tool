import { installInterceptor } from '@/platforms/interceptor';

export default defineContentScript({
  matches: ['https://www.threads.com/*', 'https://www.threads.net/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installInterceptor();
  },
});
