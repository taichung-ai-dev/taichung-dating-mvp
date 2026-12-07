/**
 * CircleMatch Phase 1 Fix Plugin (v20261204_6)
 * - Eliminates 401 Unauthorized errors by caching profile fetch and using valid session.
 * - Strict DOM singleton lock (#cm-profile-enhance-box) preventing blinking.
 * - Dark mode glassmorphism styling (rgba(20, 22, 28, 0.88)).
 */

(function() {
  console.log("Phase 1 Fix Plugin v20261204_6 loaded.");

  const PROFILE_FIELDS = [
    { key: "birth_year", label: "出生年份" },
    { key: "looking_for", label: "想認識的對象" },
    { key: "city", label: "居住城市" },
    { key: "height", label: "身高" },
    { key: "body_type", label: "體態" },
    { key: "zodiac", label: "星座" },
    { key: "languages", label: "學歷" },
    { key: "profession", label: "職業" },
    { key: "family_plan", label: "家庭計畫" },
    { key: "communication_style", label: "溝通風格" },
    { key: "love_language", label: "愛的語言" },
    { key: "dating_expectation", label: "交往期待" },
    { key: "pets", label: "寵物" },
    { key: "drinking", label: "飲酒習慣" },
    { key: "smoking", label: "抽菸習慣" },
    { key: "exercise", label: "運動習慣" },
    { key: "bio", label: "自我介紹" },
    { key: "gender", label: "性別" },
    { key: "home_circle", label: "生活圈" }
  ];

  const SOUL_PROMPTS = [
    "✨ 靈魂破冰卡 1：如果週末只能去一個地方，你會選擇山林還是海邊？",
    "✨ 靈魂破冰卡 2：你覺得一段理想關係中最重要的事情是什麼？",
    "✨ 靈魂破冰卡 3：最近深刻影響你的一本書、一首歌或一部電影？"
  ];

  let cachedProfileData = null;
  let isFetchingProfile = false;

  function openSettings() {
    const settingsBtn = document.querySelector('#settings-btn') || 
                        document.querySelector('[onclick*="settings"]') || 
                        document.querySelector('.settings-trigger') || 
                        Array.from(document.querySelectorAll('button, a')).find(el => (el.textContent || '').includes('設定') || (el.textContent || '').includes('⚙'));
    if (settingsBtn) {
      settingsBtn.click();
    } else if (typeof openSettingsModal === 'function') {
      openSettingsModal();
    } else {
      const gear = document.querySelector('.fa-gear, .fa-cog');
      if (gear && gear.closest('button')) gear.closest('button').click();
      else alert('請點擊右上方齒輪或前往個人設定');
    }
  }

  function cleanupDOM() {
    // 1. Remove redundant '修改圈層' and '見面護照'
    const elements = document.querySelectorAll('button, span, div, a');
    elements.forEach(el => {
      const text = (el.textContent || '').trim();
      if ((text.includes('修改圈層') || text.includes('見面護照')) && text.length < 25) {
        el.remove();
      }
    });

    // 2. Ensure exactly ONE top right settings gear icon
    let gears = Array.from(document.querySelectorAll('button, a, div, span')).filter(el => {
      const t = (el.textContent || '').trim();
      return (t === '⚙' || t.includes('⚙') || el.querySelector('.fa-gear, .fa-cog')) && el.getBoundingClientRect().height < 80;
    });

    if (gears.length > 1) {
      for (let i = 1; i < gears.length; i++) {
        gears[i].remove();
      }
    } else if (gears.length === 0) {
      const gearBtn = document.createElement('button');
      gearBtn.id = 'phase1-injected-gear';
      gearBtn.innerHTML = '⚙';
      gearBtn.style.cssText = "position: fixed; top: 12px; right: 16px; z-index: 9999; background: rgba(20, 22, 28, 0.88); color: white; border: 1px solid rgba(255,255,255,0.2); width: 40px; height: 40px; border-radius: 50%; font-size: 20px; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.4); backdrop-filter: blur(8px);";
      gearBtn.onclick = openSettings;
      document.body.appendChild(gearBtn);
    }
  }

  async function fetchUserProfileOnce() {
    if (cachedProfileData !== null || isFetchingProfile) return cachedProfileData;
    isFetchingProfile = true;

    try {
      let sb = window.supabaseClient || window.supabase;
      if (!sb && typeof sbClient !== 'undefined') sb = sbClient;
      
      if (sb && sb.auth) {
        const { data: sessionData } = await sb.auth.getSession();
        if (sessionData && sessionData.session) {
          const user = sessionData.session.user;
          const { data, error } = await sb.from('users_profile').select('*').eq('id', user.id).single();
          if (!error && data) {
            cachedProfileData = data;
            return cachedProfileData;
          }
        }
      }

      // Fallback to localStorage auth token
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.includes('auth-token')) {
          const val = JSON.parse(localStorage.getItem(key));
          if (val && val.user && val.user.id) {
            cachedProfileData = val.user; // fallback obj
            return cachedProfileData;
          }
        }
      }
    } catch (e) {
      console.warn("Profile fetch skipped/cached:", e);
    }
    cachedProfileData = {}; // empty object to prevent re-fetching 401 loop
    return cachedProfileData;
  }

  async function renderProfileAddons() {
    // Check singleton lock: if #cm-profile-enhance-box already exists, do NOT re-render (prevents blinking)
    if (document.getElementById('cm-profile-enhance-box')) return;

    const allBtns = Array.from(document.querySelectorAll('button, a'));
    const logoutBtn = allBtns.find(el => (el.textContent || '').trim().includes('登出'));
    
    if (!logoutBtn) return;

    const container = document.createElement('div');
    container.id = 'cm-profile-enhance-box';
    container.style.cssText = "margin: 20px 0; padding: 16px; background: rgba(20, 22, 28, 0.88); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 16px; backdrop-filter: blur(12px); color: #e2e8f0; box-shadow: 0 8px 32px rgba(0,0,0,0.4);";
    logoutBtn.parentElement.insertBefore(container, logoutBtn);

    const profile = await fetchUserProfileOnce() || {};
    const unfilledFields = PROFILE_FIELDS.filter(f => !profile[f.key] || profile[f.key] === '' || (Array.isArray(profile[f.key]) && profile[f.key].length === 0));
    const filledCount = PROFILE_FIELDS.length - unfilledFields.length;
    const completionRate = Math.round((filledCount / PROFILE_FIELDS.length) * 100);

    container.innerHTML = `
      <div id="phase1-dark-red-banner" style="background: linear-gradient(135deg, #742a2a, #9b2c2c); color: white; padding: 12px 16px; border-radius: 10px; font-weight: bold; cursor: pointer; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.15);">
        <span>❗ 完成您的個人資料（目前 ${completionRate}%）</span>
        <span style="font-size: 12px; background: rgba(255,255,255,0.2); padding: 4px 10px; border-radius: 6px;">立即設定 ⚙</span>
      </div>

      <div style="font-size: 13px; font-weight: bold; color: #fc8181; margin-bottom: 6px;">🔴 未填寫項目快速補全：</div>
      <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 16px;">
        ${unfilledFields.map(f => `<span class="unfilled-capsule" style="background: rgba(255,255,255,0.08); color: #feb2b2; border: 1px solid rgba(252,129,129,0.3); padding: 4px 10px; border-radius: 16px; font-size: 12px; cursor: pointer; transition: all 0.2s;">🔴 ${f.label}</span>`).join('')}
      </div>

      <div style="font-size: 13px; font-weight: bold; color: #90cdf4; margin-bottom: 8px;">✨ 靈魂提示破冰牆：</div>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        ${SOUL_PROMPTS.map(p => `<div style="background: rgba(255,255,255,0.06); border-left: 4px solid #3182ce; padding: 10px 12px; border-radius: 8px; font-size: 13px; color: #e2e8f0; border-top: 1px solid rgba(255,255,255,0.04);">${p}</div>`).join('')}
        <div style="background: rgba(255,255,255,0.06); border-left: 4px solid #38a169; padding: 10px 12px; border-radius: 8px; font-size: 13px; color: #e2e8f0; border-top: 1px solid rgba(255,255,255,0.04);">🎵 最近都在聽的歌：Laufey - From the Start</div>
      </div>
    `;

    container.querySelector('#phase1-dark-red-banner').onclick = openSettings;
    container.querySelectorAll('.unfilled-capsule').forEach(el => {
      el.onclick = openSettings;
    });
  }

  // Polling for DOM cleanup and single-shot profile render
  setInterval(() => {
    cleanupDOM();
    renderProfileAddons();
  }, 800);

  setTimeout(() => {
    cleanupDOM();
    renderProfileAddons();
  }, 300);

})();

