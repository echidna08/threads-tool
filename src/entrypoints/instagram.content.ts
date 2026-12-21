import { Collector } from '@/platforms/instagram/collector';

export default defineContentScript({
  matches: ['https://www.instagram.com/*'],
  runAt: 'document_idle',
  main() {
    new Collector();
  },
});
