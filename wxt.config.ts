import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

/**
 * 한 레포에서 두 확장을 빌드한다.
 *   스레드 추출기: npx wxt build            → .output/chrome-mv3
 *   인스타 추출기: PLATFORM=instagram npx wxt build → .output-instagram/chrome-mv3
 * 화면·저장·내보내기·로그인은 같이 쓰고, 수집기(src/platforms/<플랫폼>)와 콘텐츠 스크립트만 다르다.
 *
 * 개발용 고정 공개키: 어느 폴더·PC에서 불러와도 확장 ID가 고정된다.
 * (압축 해제 확장은 키가 없으면 폴더 경로로 ID가 정해져서, 다시 불러올 때마다 로그인 주소가 어긋났다)
 *   스레드: fakkbnhnklmfjfaefbppnopcpifkcmjk / 인스타: jkmgeelhooomcleedbkijcaflppndgal
 * 웹스토어에 올릴 zip 은 스토어가 ID를 정하므로 키를 뺀다: STORE=1 npx wxt zip
 */
const PLATFORM = process.env.PLATFORM === 'instagram' ? 'instagram' : 'threads';

const CONF = {
  threads: {
    name: '스레드 추출기 - 팔로워·게시물 엑셀 내보내기',
    short: '스레드 추출기',
    description: '스레드(Threads) 팔로워, 팔로잉, 게시물, 검색 결과를 모아 CSV·엑셀로 내보내요. 내 브라우저 안에서만 돌아가요.',
    hosts: ['https://www.threads.com/*', 'https://www.threads.net/*'],
    entrypoints: ['threads', 'threads-main'],
    publicDir: 'public',
    outDir: '.output',
    zipName: 'threads-tool',
    version: undefined as string | undefined, // package.json 버전
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA99QifmVSRz9j0rH4DAp9y7cIhVCzrwT/LeIOp8GxzzYloD22HXFK9DwfRa0tzUv9z3SpSegHhPpyT2Npl0lcL/EUaQb6WsmGc76QJSv3NvEeSYodNyne/BB7fqDItBekuimhOopjShjQ6cZl5/lsdyERxUb2uX3nJIe19d9JkuDcWcVL19GEd2ELJXuYMfJYEAo1BwjbCal1uHwDdrzELeuL5iUCPU8FJaoqQLswdEJa31U9Z4jDnpX+jcEwsig8LmBINiTMgHWzn+rmuVYhHOLG89gaO2tyrg5c3lR8gc58Peiudtg6Dwgc3wgl7wEXplQAid/iSbDEFsauLHhydwIDAQAB',
  },
  instagram: {
    name: '인스타 추출기 - 팔로워·댓글·게시물 엑셀 내보내기',
    short: '인스타 추출기',
    description: '인스타그램 팔로워, 팔로잉, 게시물·릴스, 댓글, 좋아요한 사람, 해시태그 게시물을 모아 CSV·엑셀로 내보내요. 내 브라우저 안에서만 돌아가요.',
    hosts: ['https://www.instagram.com/*'],
    entrypoints: ['instagram', 'instagram-main'],
    publicDir: 'public-instagram',
    outDir: '.output-instagram',
    zipName: 'insta-tool',
    version: '0.1.0' as string | undefined, // 스레드 추출기와 따로 매긴다
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAk/Z+W+ZN/g3gD+IOsMPLHGUbnKPWc7uuPhGDjfWQThq9uTxq22D5HPn9KFvBy9LnZmoSEX8cVn3peY0rTJjAhQJDREQz5dXxJ2YjzzMknjXDSepiVGplRncQu2sgwx4+4lfR1nFarEA1OMqdzKvbY2lVWmagx11Tp+q67+W1kvZPDCdD7GZAVYzrXaEfkfM96/iEhXE2t0G29oTTxkoyTNB7KzOP34djUAPO/2IDry4JytjuPy2zsokH6nNyFSbKSNyehKKU9qcgzdVPy9jxlWyWjXO3YWabSZFWLhDLpdTINblTja7ppsgrRLw7Ip8v9Y0bsr1bLpbDwwyxTkigAwIDAQAB',
  },
}[PLATFORM];

export default defineConfig({
  srcDir: 'src',
  publicDir: CONF.publicDir,
  outDir: CONF.outDir,
  modules: ['@wxt-dev/module-react'],
  // 다른 플랫폼의 콘텐츠 스크립트는 넣지 않는다 (sim-* 같은 개발용 화면도 빼서 스토어 zip을 가볍게)
  filterEntrypoints: ['background', 'panel', 'popup', ...CONF.entrypoints],
  zip: { artifactTemplate: `${CONF.zipName}-{{version}}-{{browser}}.zip` },
  vite: () => ({
    plugins: [tailwindcss()],
    define: { __PLATFORM__: JSON.stringify(PLATFORM) },
  }),
  manifest: {
    name: CONF.name,
    short_name: CONF.short,
    description: CONF.description,
    ...(CONF.version ? { version: CONF.version } : {}),
    default_locale: undefined,
    permissions: ['storage', 'tabs', 'alarms', 'notifications', 'identity'],
    host_permissions: CONF.hosts,
    action: {
      default_title: CONF.short,
    },
    ...(process.env.STORE === '1' ? {} : { key: CONF.key }),
  },
});
