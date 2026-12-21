import { Collector } from '@/platforms/threads/collector';

export default defineContentScript({
  matches: ['https://www.threads.com/*', 'https://www.threads.net/*'],
  runAt: 'document_idle',
  main() {
    new Collector();
  },
});