/* ==========================================================================
   全站圖片破圖兜底防閃爍保護（append 2026-12-05，數發部長）
   1) 任何 <img> 載入失敗 → 立即 img.onerror=null 斷開重試迴圈（根除閃爍）
   2) 自動替換為深色毛玻璃漸層高質感頭像 SVG Data URI，並清空 alt（絕不露破圖/alt 文字）
   3) 靜態掃描 + MutationObserver + 週期掃描，涵蓋動態插入的頭像與滑卡照片
   ========================================================================= */
(function () {
  'use strict';
  var PLACEHOLDER = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#252b3d"/><stop offset="1" stop-color="#12141c"/></linearGradient>' +
    '<linearGradient id="fg" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#4a5573"/><stop offset="1" stop-color="#333b52"/></linearGradient></defs>' +
    '<rect width="200" height="200" rx="20" fill="url(#bg)"/>' +
    '<circle cx="100" cy="80" r="33" fill="url(#fg)"/>' +
    '<path d="M40 190c0-38 27-66 60-66s60 28 60 66z" fill="url(#fg)"/>' +
    '</svg>'
  );

  function applyFallback(img) {
    try {
      img.onerror = null;                 /* 斷開重試迴圈，徹底根除閃爍 */
      img.removeAttribute('onerror');
      var cur = img.src || '';
      if (cur.indexOf('data:image/svg+xml') === 0) { return; }   /* 已是佔位圖，不重複處理 */
      img.setAttribute('alt', '');        /* 絕不露出 alt 文字 */
      if (img.style && !img.style.objectFit) { img.style.objectFit = 'cover'; }
      img.setAttribute('data-cm-imgfail', '1');
      img.src = PLACEHOLDER;
    } catch (e) {}
  }

  function guardImg(img) {
    if (!img || img.tagName !== 'IMG' || img.__cmImgGuarded) { return; }
    img.__cmImgGuarded = true;
    img.onerror = function () { applyFallback(img); };   /* 兼顧行內 onerror 之用戶 */
    img.addEventListener('error', function () { applyFallback(img); });
    try {
      if (img.complete && img.naturalWidth === 0 && img.src && img.src.indexOf('data:') !== 0) {
        applyFallback(img);             /* 已載入失敗者立即兜底 */
      }
    } catch (e) {}
  }

  function scan(root) {
    var scope = root || document;
    if (!scope.querySelectorAll) { return; }
    var imgs = scope.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) { guardImg(imgs[i]); }
  }

  scan(document);
  try {
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        if (!added) { continue; }
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n && n.nodeType === 1) {
            if (n.tagName === 'IMG') { guardImg(n); } else { scan(n); }
          }
        }
      }
    });
    mo.observe(document.documentElement || document.body, { childList: true, subtree: true });
  } catch (e) {}
  window.addEventListener('load', function () { scan(document); });
  setInterval(function () { scan(document); }, 1500);
})();

