/* ==========================================================================
   onboarding_v2.js  —  階段二：四階段漸進式新用戶引導（5% → 20%）
   v20261204_1   （數發部長）
   --------------------------------------------------------------------------
   1) 未登入首頁：高質感深色毛玻璃「半透明聚光燈 Coach Mark」
      → 6 大精選熱門生活圈層大卡片 + 「展開全部 36 個生活圈層 ▾」下拉
      → 選圈層 →「確認圈層，解鎖 5% 登入門票」→ localStorage.cm_pending_circle
   2) 登入後：全站一視同仁（無創辦人特權例外）
      → 檢查 users_profile 核心必填 home_circle / gender / looking_for / birth_year
      → 未滿 20% 一律以「全幅分頁精靈」攔截（只顯示尚未填寫的那幾頁）
      → 每頁「下一步 →」＋「← 上一步」，最後一頁一次 PATCH 寫入並放行
   ※ 鐵律：嚴禁干涉 Google 登入驗證流程與網址列 access_token 處理。
      本檔僅「讀取」localStorage session 判斷登入狀態，不改動 OAuth / URL。
   ========================================================================== */
(function () {
  'use strict';

  var PENDING_KEY = 'cm_pending_circle';

  /* 6 大精選熱門生活圈層。
     顯示名稱完全依規格；code 對映系統現有 36 圈層之「真實代碼」，
     以確保寫入 home_circle 後滑卡配對（依 home_circle 過濾）能正常運作。
     備註：規格原文圈層一標註 `DEMOCRATIC_OPEN`，該代碼不存在於本系統 36 圈層，
           故對映為該圈層的正式代碼 NIGHT_OWL（深夜微光大夜班族）。 */
  var FEATURED = [
    { icon: '🌙', name: '深夜微光大夜班族', code: 'NIGHT_OWL' },
    { icon: '💻', name: '科技爆肝研發圈',   code: 'TECH_DEV' },
    { icon: '🎨', name: '設計與獨立藝術圈', code: 'CREATIVE_SOUL' },
    { icon: '🏕️', name: '戶外山林露營圈',   code: 'AVIATION_NOMAD' },
    { icon: '🍜', name: '巷弄美食探店圈',   code: 'CRAFT_MASTER' },
    { icon: '🏋️', name: '健身運動自律圈',   code: 'HERO_GUARD' }
  ];

  /* 精靈頁面（僅顯示尚未填寫者） */
  var WIZ_PAGES = {
    gender: {
      key: 'gender', q: '我的性別',
      sub: '為了幫你配對到合適的對象，請選擇你的生理性別。',
      opts: [
        { v: '男',   label: '男 ♂' },
        { v: '女',   label: '女 ♀' },
        { v: '其他', label: '其他／多元性別 🌈' }
      ]
    },
    looking_for: {
      key: 'looking_for', q: '想認識的對象',
      sub: '你想在圈圈裡遇見什麼樣的靈魂？',
      opts: [
        { v: '男生',   label: '想認識男生 ♂' },
        { v: '女生',   label: '想認識女生 ♀' },
        { v: '都可以', label: '都可以，看感覺 🌈' }
      ]
    },
    birth_year: {
      key: 'birth_year', q: '出生年份', sub: '我們只顯示年齡區間，不會公開你的完整生日。',
      type: 'year'
    }
  };
  var WIZ_ORDER = ['gender', 'looking_for', 'birth_year'];

  /* ---------------- 小工具 ---------------- */
  function esc(s) {
    if (typeof window.esc === 'function') { return window.esc(s); }
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function safeGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function getPending() { return safeGet(PENDING_KEY); }
  function setPending(c) { safeSet(PENDING_KEY, c); }

  /* 雲端唯一真相優先：本機快取（防止網路延遲時重複跳出精靈） */
  var PROFILE_CACHE_KEY = 'cm_profile_cache';
  function readCache() {
    try { var s = localStorage.getItem(PROFILE_CACHE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function writeCache(p) {
    try {
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({
        home_circle: (p && p.home_circle) || '', gender: (p && p.gender) || '',
        looking_for: (p && p.looking_for) || '', birth_year: (p && p.birth_year) || '', ts: Date.now()
      }));
    } catch (e) {}
  }
  function cacheComplete(c) { return !!(c && c.home_circle && c.gender && c.looking_for && c.birth_year); }

  /* 以有效 session 向 Supabase 查回真實 users_profile（唯一真相） */
  async function fetchCloudProfile() {
    try {
      var sb = (typeof sbClient !== 'undefined' && sbClient) ? sbClient : (window.sbClient || null);
      if (!sb) { return null; }
      var uid = (typeof currentUser !== 'undefined' && currentUser && currentUser.id) ? currentUser.id
              : ((window.currentUser && window.currentUser.id) || null);
      if (!uid && sb.auth) {
        try { var s = await sb.auth.getSession(); uid = (s && s.data && s.data.session && s.data.session.user && s.data.session.user.id) || null; } catch (e) {}
      }
      if (!uid) { return null; }
      var r = await sb.from('users_profile').select('*').eq('id', uid).single();
      if (r && r.error) { console.warn('[onboarding_v2] cloud fetch:', r.error.message); return null; }
      return r.data || null;
    } catch (e) { console.warn('[onboarding_v2] cloud fetch ex', e && e.message); return null; }
  }

  /* 是否已登入：localStorage 是否存有有效 *-auth-token（Supabase 會存 sb-<ref>-auth-token） */
  function loggedIn() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && /-auth-token$/.test(k)) {
          var v = localStorage.getItem(k);
          if (v && v !== 'null' && v.length > 10) { return true; }
        }
      }
    } catch (e) {}
    return false;
  }
  function getRouted() {
    try { return (typeof routedCircle !== 'undefined' && routedCircle) ? routedCircle : ''; }
    catch (e) { return ''; }
  }
  function circleName(code) {
    try { if (typeof ALL_CIRCLES !== 'undefined') { var c = ALL_CIRCLES.find(function (x) { return x.code === code; }); if (c) { return c.name; } } }
    catch (e) {}
    return code;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('cmToast');
    if (!t) { t = document.createElement('div'); t.id = 'cmToast'; t.className = 'cm-toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3400);
  }

  /* ==========================================================================
     第一部分：未登入首頁「半透明聚光燈選圈層引導」（5% 門票）
     ========================================================================== */
  var spotChosen = null;

  function buildSpotlight() {
    if (document.getElementById('cmSpotlight')) { return; }

    var wrap = document.createElement('div');
    wrap.id = 'cmSpotlight';
    wrap.className = 'cm-spot-bg';

    var gridHtml = FEATURED.map(function (f, i) {
      return '<div class="cm-spot-item" data-idx="' + i + '">' +
               '<div class="cm-spot-ico">' + f.icon + '</div>' +
               '<div class="cm-spot-nm">' + esc(f.name) + '</div>' +
             '</div>';
    }).join('');

    var opts = '<option value="">—— 選擇你感興趣的生活圈層 ——</option>';
    try {
      if (typeof DOMAINS !== 'undefined') {
        DOMAINS.forEach(function (d) {
          opts += '<optgroup label="' + d.icon + ' ' + esc(d.name) + '">';
          d.circles.forEach(function (c) {
            opts += '<option value="' + c.code + '">' + esc(c.name) + '（' + c.code + '）</option>';
          });
          opts += '</optgroup>';
        });
      }
    } catch (e) {}

    wrap.innerHTML =
      '<div class="cm-spot-card">' +
        '<div class="cm-spot-badge">🎟️ 免費解鎖 5% 登入門票</div>' +
        '<h2 class="cm-spot-title">先挑選你的生活圈層</h2>' +
        '<p class="cm-spot-sub">圈圈依職業、作息與生活品味分圈，只為你遇見真正同頻的靈魂伴侶。選一個最貼近你的圈層，即可取得 5% 登入門票。</p>' +
        '<div class="cm-spot-grid" id="cmSpotGrid">' + gridHtml + '</div>' +
        '<button class="cm-spot-morebtn" id="cmSpotMoreBtn" type="button">展開全部 36 個生活圈層 ▾</button>' +
        '<div class="cm-spot-all hidden" id="cmSpotAll"><select id="cmSpotAllSel" class="cm-spot-sel">' + opts + '</select></div>' +
        '<button class="cm-spot-confirm" id="cmSpotConfirm" type="button" disabled>確認圈層，解鎖 5% 登入門票</button>' +
        '<p class="cm-spot-hint">尚未選擇圈層前，登入按鈕將保持鎖定。</p>' +
      '</div>';

    document.body.appendChild(wrap);

    var grid = document.getElementById('cmSpotGrid');
    grid.querySelectorAll('.cm-spot-item').forEach(function (el) {
      el.addEventListener('click', function () {
        var f = FEATURED[parseInt(el.getAttribute('data-idx'), 10)];
        selectSpot(f.code, f.name, el);
      });
    });

    document.getElementById('cmSpotMoreBtn').addEventListener('click', function () {
      var box = document.getElementById('cmSpotAll');
      var open = box.classList.toggle('hidden') === false;
      this.textContent = open ? '收起全部圈層 ▴' : '展開全部 36 個生活圈層 ▾';
    });

    document.getElementById('cmSpotAllSel').addEventListener('change', function () {
      if (!this.value) { return; }
      selectSpot(this.value, circleName(this.value), null);
    });

    document.getElementById('cmSpotConfirm').addEventListener('click', confirmSpot);
  }

  function selectSpot(code, name, el) {
    spotChosen = { code: code, name: name };
    document.querySelectorAll('#cmSpotGrid .cm-spot-item').forEach(function (n) { n.classList.remove('sel'); });
    if (el) { el.classList.add('sel'); }
    var btn = document.getElementById('cmSpotConfirm');
    if (btn) { btn.disabled = false; btn.textContent = '確認「' + name + '」，解鎖 5% 登入門票'; }
  }

  function confirmSpot() {
    if (!spotChosen) { return; }
    setPending(spotChosen.code);
    var wrap = document.getElementById('cmSpotlight');
    if (wrap) { wrap.classList.add('cm-out'); setTimeout(function () { wrap.remove(); }, 260); }
    toast('🎟️ 已取得 5% 門票（' + spotChosen.name + '）！請點擊 Google 登入完成註冊');
  }

  function promptPick() {
    toast('請先挑選 1 個生活圈層取得 5% 門票');
    if (!document.getElementById('cmSpotlight')) { buildSpotlight(); }
  }

  function initGuestGate() {
    if (loggedIn()) { return; }
    var routed = getRouted();
    if (routed) { if (!getPending()) { setPending(routed); } return; }
    if (getPending()) { return; }
    buildSpotlight();
  }

  /* ==========================================================================
     第二部分：登入後「全站一視同仁」+「全幅分頁精靈」（5% → 20%）
     ========================================================================== */
  var gateDone = false, wizardActive = false;
  var wizardState = { pages: [], idx: 0, answers: {}, homePatch: null };

  async function patchProfile(obj) {
    var res = await sbClient.from('users_profile').update(obj).eq('id', currentUser.id);
    if (res && res.error && /profile_completion/.test(res.error.message || '')) {
      var o2 = Object.assign({}, obj); delete o2.profile_completion;
      res = await sbClient.from('users_profile').update(o2).eq('id', currentUser.id);
    }
    if (res && res.error) { console.warn('[onboarding_v2] profile patch error:', res.error.message); }
    return res;
  }

  async function runProfileGate() {
    if (gateDone || wizardActive) { return; }
    try {
      if (typeof currentUser === 'undefined' || !currentUser) { return; }
    } catch (e) { return; }

    /* 本機快取（僅作為雲端不可用時的防重跳後備） */
    var cache = readCache();

    /* (1) 雲端唯一真相優先：以有效 session 查回真實 users_profile */
    var src = await fetchCloudProfile();
    if (!src) {
      /* 雲端暫時不可用 → 退回本機快取；若快取四項齊全則絕不彈出 */
      if (cacheComplete(cache)) { gateDone = true; return; }
      src = (typeof currentProfile !== 'undefined') ? currentProfile : null;
      if (!src) { return; }
    }

    /* (2) 自動將首頁挑選的圈層寫入資料庫（完成 5%） */
    var pending = getPending();
    if (!src.home_circle && pending) {
      await patchProfile({ home_circle: pending });
      src.home_circle = pending;
      try { if (typeof currentProfile !== 'undefined' && currentProfile) { currentProfile.home_circle = pending; } } catch (e) {}
      var mc = document.getElementById('memberCircle');
      if (mc && typeof circleLabel === 'function') { mc.textContent = circleLabel(pending); }
    }

    /* (3) 判斷 4 項核心必填缺哪些（精靈僅顯示 gender/looking_for/birth_year 三頁） */
    var missing = [];
    if (!src.gender) { missing.push('gender'); }
    if (!src.looking_for) { missing.push('looking_for'); }
    if (!src.birth_year) { missing.push('birth_year'); }

    /* 雲端四項皆有值（含 home_circle）→ 絕對禁止再彈出精靈，並寫入本機快取 */
    if (missing.length === 0 && src.home_circle) {
      writeCache(src);
      gateDone = true;
      return;
    }
    if (missing.length === 0) { gateDone = true; return; }
    openWizard(missing, null);
  }

  function ensureWizardDom() {
    if (document.getElementById('cmWiz')) { return; }
    var w = document.createElement('div');
    w.id = 'cmWiz';
    w.className = 'cm-wiz-bg hidden';
    w.innerHTML =
      '<div class="cm-wiz-card">' +
        '<div class="cm-wiz-badge" id="cmWizBadge">🎟️ 完成引導，解鎖配對</div>' +
        '<div class="cm-wiz-prog" id="cmWizProg"></div>' +
        '<h2 class="cm-wiz-q" id="cmWizQ"></h2>' +
        '<p class="cm-wiz-sub" id="cmWizSub"></p>' +
        '<div class="cm-wiz-opts" id="cmWizOpts"></div>' +
        '<div class="cm-wiz-nav">' +
          '<button class="cm-wiz-prev" id="cmWizPrev" type="button">← 上一步</button>' +
          '<button class="cm-wiz-next" id="cmWizNext" type="button">下一步 →</button>' +
        '</div>' +
        '<p class="cm-wiz-hint">圈圈所有會員一視同仁，完成核心必填才能開始配對。</p>' +
      '</div>';
    document.body.appendChild(w);
    document.getElementById('cmWizPrev').addEventListener('click', wizPrev);
    document.getElementById('cmWizNext').addEventListener('click', wizNext);
  }

  function openWizard(pages, homePatch) {
    ensureWizardDom();
    wizardState = { pages: pages.slice(), idx: 0, answers: {}, homePatch: homePatch || null };
    wizardActive = true;
    renderWizardPage();
    document.getElementById('cmWiz').classList.remove('hidden');
  }

  function renderWizardPage() {
    var st = wizardState;
    var key = st.pages[st.idx];
    var page = WIZ_PAGES[key];
    var total = st.pages.length;

    document.getElementById('cmWizBadge').textContent = '🎟️ 完成引導，解鎖配對（' + (st.idx + 1) + ' / ' + total + '）';

    var prog = '';
    for (var i = 0; i < total; i++) {
      prog += '<span class="cm-wiz-seg' + (i <= st.idx ? ' on' : '') + '"></span>';
    }
    document.getElementById('cmWizProg').innerHTML = prog;

    document.getElementById('cmWizQ').textContent = page.q;
    document.getElementById('cmWizSub').textContent = page.sub || '';

    var optsHost = document.getElementById('cmWizOpts');
    var cur = st.answers[key];

    if (page.type === 'year') {
      var html = '<select class="cm-wiz-year" id="cmWizYear"><option value="">—— 選擇出生年份 ——</option>';
      for (var y = 2012; y >= 1950; y--) {
        html += '<option value="' + y + '"' + (String(cur) === String(y) ? ' selected' : '') + '>' + y + ' 年（' + (2026 - y) + ' 歲）</option>';
      }
      html += '</select>';
      optsHost.innerHTML = html;
      document.getElementById('cmWizYear').addEventListener('change', function () {
        if (this.value) { wizardState.answers['birth_year'] = parseInt(this.value, 10); }
        else { delete wizardState.answers['birth_year']; }
        syncWizNext();
      });
    } else {
      optsHost.innerHTML = page.opts.map(function (o) {
        return '<button type="button" class="cm-wiz-opt' + (cur === o.v ? ' sel' : '') + '" data-v="' + o.v + '">' + esc(o.label) + '</button>';
      }).join('');
      optsHost.querySelectorAll('.cm-wiz-opt').forEach(function (b) {
        b.addEventListener('click', function () {
          optsHost.querySelectorAll('.cm-wiz-opt').forEach(function (x) { x.classList.remove('sel'); });
          b.classList.add('sel');
          wizardState.answers[key] = b.getAttribute('data-v');
          syncWizNext();
        });
      });
    }

    var prev = document.getElementById('cmWizPrev');
    prev.style.visibility = (st.idx === 0) ? 'hidden' : 'visible';

    var next = document.getElementById('cmWizNext');
    var last = (st.idx === total - 1);
    next.textContent = last ? '🚀 達成 20%，正式開啟配對之旅' : '下一步 →';
    next.classList.toggle('is-final', last);
    syncWizNext();
  }

  function syncWizNext() {
    var key = wizardState.pages[wizardState.idx];
    var answered = wizardState.answers[key] != null && wizardState.answers[key] !== '';
    document.getElementById('cmWizNext').disabled = !answered;
  }

  function wizPrev() {
    if (wizardState.idx > 0) { wizardState.idx--; renderWizardPage(); }
  }

  function wizNext() {
    var key = wizardState.pages[wizardState.idx];
    var answered = wizardState.answers[key] != null && wizardState.answers[key] !== '';
    if (!answered) { return; }
    if (wizardState.idx < wizardState.pages.length - 1) {
      wizardState.idx++;
      renderWizardPage();
    } else {
      finishWizard();
    }
  }

  async function finishWizard() {
    var st = wizardState;
    var payload = {
      gender: st.answers.gender,
      looking_for: st.answers.looking_for,
      birth_year: st.answers.birth_year,
      profile_completion: 20
    };
    Object.keys(payload).forEach(function (k) { if (payload[k] == null) { delete payload[k]; } });

    wizardActive = true; /* 完成期間鎖住，避免重複觸發 */
    await patchProfile(payload);

    try {
      Object.keys(payload).forEach(function (k) { if (currentProfile) { currentProfile[k] = payload[k]; } });
    } catch (e) {}

    /* 完成後寫入本機快取（四項齊全），確保同裝置不再重複跳出 */
    try {
      var cp = (typeof currentProfile !== 'undefined' && currentProfile) ? currentProfile : {};
      writeCache({
        home_circle: cp.home_circle || getPending() || '',
        gender: cp.gender || payload.gender || '',
        looking_for: cp.looking_for || payload.looking_for || '',
        birth_year: cp.birth_year || payload.birth_year || ''
      });
    } catch (e) {}

    var w = document.getElementById('cmWiz');
    if (w) { w.classList.add('hidden'); }
    wizardActive = false;
    gateDone = true;

    toast('🎉 已達成 20%，正式開啟你的配對之旅！');
    try { if (typeof switchSection === 'function') { switchSection('swipe'); } } catch (e) {}
    try { if (typeof loadSwipeDeck === 'function') { await loadSwipeDeck(); } } catch (e) {}
  }

  /* ==========================================================================
     掛載：包裝 showDashboard / showAuth / onGoogleLogin
     （僅新增前置檢查，完全不改動 OAuth 與網址列 access_token 處理）
     ========================================================================== */
  function installHooks() {
    var _showDashboard = window.showDashboard;
    if (typeof _showDashboard === 'function' && !_showDashboard.__cmWrapped) {
      var wrappedDash = async function () {
        var r = await _showDashboard.apply(this, arguments);
        try { await runProfileGate(); } catch (e) { console.warn('[onboarding_v2] gate', e); }
        return r;
      };
      wrappedDash.__cmWrapped = true;
      window.showDashboard = wrappedDash;
    }

    var _showAuth = window.showAuth;
    if (typeof _showAuth === 'function' && !_showAuth.__cmGated) {
      var gatedAuth = function () {
        if (!loggedIn() && !getPending() && !getRouted()) { promptPick(); return; }
        return _showAuth.apply(this, arguments);
      };
      gatedAuth.__cmGated = true;
      window.showAuth = gatedAuth;
    }

    var _google = window.onGoogleLogin;
    if (typeof _google === 'function' && !_google.__cmGated) {
      var gatedGoogle = function () {
        if (!loggedIn() && !getPending() && !getRouted()) { promptPick(); return; }
        return _google.apply(this, arguments);
      };
      gatedGoogle.__cmGated = true;
      window.onGoogleLogin = gatedGoogle;
    }
  }

  /* ---------------- 樣式（自帶深色毛玻璃，避免動到 index.html） ---------------- */
  function injectStyles() {
    if (document.getElementById('cmOnboardStyle')) { return; }
    var css = ''
      + '#cmToast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(20px);z-index:100000;'
      + 'max-width:86vw;background:rgba(22,24,31,.96);color:#fde7d7;border:1px solid rgba(249,115,22,.45);'
      + 'border-radius:14px;padding:11px 16px;font-size:.84rem;line-height:1.45;text-align:center;'
      + 'box-shadow:0 12px 34px rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:.28s ease;}'
      + '#cmToast.show{opacity:1;transform:translateX(-50%) translateY(0);}'
      /* 聚光燈 */
      + '.cm-spot-bg{position:fixed;inset:0;z-index:99998;display:flex;align-items:flex-start;justify-content:center;'
      + 'padding:18px 14px 40px;overflow:auto;'
      + 'background:radial-gradient(circle at 50% 26%,rgba(249,115,22,.20),rgba(3,4,8,.86) 62%);'
      + '-webkit-backdrop-filter:blur(15px);backdrop-filter:blur(15px);transition:opacity .26s ease;}'
      + '.cm-spot-bg.cm-out{opacity:0;}'
      + '.cm-spot-card{margin:auto;max-width:432px;width:100%;border-radius:22px;padding:22px 18px 20px;'
      + 'background:linear-gradient(160deg,rgba(28,30,40,.94),rgba(16,17,24,.96));'
      + 'border:1px solid rgba(255,255,255,.12);box-shadow:0 24px 60px rgba(0,0,0,.6);color:#e8eaf0;}'
      + '.cm-spot-badge{display:inline-block;font-size:.72rem;font-weight:700;letter-spacing:.02em;'
      + 'background:linear-gradient(90deg,#f97316,#ec4899);color:#fff;padding:5px 12px;border-radius:999px;margin-bottom:12px;}'
      + '.cm-spot-title{margin:0 0 8px;font-size:1.32rem;font-weight:800;'
      + 'background:linear-gradient(90deg,#fb923c,#f472b6);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;}'
      + '.cm-spot-sub{margin:0 0 16px;font-size:.86rem;line-height:1.6;color:#9ca3af;}'
      + '.cm-spot-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}'
      + '.cm-spot-item{background:rgba(255,255,255,.045);border:1.5px solid rgba(255,255,255,.10);border-radius:15px;'
      + 'padding:14px 10px;text-align:center;cursor:pointer;transition:.18s;user-select:none;}'
      + '.cm-spot-item:hover{border-color:rgba(249,115,22,.55);transform:translateY(-1px);}'
      + '.cm-spot-item.sel{border-color:#f97316;background:rgba(249,115,22,.16);box-shadow:0 0 0 1px rgba(249,115,22,.5) inset;}'
      + '.cm-spot-ico{font-size:1.7rem;line-height:1;}'
      + '.cm-spot-nm{margin-top:7px;font-size:.78rem;font-weight:700;line-height:1.35;}'
      + '.cm-spot-morebtn{margin-top:12px;width:100%;background:rgba(255,255,255,.05);color:#cbd5e1;'
      + 'border:1px dashed rgba(255,255,255,.22);border-radius:12px;padding:10px;font-size:.82rem;cursor:pointer;transition:.18s;}'
      + '.cm-spot-morebtn:hover{border-color:rgba(249,115,22,.6);color:#fdba74;}'
      + '.cm-spot-all{margin-top:10px;}'
      + '.cm-spot-sel{width:100%;background:#12141b;color:#e8eaf0;border:1px solid rgba(255,255,255,.18);'
      + 'border-radius:12px;padding:11px 12px;font-size:.86rem;}'
      + '.cm-spot-confirm{margin-top:16px;width:100%;border:none;border-radius:14px;padding:14px;font-size:.95rem;font-weight:800;'
      + 'color:#fff;cursor:pointer;background:linear-gradient(90deg,#f97316,#ec4899);box-shadow:0 10px 26px rgba(236,72,153,.32);transition:.18s;}'
      + '.cm-spot-confirm:disabled{opacity:.42;cursor:not-allowed;box-shadow:none;filter:grayscale(.3);}'
      + '.cm-spot-hint{margin:11px 0 0;text-align:center;font-size:.72rem;color:#6b7280;}'
      /* 精靈 */
      + '.cm-wiz-bg{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:18px;overflow:auto;'
      + 'background:radial-gradient(circle at 50% 30%,rgba(56,189,248,.16),rgba(3,4,8,.9) 64%);'
      + '-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);}'
      + '.cm-wiz-bg.hidden{display:none;}'
      + '.cm-wiz-card{margin:auto;max-width:432px;width:100%;border-radius:22px;padding:24px 18px 20px;'
      + 'background:linear-gradient(160deg,rgba(28,30,40,.95),rgba(15,16,23,.97));'
      + 'border:1px solid rgba(255,255,255,.12);box-shadow:0 24px 60px rgba(0,0,0,.6);color:#e8eaf0;}'
      + '.cm-wiz-badge{display:inline-block;font-size:.72rem;font-weight:700;color:#7dd3fc;'
      + 'background:rgba(56,189,248,.12);border:1px solid rgba(56,189,248,.35);padding:5px 12px;border-radius:999px;margin-bottom:14px;}'
      + '.cm-wiz-prog{display:flex;gap:6px;margin-bottom:18px;}'
      + '.cm-wiz-seg{flex:1;height:5px;border-radius:999px;background:rgba(255,255,255,.14);transition:.25s;}'
      + '.cm-wiz-seg.on{background:linear-gradient(90deg,#38bdf8,#ec4899);}'
      + '.cm-wiz-q{margin:0 0 8px;font-size:1.36rem;font-weight:800;}'
      + '.cm-wiz-sub{margin:0 0 18px;font-size:.86rem;line-height:1.6;color:#9ca3af;}'
      + '.cm-wiz-opts{display:flex;flex-direction:column;gap:10px;}'
      + '.cm-wiz-opt{width:100%;text-align:left;background:rgba(255,255,255,.05);color:#e8eaf0;'
      + 'border:1.5px solid rgba(255,255,255,.12);border-radius:14px;padding:15px 16px;font-size:.94rem;font-weight:600;cursor:pointer;transition:.18s;}'
      + '.cm-wiz-opt:hover{border-color:rgba(56,189,248,.55);}'
      + '.cm-wiz-opt.sel{border-color:#38bdf8;background:rgba(56,189,248,.15);box-shadow:0 0 0 1px rgba(56,189,248,.5) inset;}'
      + '.cm-wiz-year{width:100%;background:#12141b;color:#e8eaf0;border:1.5px solid rgba(255,255,255,.18);border-radius:14px;padding:15px 14px;font-size:.95rem;}'
      + '.cm-wiz-nav{display:flex;gap:10px;margin-top:22px;}'
      + '.cm-wiz-prev{flex:0 0 auto;background:rgba(255,255,255,.06);color:#cbd5e1;border:1px solid rgba(255,255,255,.18);'
      + 'border-radius:13px;padding:13px 16px;font-size:.86rem;cursor:pointer;}'
      + '.cm-wiz-next{flex:1;border:none;border-radius:13px;padding:14px;font-size:.95rem;font-weight:800;color:#fff;cursor:pointer;'
      + 'background:linear-gradient(90deg,#38bdf8,#ec4899);box-shadow:0 10px 26px rgba(56,189,248,.28);transition:.18s;}'
      + '.cm-wiz-next.is-final{background:linear-gradient(90deg,#f97316,#ec4899);box-shadow:0 10px 26px rgba(236,72,153,.34);}'
      + '.cm-wiz-next:disabled{opacity:.42;cursor:not-allowed;box-shadow:none;filter:grayscale(.3);}'
      + '.cm-wiz-hint{margin:14px 0 0;text-align:center;font-size:.72rem;color:#6b7280;}';
    var st = document.createElement('style');
    st.id = 'cmOnboardStyle';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function boot() {
    injectStyles();
    installHooks();
    try { initGuestGate(); } catch (e) { console.warn('[onboarding_v2] guest gate', e); }
    /* 保險：若 session 較晚才解析完成，稍後再檢查一次 */
    setTimeout(function () { try { runProfileGate(); } catch (e) {} }, 1600);
    setTimeout(function () { try { runProfileGate(); } catch (e) {} }, 3200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
