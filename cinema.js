/* 상영관: 드라이브 저장 폴더의 영상을 골라 보는 첫 화면. 화면 전환(#/ 상영관, #/save 저장하기)도 여기서 맡습니다. */
window.CINEMA = (() => {
  'use strict';
  const CACHE = 'linkSaver.library';
  const NAME = { youtube: 'YouTube', instagram: 'Instagram', threads: 'Threads', facebook: 'Facebook' };
  const $ = (s, r) => (r || document).querySelector(s);
  const box = $('#cinema'), setMenu = LUI.menu($('#menu'));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let mediaKey = '', next = true, wantPlay = false;
  const failed = {}; // 자체 재생기로 열리지 않아 드라이브 창으로 바꾼 영상
  try { next = localStorage.getItem('linkSaver.next') !== '0'; } catch (e) { /* 기본값 사용 */ }
  let at = 0, waitUntil = 0; // 마지막으로 목록을 받은 때, PC 도우미가 올릴 영상을 기다리는 시한
  let videos = null, fresh = false, loading = false, query = '', bad = null;

  /* 파일 이름에서 깨진 이모지(사용자 정의 영역 글자)와 "조회 1.7만회 · 공감 396개 _ " 앞부분과 [영상 ID].mp4를 떼어 읽기 좋은 제목으로 만듭니다 */
  function titleOf(v) {
    const t = v.name.replace(/[\uE000-\uF8FF]\uFE0F?/g, '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/\s*\[(video|[\w-]{11})\]$/, '')
      .replace(/^조회\s[^_]*?_\s*/, '').replace(/\s*_[\s_]*/g, ' · ').replace(/^[\s·]+|[\s·]+$/g, '').replace(/\s{2,}/g, ' ');
    const m = /^(instagram|threads|facebook|youtube) · (\d{4})(\d\d)(\d\d) · \d{6}$/.exec(t);
    return m ? NAME[m[1]] + ' 영상 ' + [m[2], +m[3], +m[4]].join('. ') + '.' : t || v.name;
  }
  const time = (n) => {
    if (!n) return '';
    const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = String(n % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
  };
  const date = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'; };
  const link = (v) => '#/watch/' + encodeURIComponent(v.id);
  const info = (v) => [NAME[v.platform], date(v.createdAt), APP.formatBytes(v.bytes)].filter(Boolean).join(' · ');
  const art = (v) => '<span class="cn-art"><span aria-hidden="true">🎬</span><img src="https://drive.google.com/thumbnail?id=' + encodeURIComponent(v.id) + '&sz=w640" alt="" loading="lazy">' + (v.seconds ? '<em>' + time(v.seconds) + '</em>' : '') + '</span>';
  const card = (v) => '<a class="cn-card" href="' + link(v) + '">' + art(v) + '<span><strong>' + esc(v.title) + '</strong><small>' + esc(info(v)) + '</small></span></a>';
  const empty = (icon, title, text, btn) => '<section class="glass cn-empty"><span aria-hidden="true">' + icon + '</span><h2>' + title + '</h2><p>' + text + '</p>' + btn + '</section>';
  document.addEventListener('error', (e) => { if (e.target.matches && e.target.matches('.cn-art img')) e.target.remove(); }, true);

  function where() {
    const p = location.hash.slice(2).split('/');
    let id = ''; try { id = decodeURIComponent(p[1] || ''); } catch (e) { /* 잘못된 주소는 첫 영상으로 */ }
    return { page: p[0] === 'save' ? 'save' : 'cinema', id: p[0] === 'watch' ? id : '' };
  }

  /* ── 그리기 ── */
  // 아이폰에서 새 탭으로 열면 드라이브 앱이 뜬 뒤 빈 탭(about:blank)이 남아, 아이폰은 같은 탭에서 엽니다
  function draw() {
    if (where().page !== 'cinema' || loading && !videos) return;
    if (!videos) {
      box.innerHTML = !APP.hasKey()
        ? empty('🔑', '비밀 키를 입력해 주세요', '이 브라우저에 한 번만 입력하면 저장한 영상을 볼 수 있습니다.', '<button type="button" class="btn-primary" data-a="key">비밀 키 입력</button>')
        : empty('⚠️', '영상 목록을 불러오지 못했습니다', esc(bad ? bad.message : ''), '<button type="button" class="btn-primary" data-a="reload">다시 불러오기</button>');
      return;
    }
    if (!videos.length) {
      box.innerHTML = empty('🎬', '아직 저장한 영상이 없습니다', '저장하기에서 "드라이브로"를 누르면 여기에 나타납니다.', '<a class="btn-glass" href="#/save">📥 저장하러 가기</a>');
      return;
    }
    // 주소에 영상이 없으면 지금 보던 영상을 그대로 둡니다 (새 영상이 들어와도 재생이 바뀌지 않게)
    const shown = $('.cn-screen', box), id = where().id || (shown && shown.dataset.id || '').split('|')[0], i = Math.max(0, videos.findIndex((v) => v.id === id)), v = videos[i];
    // 같은 영상을 보고 있으면 재생이 끊기지 않게 재생 창은 그대로 둡니다
    if (!$('.cn-player', box)) {
      box.innerHTML = '<section class="glass cn-player"><div><div class="cn-screen"></div><div class="cn-now"></div></div><aside class="cn-side"><div class="cn-side-h"><h3>재생 목록 <small></small></h3><button type="button" class="cn-re" data-a="reload" title="새로 저장한 영상 확인">🔄 새로고침</button><label class="cn-next"><input type="checkbox"> 이어서 재생</label></div><div class="cn-list"></div></aside></section>' +
        '<section class="cn-sec"><p class="kicker">LIBRARY</p><h2>🗂️ 저장한 영상 모두 보기</h2><div class="cn-find"><input type="search" placeholder="제목으로 검색" aria-label="제목으로 검색"><button type="button" class="btn-glass" data-a="reload">🔄 새로고침</button></div><div class="cn-grid"></div></section>';
      const nx = $('.cn-next input', box);
      nx.checked = next;
      nx.onchange = () => { next = nx.checked; try { localStorage.setItem('linkSaver.next', next ? '1' : '0'); } catch (e) { /* 이번에만 적용 */ } };
      $('.cn-find input', box).value = query;
      $('.cn-find input', box).oninput = function () { query = this.value; grid(); };
    }
    const screen = $('.cn-screen', box);
    const native = !!mediaKey && !failed[v.id], mode = v.id + (native ? '|v' : '|d');
    if (screen.dataset.id !== mode) {
      screen.dataset.id = mode;
      if (native) playNative(screen, v); else playDrive(screen, v);
    }
    wantPlay = false;
    $('.cn-next', box).hidden = !mediaKey;
    const src = /^https:\/\//.test(v.sourceUrl) ? '<a href="' + esc(v.sourceUrl) + '" target="_blank" rel="noopener noreferrer">원본 게시물 ↗</a>' : '';
    $('.cn-now', box).innerHTML = '<div><p class="cn-p">' + esc(info(v)) + '</p><h2>' + esc(v.title) + '</h2><p class="cn-links"><a href="https://drive.google.com/file/d/' + encodeURIComponent(v.id) + '/view"' + (iphone ? '' : ' target="_blank"') + ' rel="noopener noreferrer">드라이브에서 열기 ↗</a>' + src + '<button type="button" class="cn-reg" data-a="register" data-id="' + esc(v.id) + '">🎬 영상관에 등록</button></p></div>' +
      '<div class="cn-btns"><button type="button" class="btn-primary cn-full" data-a="full">⛶ 전체 화면</button><button type="button" class="btn-glass" data-go="' + (i - 1) + '"' + (i ? '' : ' disabled') + '>← 이전</button><button type="button" class="btn-glass" data-go="' + (i + 1) + '"' + (i < videos.length - 1 ? '' : ' disabled') + '>다음 →</button></div>';
    $('.cn-side small', box).textContent = videos.length + '편';
    const list = $('.cn-list', box);
    list.innerHTML = videos.map((x) => '<a class="cn-row" href="' + link(x) + '"' + (x === v ? ' aria-current="true"' : '') + '>' + art(x) + '<span><strong>' + esc(x.title) + '</strong><small>' + (x === v ? '지금 영상' : esc(date(x.createdAt))) + '</small></span></a>').join('');
    const on = $('[aria-current]', list);
    list.scrollTop = on.offsetTop - 8;
    grid();
  }
  function playDrive(screen, v) {
    screen.innerHTML = '<iframe title="' + esc(v.title) + '" src="https://drive.google.com/file/d/' + encodeURIComponent(v.id) + '/preview" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe><button type="button" class="cn-close" data-a="close" aria-label="전체 화면 닫기">✕</button><p class="cn-tip">폰을 가로로 돌리면 크게 볼 수 있습니다</p>';
  }
  /* 자체 재생기: playsinline을 넣지 않아 아이폰에서는 재생하면 기본 전체 화면으로 열립니다.
     다음 영상도 같은 <video>에 이어 틀어 전체 화면과 재생 허용이 유지되게 합니다 */
  function playNative(screen, v) {
    let el = $('video', screen);
    if (!el) {
      screen.innerHTML = '<video controls preload="metadata"></video>';
      el = $('video', screen);
      const bad = () => {
        const id = el.dataset.id;
        if (!el.isConnected || !el.getAttribute('src') || failed[id]) return;
        failed[id] = true;
        if (document.fullscreenElement === el) document.exitFullscreen();
        APP.toast.show('이 영상은 드라이브 재생 창으로 보여 드립니다');
        draw();
      };
      el.addEventListener('error', bad);
      el.addEventListener('loadedmetadata', () => { if (!el.videoWidth) bad(); }); // 소리만 풀리는 형식
      el.addEventListener('ended', () => {
        const i = videos.findIndex((x) => x.id === el.dataset.id);
        if (next && i >= 0 && i < videos.length - 1) { wantPlay = true; location.hash = link(videos[i + 1]); }
      });
    }
    el.dataset.id = v.id;
    el.title = v.title;
    el.poster = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(v.id) + '&sz=w1280';
    el.src = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(v.id) + '?alt=media&key=' + encodeURIComponent(mediaKey);
    if (wantPlay) { const p = el.play(); if (p) p.catch(() => { /* 막히면 직접 재생을 누릅니다 */ }); }
  }
  function grid() {
    const k = query.trim().toLowerCase(), l = videos.filter((v) => !k || (v.title + ' ' + (NAME[v.platform] || '')).toLowerCase().includes(k));
    $('.cn-grid', box).innerHTML = l.length ? l.map(card).join('') : '<p>맞는 영상이 없습니다. 검색어를 줄여 보세요.</p>';
  }

  /* ── 불러오기 ── */
  const take = (list) => { videos = list.map((v) => Object.assign({}, v, { title: titleOf(v) })); };
  async function load(quiet) {
    if (loading) return;
    const had = videos && fresh ? videos.map((v) => v.id) : null;
    if (!APP.hasKey()) { videos = null; draw(); return; }
    loading = true; bad = null;
    if (!videos) { try { const c = JSON.parse(localStorage.getItem(CACHE)); if (c && Array.isArray(c.videos)) { mediaKey = c.key || ''; take(c.videos); } } catch (e) { /* 저장된 목록 없음 */ } }
    let loader = null;
    if (videos) draw();
    else {
      box.innerHTML = '<div class="cn-load"><div></div></div>';
      loader = LUI.syncLoader($('.cn-load div', box), [[0, '드라이브에 연결하는 중', '잠시만 기다려 주세요'], [1500, '영상 목록을 불러오는 중', '제목 · 길이 · 날짜'], [6000, '조금만 더 기다려 주세요', '영상이 많으면 시간이 걸립니다']], ['상영 준비를 마쳤습니다', '방금 · 최신 상태']);
    }
    try {
      const r = await APP.api('library');
      mediaKey = r.mediaKey || ''; take(r.videos); fresh = true; at = Date.now();
      const added = had ? videos.filter((v) => !had.includes(v.id)) : [];
      if (added.length) { waitUntil = 0; APP.toast.show('새 영상이 들어왔습니다 · ' + added[0].title.slice(0, 40), { life: 9000, action: { label: '보기', onClick: () => { location.hash = link(added[0]); } } }); }
      try { localStorage.setItem(CACHE, JSON.stringify({ videos: r.videos, key: mediaKey })); } catch (e) { /* 다음에 다시 불러옵니다 */ }
    } catch (e) {
      bad = /알 수 없는 요청/.test(e.message) ? new Error('Apps Script에 새 백엔드 코드를 넣고 새 버전으로 배포해야 상영관이 열립니다.') : e;
      if (!APP.hasKey()) { videos = null; try { localStorage.removeItem(CACHE); } catch (x) { /* 무시 */ } }
    }
    if (loader) await (bad ? loader.fail() : loader.done());
    loading = false;
    if (bad && videos && !quiet) APP.toast.show(bad.message, { type: 'err' });
    draw();
  }

  /* ── 전체 화면 ──
     안드로이드·PC는 브라우저의 전체 화면을 씁니다. 아이폰은 재생 창을 화면 가득 펼칩니다.
     아이폰 사파리는 재생 창을 회전(transform)하거나 흐림 효과와 겹치면 검은 화면·잔상이 생겨서,
     회전하지 않고 나머지 화면을 숨깁니다. 폰을 가로로 돌리면 크게 보입니다. */
  const root = document.documentElement, iphone = /iPhone|iPod/.test(navigator.userAgent);
  const inFull = () => document.fullscreenElement || document.webkitFullscreenElement;
  let backTo = 0;
  $('#page-cinema').addEventListener('animationend', function (e) { if (e.target === this) this.style.animation = 'none'; });
  async function openFull() {
    const s = $('.cn-screen', box), img = $('.cn-row[aria-current] img', box);
    if (!s) return;
    const el = $('video', s);
    if (el) {
      const p = el.play();
      if (p) p.catch(() => { /* 막히면 직접 재생을 누릅니다 */ });
      try {
        if (el.requestFullscreen && !iphone) await el.requestFullscreen();
        else if (el.webkitEnterFullscreen && el.readyState > 0) el.webkitEnterFullscreen(); // 아직 준비 전이면 재생과 함께 열립니다
      } catch (e) { /* 재생 막대의 전체 화면 버튼을 쓸 수 있습니다 */ }
      return;
    }
    const tall = !!img && img.naturalHeight > img.naturalWidth; // 미리보기 그림으로 세로 영상인지 봅니다
    const go = !iphone && (s.requestFullscreen || s.webkitRequestFullscreen);
    if (go) {
      try {
        await go.call(s);
        if (!tall && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => { /* 폰을 직접 돌리면 됩니다 */ });
        return;
      } catch (e) { /* 막힌 브라우저에서는 아래 방식으로 */ }
    }
    backTo = window.scrollY;
    root.classList.add('cn-fill');
    root.classList.toggle('cn-wide', !tall);
    $('.cn-close', s).focus({ preventScroll: true });
  }
  function closeFull() {
    if (inFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    if (root.classList.contains('cn-fill')) { root.classList.remove('cn-fill', 'cn-wide'); window.scrollTo(0, backTo); }
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('cn-fill')) closeFull(); });

  // 영상관 안에서 열렸을 때는 바깥 화면도 함께 펼치도록 알려 줍니다
  if (root.classList.contains('embed')) {
    let was = false;
    new MutationObserver(() => {
      const on = root.classList.contains('cn-fill');
      if (on !== was) { was = on; window.parent.postMessage({ linkSaver: 'fill', on }, 'https://movie.cap89.com'); }
    }).observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  /* ── 화면 전환 ── */
  function route() {
    const w = where();
    root.classList.remove('cn-fill', 'cn-wide');
    $('#page-cinema').hidden = w.page !== 'cinema';
    $('#page-save').hidden = w.page !== 'save';
    setMenu(w.page);
    document.title = (w.page === 'save' ? '저장하기' : '상영관') + ' · 링크 저장소';
    if (w.page === 'save') { // 화면을 떠나면 재생을 멈춥니다
      const s = $('.cn-screen', box);
      const el = s && $('video', s);
      if (el) { el.pause(); el.removeAttribute('src'); el.load(); }
      if (s) { s.innerHTML = ''; delete s.dataset.id; }
    } else { draw(); if (!fresh || Date.now() - at > 15000) load(!!fresh); }
  }
  box.addEventListener('click', async (e) => {
    if (e.target.closest('.cn-row, .cn-card')) wantPlay = true; // 목록에서 고르면 바로 재생합니다
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.go) wantPlay = true;
    if (b.dataset.go) location.hash = link(videos[+b.dataset.go]);
    if (b.dataset.a === 'full') openFull();
    if (b.dataset.a === 'close') closeFull();
    if (b.dataset.a === 'register') register(b.dataset.id);
    if (b.dataset.a === 'reload') { b.disabled = true; await load(); b.disabled = false; }
    if (b.dataset.a === 'key' && await APP.askKey()) load();
  });
  window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
  route();

  /* 영상관 등록 화면으로 넘깁니다. 영상관 안에서 열렸으면 바깥 화면에 알리고, 따로 열렸으면 새 탭으로 엽니다 */
  function register(id) {
    if (root.classList.contains('embed')) window.parent.postMessage({ linkSaver: 'register', id }, 'https://movie.cap89.com');
    else window.open('https://movie.cap89.com/#/admin?drive=' + encodeURIComponent(id), '_blank', 'noopener');
  }

  /* 새로 저장한 영상 확인: 다른 창에서 돌아왔을 때, 그리고 PC 도우미를 기다리는 동안 30초마다 */
  const check = (ms) => { if (!document.hidden && fresh && !loading && Date.now() - at > ms) load(true); };
  document.addEventListener('visibilitychange', () => check(15000));
  setInterval(() => { if (Date.now() < waitUntil) check(25000); }, 10000);

  return { stale() { fresh = false; }, expect() { waitUntil = Date.now() + 30 * 60000; } };
})();