/* ==========================================================================
   phase1_fix.js 追加（v20261206_2，數發部長）
   ① 登入就緒後強制以雲端真實資料覆蓋預設演示（重取 users_profile 並重繪）
   ② iPhone 頂部導覽列 sticky 修復（⚙ 設定齒輪不再滑出螢幕）
   ========================================================================== */
(function () {
  'use strict';

  function sb() { try { return sbClient; } catch (e) { return window.sbClient || null; } }

  var synced = false, tries = 0, timer = null;

  /* 直接覆寫前台顯示節點（即使 showDashboard 尚未觸發也先確保不顯示預設值） */
  function overwriteDom(p) {
    if (!p) { return; }
    try {
      var mn = document.getElementById('memberNickname');
      if (mn && p.nickname) { mn.textContent = p.nickname; }
      var mc = document.getElementById('memberCircle');
      if (mc && p.home_circle && typeof circleLabel === 'function') { mc.textContent = circleLabel(p.home_circle); }
      var nb = document.getElementById('navUserBadge');
      if (nb) { nb.textContent = '🎫 見面護照：' + (p.free_meet_quota == null ? 3 : p.free_meet_quota) + ' 次'; }
      if (p.avatar_url) {
        var ap = document.getElementById('avatarPreview'); if (ap) { ap.src = p.avatar_url; }
        /* ★修復：嚴禁在此寫 roomAvatar —— 那會把「我自己」的頭像蓋到聊天室對方標題列。
           （聊天室標題列的唯一寫入者為 moments_wall_v2.js 的 setRoomPartner()） */
      }
    } catch (e) {}
  }

  async function forceSync() {
    if (synced) { return true; }
    var c = sb();
    if (!c || !c.auth) { return false; }

    /* 必須先有登入者 session；未就緒 → 不覆蓋、稍後重試 */
    var sess = null;
    try { var r = await c.auth.getSession(); sess = r && r.data && r.data.session; } catch (e) {}
    if (!sess || !sess.user) { return false; }

    var uid = sess.user.id;
    var prof = null;
    try {
      var q = await c.from('users_profile').select('*').eq('id', uid).single();
      if (q && q.data) { prof = q.data; }
    } catch (e) {}

    if (!prof) { return false; }   /* 未取得有效雲端資料 → 絕不以預設覆蓋，持續重試 */

    /* 以雲端唯一真相覆蓋前端狀態，再交由站方 showDashboard 完整重繪（含真實配對） */
    try { currentUser = sess.user; } catch (e) {}
    try { currentProfile = prof; } catch (e) {}
    try { galleryPhotos = Array.isArray(prof.photo_gallery) ? prof.photo_gallery.slice(0, 6) : []; } catch (e) {}

    overwriteDom(prof);

    /* ★修復：若使用者正身處聊天室內，嚴禁呼叫 showDashboard()。
       showDashboard() 結尾會執行 switchSection('swipe')，而 switchSection 第一件事就是把
       #screenChatRoom 加上 hidden → 造成「對話先不見、過一下又出現」甚至被踢出房間。
       改為：只更新資料與列表，完全不改變目前所在畫面。 */
    var __inRoom = false;
    try {
      var __rEl = document.getElementById('screenChatRoom');
      __inRoom = !!(__rEl && !__rEl.classList.contains('hidden'));
    } catch (e) {}

    if (!__inRoom) {
      try { if (typeof showDashboard === 'function') { await showDashboard(); } } catch (e) { console.warn('[phase1_fix] showDashboard', e && e.message); }
    } else {
      console.info('[phase1_fix] 偵測到聊天室開啟中 → 跳過 showDashboard()，避免被強制切回滑卡頁');
    }
    try { if (typeof renderGallery === 'function') { renderGallery(); } } catch (e) {}
    try { if (typeof loadMatchedIds === 'function') { await loadMatchedIds(); } } catch (e) {}
    try { if (typeof renderChatList === 'function') { await renderChatList(); } } catch (e) {}

    overwriteDom(prof);
    synced = true;
    console.info('[phase1_fix] 已同步雲端真實資料 →', prof.nickname || '(無暱稱)', '| id=' + String(uid).slice(0, 6) + '…');
    return true;
  }

  function schedule(ms) {
    if (synced) { return; }
    if (timer) { clearTimeout(timer); }
    timer = setTimeout(tick, ms || 1500);
  }
  async function tick() {
    tries++;
    var ok = false;
    try { ok = await forceSync(); } catch (e) {}
    if (!ok && tries < 40) { schedule(1500); }   /* 未就緒 → 等待重試，絕不提前以預設覆蓋 */
  }

  function boot() {
    /* 1) 監聽登入狀態：一取得 session 立即強制同步 */
    try {
      var c = sb();
      if (c && c.auth && typeof c.auth.onAuthStateChange === 'function' && !window.__cmForceSyncHooked) {
        window.__cmForceSyncHooked = true;
        c.auth.onAuthStateChange(function (evt) {
          if (evt === 'SIGNED_IN' || evt === 'INITIAL_SESSION' || evt === 'TOKEN_REFRESHED' || evt === 'USER_UPDATED') {
            synced = false; tries = 0;
            setTimeout(function () { tick(); }, 400);
          }
        });
      }
    } catch (e) {}
    /* 2) 首載輪詢（涵蓋 session 較晚就緒與 OAuth 回跳） */
    schedule(600);
    setTimeout(function () { synced = false; tick(); }, 2500);
    setTimeout(function () { synced = false; tick(); }, 6000);
  }

  /* ★ 測試／除錯鉤子：強制重跑一次雲端同步（供自動化回歸檢測驗證「不會被踢出聊天室」）。
     等同 forceSync()，但先解除 synced 一次性鎖，確保真的執行。 */
  window.__cmForceSyncNow = function () {
    try { synced = false; tries = 0; return forceSync(); } catch (e) { return false; }
  };

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();

/* ② iPhone 頂部導覽列 sticky 修復（⚙ 設定齒輪永遠停最上方）
   真凶：#frame{overflow-x:hidden} 會使 overflow-y 被計算為 auto → 產生滾動容器 → sticky 失效。
   解法：套用指定的 sticky 樣式外，另將 #frame 的 overflow-x 改為 clip（不建立滾動容器）。 */
(function () {
  'use strict';
  if (document.getElementById('cmStickyHeaderStyle')) { return; }
  var css = ''
    + '.topbar{position:sticky !important;top:0 !important;z-index:9999 !important;'
    + 'padding-top:max(12px, env(safe-area-inset-top)) !important;'
    + 'background:rgba(11,15,25,.92) !important;'
    + '-webkit-backdrop-filter:blur(12px) !important;backdrop-filter:blur(12px) !important;}'
    + '#frame{overflow-x:clip !important;}'
    + '.top-right{position:relative;z-index:10000 !important;}';
  var st = document.createElement('style');
  st.id = 'cmStickyHeaderStyle';
  st.textContent = css;
  document.head.appendChild(st);
})();