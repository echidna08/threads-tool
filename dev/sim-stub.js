// 디자인 점검용: 크롬 확장 API 흉내 + 실제 같은 데이터 채우기 + 크롬이 확장 페이지에 넣는 기본 스타일 재현
(function () {
  var params = new URLSearchParams(location.search);
  var plan = params.get('plan') || 'free';
  var STORE = params.get('store') === '1';
  // 인스타 추출기 빌드 점검: ?ig=1 (인스타 화면 정보·릴스/댓글 예시 데이터·게시물 썸네일)
  var IG = params.get('ig') === '1';
  var store = {
    license: plan === 'pro' ? { plan: 'pro', label: '평생 이용권', email: 'devmiya78@gmail.com', userId: 'u1' } : { plan: 'free' },
  };
  if (params.get('login') === '1' && plan === 'free') store.license = { plan: 'free', email: 'devmiya78@gmail.com', userId: 'u1' };
  var listeners = [];
  var ev = function () { var l = []; return { addListener: function (f) { l.push(f); }, removeListener: function () {}, hasListener: function () { return false; } }; };
  function pick(keys) {
    if (keys == null) return Object.assign({}, store);
    var out = {};
    [].concat(typeof keys === 'object' && !Array.isArray(keys) ? Object.keys(keys) : keys).forEach(function (k) { if (k in store) out[k] = store[k]; });
    return out;
  }
  var page = params.get('page') || 'followers';
  var pages = {
    followers: { url: 'https://www.threads.com/@jayeon_soap', handle: 'jayeon_soap', postCode: null, query: null, dialogOpen: true, suggested: ['followers', 'profile', 'posts'], label: (params.get('store') === '1' ? '@soap_lab•••' : '@jayeon_soap') + ' 팔로워 목록 창' },
    profile: { url: 'https://www.threads.com/@jayeon_soap', handle: 'jayeon_soap', postCode: null, query: null, dialogOpen: false, suggested: ['profile', 'posts'], label: '@jayeon_soap 프로필' },
    none: null,
  };
  if (IG) {
    pages.followers = { url: 'https://www.instagram.com/jayeon_soap/', handle: 'jayeon_soap', postCode: null, query: null, dialogOpen: true, followersOpen: true, suggested: ['followers', 'profile'], label: (STORE ? '@soap_lab•••' : '@jayeon_soap') + ' 프로필 · 팔로워 목록' };
    pages.profile = { url: 'https://www.instagram.com/jayeon_soap/reels/', handle: 'jayeon_soap', postCode: null, query: null, dialogOpen: false, suggested: ['reels', 'profile'], label: '@jayeon_soap 릴스' };
  }
  var tab = page === 'none' ? null : { id: 7, url: pages[page].url, active: true, title: 'Threads' };
  var running = params.get('running') === '1';
  window.chrome = window.chrome || {};
  var api = {
    runtime: {
      id: 'simextension', onMessage: ev(), onInstalled: ev(), onStartup: ev(),
      getManifest: function () { return { version: '0.1.0', name: '스레드 추출기' }; },
      getURL: function (p) { return location.origin + '/' + String(p).replace(/^\//, ''); },
      sendMessage: function () { return Promise.resolve({ ok: true, id: 999 }); },
    },
    storage: {
      local: {
        get: function (k) { return Promise.resolve(pick(k)); },
        set: function (o) {
          // ?plan=pro 로 본 화면은 유료 상태로 고정 (앱이 로그인 서버에 다시 물어보고 무료로 되돌리지 않게)
          if (plan === 'pro' && o.license && o.license.plan !== 'pro') { o = Object.assign({}, o); delete o.license; }
          var ch = {}; Object.keys(o).forEach(function (k) { ch[k] = { oldValue: store[k], newValue: o[k] }; store[k] = o[k]; }); listeners.forEach(function (f) { f(ch, 'local'); }); return Promise.resolve(); },
        remove: function (k) { [].concat(k).forEach(function (x) { delete store[x]; }); return Promise.resolve(); },
      },
      onChanged: { addListener: function (f) { listeners.push(f); }, removeListener: function (f) { listeners = listeners.filter(function (x) { return x !== f; }); } },
    },
    tabs: {
      query: function () { return Promise.resolve(tab ? [tab] : []); },
      get: function () { return Promise.resolve(tab); },
      sendMessage: function (id, msg) {
        if (msg && msg.type === 'kx:status') return Promise.resolve({ ok: true, running: running, jobId: running ? 5 : null, kind: running ? 'followers' : null, count: running ? 1204 : 0, page: pages[page] });
        // 조회수 채우기: 글마다 다른 가짜 조회수 (다섯 번째마다 조회수 없는 글)
        if (msg && msg.type === 'kx:post-views') {
          var seed = String(msg.pk || msg.url).split('').reduce(function (a, c) { return (a * 31 + c.charCodeAt(0)) % 1000003; }, 7);
          return new Promise(function (res) { setTimeout(function () { res({ ok: true, views: seed % 5 === 0 ? null : 1000 + (seed % 900000) }); }, 300); });
        }
        return Promise.resolve({ ok: true });
      },
      create: function () { return Promise.resolve({}); }, update: function () { return Promise.resolve({}); },
      reload: function () { return Promise.resolve(); }, remove: function () { return Promise.resolve(); },
      onRemoved: ev(), onUpdated: ev(),
    },
    identity: { getRedirectURL: function () { return 'https://simextension.chromiumapp.org/'; }, launchWebAuthFlow: function () { return Promise.reject(new Error('sim')); } },
    notifications: { create: function () {} },
    alarms: { create: function () {}, onAlarm: ev() },
  };
  Object.assign(window.chrome, api);
  window.browser = window.chrome;

  // 크롬이 확장 페이지에 넣는 extension_fonts.css 와 같은 효과 (레이어 밖)
  document.addEventListener('DOMContentLoaded', function () {
    var s = document.createElement('style');
    s.textContent = 'body{font-family:system-ui;font-size:75%}';
    document.head.appendChild(s);
  });

  if (params.get('empty') === '1') {
    indexedDB.deleteDatabase('threads-tool');
    sessionStorage.removeItem('seeded');
    return;
  }
  // noseed=1: 이미 채운 데이터 그대로 (스크린샷 찍을 때)
  if (params.get('noseed') === '1') { sessionStorage.setItem('seeded', 'store'); return; }
  if (sessionStorage.getItem('seeded') === (STORE ? 'store' : '1')) return;

  // ---- 실제 같은 데이터 ----
  var seed = 42;
  function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  function pickA(a) { return a[Math.floor(rnd() * a.length)]; }
  var first = ['민지', '서연', '하준', '지우', '도윤', '예린', '수아', '현우', '채원', '시우', '유나', '지호', '은서', '태윤', '다은'];
  var last = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임'];
  var shops = ['공구', '마켓', '쇼핑몰', '스튜디오', '공방', '클래스', '랩', '하우스'];
  var bios = [
    '',
    '육아맘 | 살림템 공구 진행중 🧺\n문의는 DM 주세요',
    '대표 | 자사몰 운영 7년차\n📩 biz@sample-mall.co.kr\n☎ 010-1234-5678',
    '그냥 일상 기록',
    '퍼스널 브랜딩 · 마케팅 대행 | 스레드 0→1만 팔로워 노하우 공유합니다. 상담은 프로필 링크에서 신청해 주세요. 매주 화요일 라이브 진행해요.',
    '🌿 수제비누 공방 | 원데이클래스 · 단체주문 · 기업 답례품 · 결혼식 답례품 · 돌잔치 답례품 전부 가능합니다 (카톡 상담 빠름)',
    '필라테스 강사 🧘‍♀️ 서울 성수',
    '개발자. 사이드 프로젝트 만드는 중',
  ];
  // 스토어 모드: 셀러는 열에 둘 정도만 (형광펜이 "추려낸 것"으로 보이게)
  var plain = ['', '그냥 일상 기록', '필라테스 강사 🧘‍♀️ 서울 성수', '개발자. 사이드 프로젝트 만드는 중', '여행 기록 ✈️', '고양이 두 마리와 삽니다', '책 읽고 글 씁니다', '러닝 10km 도전 중', '20대 직장인 일기'];
  function bio() { return STORE && rnd() < 0.82 ? pickA(plain) : pickA(bios); }
  function avatar(i) {
    if (!STORE && i % 5 === 0) return 'https://invalid.example/broken-' + i + '.jpg';
    if (!STORE && i % 7 === 0) return '';
    var hue = (i * 47) % 360;
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'><rect width='80' height='80' fill='hsl(" + hue + ",45%,70%)'/><circle cx='40' cy='32' r='14' fill='hsl(" + hue + ",35%,45%)'/><rect x='16' y='52' width='48' height='30' rx='15' fill='hsl(" + hue + ",35%,45%)'/></svg>";
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }
  var PRE = ['coffee_se', 'daily_be', 'homecafe_', 'bookclub_', 'runner_h', 'mom_life', 'shop_dal', 'studio_m', 'baking_j', 'plant_ho', 'nail_by', 'pilates_', 'kids_mar', 'vintage_', 'soap_lab', 'travel_y', 'dev_note', 'flower_s', 'dog_mom', 'cafe_tou'];
  function user(i) {
    var nm = pickA(last) + pickA(first);
    var u = STORE
      ? PRE[i % PRE.length] + (Math.floor(i / PRE.length) % 1296).toString(36) + '•••'
      : i === 1 ? 'the_longest_username_for_test_30' : (['', 'mom_', 'shop.', 'daily_', 'official_'][i % 5] + 'user' + i + (i % 3 ? '_' + pickA(shops).length : ''));
    if (STORE) nm = nm.charAt(0) + '*' + nm.slice(2);
    var full = i === 1 ? '🌿 자연주의 수제비누 공방 | 원데이클래스 · 단체주문 문의 DM' : i % 6 === 0 ? nm + ' ' + pickA(shops) : i % 11 === 0 ? '' : nm;
    var fc = i % 13 === 0 ? 2345678 : i % 4 === 0 ? null : Math.floor(Math.pow(rnd(), 3) * 80000);
    return {
      username: u, full_name: full, pk: String(1e10 + i), is_verified: i % 17 === 0, is_private: i % 9 === 0,
      follower_count: fc, biography: i === 1 ? bios[5] : bio(), profile_pic_url: avatar(i), hd_profile_pic_url: '',
      bio_links: i % 3 === 0 ? 'https://smartstore.naver.com/sample' + i : i % 8 === 0 ? 'https://linktr.ee/a' + i + ' https://open.kakao.com/o/s' + i : '',
      followed_by: null, following: null, outgoing_request: null, has_onboarded: true, transparency_label: '',
      url: IG ? 'https://www.instagram.com/' + u + '/' : 'https://www.threads.com/@' + u, collected_at: '2026-10-06 14:' + String(i % 60).padStart(2, '0'),
    };
  }
  var texts = [
    '공구 오픈 3시간 만에 마감됐어요 🙏\n다음 차수는 다음 주 화요일!',
    '스레드 하면서 제일 많이 받은 질문 정리해 봄',
    '솔직히 이거 모르고 쇼핑몰 하면 손해예요. 상세페이지 첫 화면에 들어가야 하는 세 가지:\n1. 누가 쓰는지\n2. 왜 지금 사야 하는지\n3. 후기 숫자',
    '오늘 점심 뭐 먹지',
    '팔로워 1만 찍었습니다. 처음 시작할 때 했던 것들 하나씩 풀어볼게요. 길어서 답글로 이어 씁니다 👇',
    '이 제품 쓰는 분 있나요? 후기 궁금해요',
    'https://smartstore.naver.com/sample 링크는 프로필에',
  ];
  function post(i, owner) {
    var d = new Date(2026, 8, 1 + (i % 30), (i * 7) % 24, (i * 13) % 60);
    var like = Math.floor(Math.pow(rnd(), 4) * 4200);
    return {
      pk: String(3e15 + i), code: 'C' + i.toString(36).toUpperCase() + 'xYz', username: owner || 'user' + (i % 40), full_name: '', user_pk: '1', is_verified: false, profile_pic_url: avatar(i),
      text: i === 0 ? texts[2] + '\n\n' + texts[4] + '\n' + texts[0] : pickA(texts), like_count: like, reply_count: Math.floor(like / (3 + rnd() * 10)), repost_count: Math.floor(like / 40), quote_count: Math.floor(like / 120), reshare_count: 0,
      taken_at: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'),
      is_reply: i % 6 === 0, media_type: i % 3 ? 1 : 19, image_url: '', video_url: '', has_link_preview: i % 7 === 0, link_url: i % 7 === 0 ? 'https://smartstore.naver.com/sample' : '', link_title: '', reply_control: 'everyone', original_width: null, original_height: null,
      url: 'https://www.threads.com/@' + (owner || 'user' + (i % 40)) + '/post/C' + i.toString(36).toUpperCase() + 'xYz',
    };
  }
  // 인스타: 릴스·게시물(조회수·길이·음원·썸네일)과 댓글
  var AUDIO = ['Original audio', 'Giorno’s Theme - Friedrich Habetler', 'Dreams - Logan Frericks', 'Supernova - aespa', ''];
  function thumbSvg(i) {
    var h1 = (i * 53) % 360, h2 = (h1 + 40) % 360;
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='284'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='hsl(" + h1 + ",55%,72%)'/><stop offset='1' stop-color='hsl(" + h2 + ",45%,38%)'/></linearGradient></defs><rect width='160' height='284' fill='url(#g)'/><circle cx='80' cy='120' r='34' fill='rgba(255,255,255,.55)'/><rect x='22' y='206' width='116' height='14' rx='7' fill='rgba(255,255,255,.8)'/><rect x='38' y='228' width='84' height='10' rx='5' fill='rgba(255,255,255,.6)'/></svg>";
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }
  var IG_TEXTS = [
    '성수 신상 카페 3곳 정리 ☕️ 저장해 두고 주말에 가 보세요',
    '30초 만에 끝내는 아침 루틴 🌿',
    '이 조합 모르면 손해예요. 립 + 블러셔 하나로 끝',
    '공구 오픈 3시간 만에 마감됐어요 🙏 다음 차수는 화요일!',
    '댓글에 "링크" 남기면 DM으로 보내 드릴게요',
    '하루 10분 홈트, 2주 해 본 후기',
    '비 오는 날 가기 좋은 전시 모음',
  ];
  function igPost(i, owner, reel) {
    var p = post(i, owner);
    p.text = pickA(IG_TEXTS);
    var play = reel ? Math.floor(Math.pow(rnd(), 3) * 1800000) + 4000 : null;
    p.like_count = reel ? Math.floor(play * (0.005 + rnd() * 0.03)) : p.like_count;
    p.reply_count = Math.floor(p.like_count / (8 + rnd() * 30));
    p.repost_count = null; p.quote_count = null; p.is_reply = false;
    p.play_count = play;
    p.product_type = reel ? '릴스' : pickA(['사진', '여러 장', '여러 장', '릴스']);
    p.duration = reel || p.product_type === '릴스' ? Math.round((5 + rnd() * 50) * 10) / 10 : null;
    p.audio = p.duration ? pickA(AUDIO) : '';
    p.carousel_count = p.product_type === '여러 장' ? 2 + Math.floor(rnd() * 8) : null;
    p.url = 'https://www.instagram.com/' + (reel ? 'reel' : 'p') + '/' + p.code + '/';
    p.__thumb = thumbSvg(i);
    return p;
  }
  function igComment(i) {
    var u = user(i);
    var t = pickA(['참여합니다! 🙌', '@friend_' + i + ' 같이 해요', '이거 어디서 사요?', '너무 귀여워요 😍', '저도 응모합니다 ✨', '가격 DM 부탁드려요']);
    return { pk: String(5e17 + i), code: 'DePb6WLuVae', username: u.username, full_name: u.full_name, user_pk: u.pk, is_verified: u.is_verified, profile_pic_url: u.profile_pic_url, text: t, like_count: Math.floor(Math.pow(rnd(), 5) * 300), reply_count: i % 7 === 0 ? 1 + (i % 4) : 0, taken_at: '2026-10-0' + (1 + (i % 9)) + ' 1' + (i % 10) + ':' + String(i % 60).padStart(2, '0') + ':00', is_reply: i % 9 === 0, url: 'https://www.instagram.com/p/DePb6WLuVae/c/' + (5e17 + i) + '/' };
  }
  var now = Date.now();
  var H = 3600e3;
  var jobs = [
    { kind: 'followers', label: '@jayeon_soap 팔로워', n: 2340, status: 'done', t: now - 2 * H, mk: user },
    { kind: 'following', label: '@jayeon_soap 팔로잉', n: 412, status: 'stopped', t: now - 5 * H, mk: user, note: '탭이 닫혀서 멈췄어요' },
    { kind: 'posts', label: '@seller.kim_official_store 게시물', n: 186, status: 'done', t: now - 26 * H, mk: function (i) { return post(i, 'seller.kim_official_store'); } },
    { kind: 'search_users', label: '검색 "공구" 계정 · "대표"', n: 95, status: 'done', t: now - 50 * H, mk: user, keyword: '대표' },
    { kind: 'followers', label: '@mom_daily_record 팔로워', n: 1204, status: 'running', t: now - 0.1 * H, mk: user },
    { kind: 'likers', label: '@jayeon_soap 게시물 좋아요한 사람', n: 37, status: 'error', t: now - 80 * H, mk: user, note: '목록 창이 닫혀서 멈췄어요' },
    { kind: 'profile', label: 'URL 묶음 · 계정 정보 12개', n: 12, status: 'done', t: now - 100 * H, mk: user },
    { kind: 'search_posts', label: '검색 "다이어트 도시락 공구 후기 모음" 게시물', n: 300, status: 'done', t: now - 120 * H, mk: function (i) { return post(i); } },
    { kind: 'replies', label: '@jayeon_soap 게시물 답글', n: 0, status: 'done', t: now - 130 * H, mk: function (i) { return post(i); } },
  ];

  if (IG) {
    jobs = [
      { kind: 'reels', label: '@seller.kim_official 릴스', n: 114, status: 'done', t: now - 1 * H, mk: function (i) { return igPost(i, 'seller.kim_official', true); } },
      { kind: 'followers', label: '@jayeon_soap 팔로워', n: 2296, status: 'done', t: now - 3 * H, mk: user },
      { kind: 'replies', label: '@jayeon_soap 게시물 댓글', n: 642, status: 'done', t: now - 6 * H, mk: igComment },
      { kind: 'posts', label: '@seller.kim_official 게시물', n: 186, status: 'done', t: now - 26 * H, mk: function (i) { return igPost(i, 'seller.kim_official', false); } },
      { kind: 'likers', label: '@jayeon_soap 게시물 좋아요한 사람', n: 98, status: 'done', t: now - 30 * H, mk: user, note: '인스타가 보여 주는 만큼 다 모았어요 (최근 약 100명)' },
      { kind: 'followers', label: '@mom_daily_record 팔로워', n: 412, status: 'running', t: now - 0.1 * H, mk: user },
      { kind: 'search_posts', label: '검색 "#성수카페" 게시물', n: 240, status: 'done', t: now - 50 * H, mk: function (i) { return igPost(i, 'cafe_' + (i % 30), false); } },
    ];
  }
  if (STORE) {
    var mask = { '@jayeon_soap': '@soap_lab•••', '@seller.kim_official_store': '@shop_dal•••', '@mom_daily_record': '@mom_life•••', '@competitor_shop_official': '@studio_m•••' };
    jobs.forEach(function (j) { Object.keys(mask).forEach(function (k) { j.label = j.label.split(k).join(mask[k]); }); });
  }
  function doSeed() {
    var req = indexedDB.open('threads-tool');
    req.onsuccess = function () {
      var idb = req.result;
      if (!idb.objectStoreNames.contains('jobs')) { idb.close(); setTimeout(doSeed, 300); return; }
      var stores = ['jobs', 'rows', 'watches'].concat(idb.objectStoreNames.contains('thumbs') ? ['thumbs'] : []);
      var tx = idb.transaction(stores, 'readwrite');
      if (stores.length > 3) tx.objectStore('thumbs').clear();
      tx.objectStore('rows').clear(); tx.objectStore('jobs').clear(); tx.objectStore('watches').clear();
      jobs.forEach(function (j, idx) {
        var id = idx + 1;
        tx.objectStore('jobs').add({ id: id, avatar: j.label.indexOf('@') >= 0 && idx !== 1 ? avatar(idx * 7 + 3) : undefined, platform: IG ? 'instagram' : 'threads', kind: j.kind, label: j.label, sourceUrl: 'https://www.threads.com/@jayeon_soap', status: j.status, count: j.n, createdAt: j.t, finishedAt: j.status === 'running' ? undefined : j.t + 600e3, note: j.note, keyword: j.keyword });
        for (var i = 0; i < j.n; i++) {
          var d = j.mk(i + idx * 10000 + 1);
          if (d.__thumb) { if (stores.length > 3) tx.objectStore('thumbs').put({ u: 'm:' + d.pk, d: d.__thumb, t: Date.now() }); delete d.__thumb; }
          tx.objectStore('rows').add({ jobId: id, key: (d.username ? 'u:' + d.username : 'p:' + d.pk) + ':' + i, data: d });
          // 스레드 탭이 만들어 두는 사진 사본 흉내 (data: 아바타만)
          if (stores.length > 3 && d.username && String(d.profile_pic_url).indexOf('data:') === 0) tx.objectStore('thumbs').put({ u: d.username, d: d.profile_pic_url, t: Date.now() });
        }
      });
      tx.objectStore('watches').add({ url: 'https://www.threads.com/@competitor_shop_official', kind: 'followers', label: STORE ? '@studio_m••• 팔로워' : '@competitor_shop_official 팔로워', intervalMin: 360, enabled: true, createdAt: now - 72 * H, lastRunAt: now - 2 * H, lastJobId: 1, lastCount: 2340, prevCount: 2298, lastDiff: { added: 57, removed: 15 } });
      tx.oncomplete = function () { idb.close(); sessionStorage.setItem('seeded', STORE ? 'store' : '1'); location.reload(); };
    };
  }
  window.addEventListener('load', function () { setTimeout(doSeed, 800); });
})();
