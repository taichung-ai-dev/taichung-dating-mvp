/* ============================================================================
   calm_amber_halo.js — 20261228_1
   Dating_MVP / CircleMatch — 三層非焦慮琥珀微光通知（獨立水密隔艙）

   設計：
     ・純 CSS 覆寫既有徽章/紅點/新配對卡，不刪換 DOM，不改 textContent。
     ・MutationObserver + 120ms debounce 低成本 refresh；
       window.__cmResonanceTest.scorePair() 只讀計算，不寫 DB。
     ・#messagesList 捕捉 click（不攔截預設行為）為 row 加 .cm-halo-dissipate，
       280ms 露珠淡出；prefers-reduced-motion 改靜態/立即。
     ・零 Supabase 寫入、零 Auth/OAuth 變更、零流式舞台高度/佈局改動。
   ========================================================================== */
(function () {
  'use strict';

  if (window.__cmCalmHalo) return;

  var VERSION = '20261228_1';
  var STYLE_ID = 'cmCalmHaloStyle';
  var CSS = [
    '/* ---- 底層徽章/紅點：只覆寫視覺，保留文字/ARIA/點擊委派 ---- */',
    '#likesBadge, #chatUnreadBadge {',
    '  width: 17px !important;',
    '  height: 17px !important;',
    '  min-width: 17px !important;',
    '  max-width: 17px !important;',
    '  padding: 0 !important;',
    '  font-size: 0 !important;',
    '  line-height: 17px !important;',
    '  color: transparent !important;',
    '  background: transparent !important;',
    '  border: 0 !important;',
    '  text-shadow: none !important;',
    '  box-sizing: border-box;',
    '}',
    '#likesBadge::before, #chatUnreadBadge::before {',
    '  content: "";',
    '  position: absolute;',
    '  inset: 0;',
    '  border-radius: 50%;',
    '  border: 1.5px solid rgba(251, 191, 36, .55);',
    '  background: transparent;',
    '  box-shadow: 0 0 8px rgba(251, 191, 36, .22);',
    '  transition: background .18s ease, border-color .18s ease, box-shadow .18s ease;',
    '}',
    '#likesBadge::after, #chatUnreadBadge::after {',
    '  content: "";',
    '  position: absolute;',
    '  inset: 3px;',
    '  border-radius: 50%;',
    '  border: 1px solid rgba(251, 191, 36, .55);',
    '  opacity: 0;',
    '  pointer-events: none;',
    '}',
    '#likesBadge[data-cm-halo="idle"], #chatUnreadBadge[data-cm-halo="idle"] {',
    '  background: transparent !important;',
    '}',
    '#likesBadge[data-cm-halo="idle"]::before, #chatUnreadBadge[data-cm-halo="idle"]::before {',
    '  border-color: rgba(148, 163, 184, .38);',
    '  box-shadow: none;',
    '}',
    '#likesBadge[data-cm-halo="solid"], #chatUnreadBadge[data-cm-halo="solid"] {',
    '  background: radial-gradient(circle at 35% 30%, #fde68a 0 16%, #fbbf24 34%, #f59e0b 62%, #b45309 100%) !important;',
    '  border: 0 !important;',
    '}',
    '#likesBadge[data-cm-halo="solid"]::before, #chatUnreadBadge[data-cm-halo="solid"]::before {',
    '  border: 0;',
    '  background: radial-gradient(circle at 35% 30%, #fde68a 0 16%, #fbbf24 34%, #f59e0b 62%, #b45309 100%);',
    '  box-shadow: 0 0 10px rgba(251, 191, 36, .72), 0 0 22px rgba(245, 158, 11, .38);',
    '  animation: cmCalmBreathe 2.6s ease-in-out infinite;',
    '}',
    '#likesBadge[data-cm-halo="resonance"], #chatUnreadBadge[data-cm-halo="resonance"] {',
    '  background: transparent !important;',
    '  border: 0 !important;',
    '}',
    '#likesBadge[data-cm-halo="resonance"]::before, #chatUnreadBadge[data-cm-halo="resonance"]::before {',
    '  border: 2px solid #38bdf8;',
    '  background: transparent;',
    '  box-shadow: 0 0 12px rgba(56, 189, 248, .58), 0 0 24px rgba(251, 191, 36, .42);',
    '  animation: cmCalmResonance 2.8s ease-in-out infinite;',
    '}',
    '#likesBadge[data-cm-halo="resonance"]::after, #chatUnreadBadge[data-cm-halo="resonance"]::after {',
    '  inset: 3px;',
    '  border: 1px solid rgba(251, 191, 36, .92);',
    '  opacity: .85;',
    '  animation: cmCalmResonanceInner 2.8s ease-in-out infinite;',
    '}',
    '/* ---- .msg-dot：9px 幾何光點，狀態三用雙環（absolute，不改 row 高度） ---- */',
    '.msg-dot {',
    '  position: relative;',
    '  width: 9px !important;',
    '  height: 9px !important;',
    '  min-width: 9px !important;',
    '  max-width: 9px !important;',
    '  background: transparent !important;',
    '  border: 0 !important;',
    '  box-shadow: none !important;',
    '  flex: 0 0 auto;',
    '}',
    '.msg-dot::before, .msg-dot::after {',
    '  content: "";',
    '  position: absolute;',
    '  left: 50%;',
    '  top: 50%;',
    '  transform: translate(-50%, -50%);',
    '  border-radius: 50%;',
    '  pointer-events: none;',
    '}',
    '.msg-dot::before {',
    '  width: 9px;',
    '  height: 9px;',
    '  background: transparent;',
    '  box-shadow: none;',
    '}',
    '.msg-dot::after {',
    '  width: 15px;',
    '  height: 15px;',
    '  border: 1px solid rgba(251, 191, 36, .72);',
    '  opacity: 0;',
    '}',
    '.msg-dot[data-cm-halo="solid"]::before {',
    '  background: radial-gradient(circle at 35% 30%, #fde68a 0 18%, #fbbf24 38%, #f59e0b 66%, #b45309 100%);',
    '  box-shadow: 0 0 9px rgba(251, 191, 36, .72), 0 0 18px rgba(245, 158, 11, .38);',
    '  animation: cmCalmBreathe 2.6s ease-in-out infinite;',
    '}',
    '.msg-dot[data-cm-halo="resonance"]::before {',
    '  width: 9px;',
    '  height: 9px;',
    '  border: 1.5px solid #38bdf8;',
    '  background: transparent;',
    '  box-shadow: 0 0 9px rgba(56, 189, 248, .58), 0 0 18px rgba(251, 191, 36, .38);',
    '  animation: cmCalmResonance 2.8s ease-in-out infinite;',
    '}',
    '.msg-dot[data-cm-halo="resonance"]::after {',
    '  width: 16px;',
    '  height: 16px;',
    '  border: 1px solid rgba(251, 191, 36, .92);',
    '  opacity: .9;',
    '  animation: cmCalmResonanceRing 2.8s ease-out infinite;',
    '}',
    '/* ---- .new-card：角落幾何點；#vnLikesEntry 沒有 data-partner-id，故不受影響 ---- */',
    '.new-card {',
    '  position: relative;',
    '  cursor: pointer;',
    '}',
    '.new-card::before, .new-card::after {',
    '  content: "";',
    '  position: absolute;',
    '  right: 8px;',
    '  top: 8px;',
    '  border-radius: 50%;',
    '  pointer-events: none;',
    '}',
    '.new-card::before {',
    '  width: 9px;',
    '  height: 9px;',
    '  background: transparent;',
    '  box-shadow: none;',
    '}',
    '.new-card::after {',
    '  width: 17px;',
    '  height: 17px;',
    '  border: 1px solid rgba(251, 191, 36, .72);',
    '  opacity: 0;',
    '}',
    '.new-card[data-cm-halo="solid"]::before {',
    '  background: radial-gradient(circle at 35% 30%, #fde68a 0 18%, #fbbf24 38%, #f59e0b 66%, #b45309 100%);',
    '  box-shadow: 0 0 9px rgba(251, 191, 36, .72), 0 0 18px rgba(245, 158, 11, .38);',
    '  animation: cmCalmBreathe 2.6s ease-in-out infinite;',
    '}',
    '.new-card[data-cm-halo="resonance"]::before {',
    '  width: 9px;',
    '  height: 9px;',
    '  border: 1.5px solid #38bdf8;',
    '  background: transparent;',
    '  box-shadow: 0 0 9px rgba(56, 189, 248, .58), 0 0 18px rgba(251, 191, 36, .38);',
    '  animation: cmCalmResonance 2.8s ease-in-out infinite;',
    '}',
    '.new-card[data-cm-halo="resonance"]::after {',
    '  width: 18px;',
    '  height: 18px;',
    '  border: 1px solid rgba(251, 191, 36, .92);',
    '  opacity: .9;',
    '  animation: cmCalmResonanceRing 2.8s ease-out infinite;',
    '}',
    '/* ---- 💬 訊息標題旁的極細靜謐小環 ---- */',
    '#screenChats h2 { position: relative; }',
    '#chatMessagesHalo {',
    '  position: absolute;',
    '  right: -22px;',
    '  top: 50%;',
    '  width: 8px;',
    '  height: 8px;',
    '  margin-top: -4px;',
    '  border: 1px solid rgba(251, 191, 36, .55);',
    '  border-radius: 50%;',
    '  box-shadow: 0 0 8px rgba(251, 191, 36, .28);',
    '  opacity: .9;',
    '  pointer-events: none;',
    '}',
    '#screenChats[data-cm-halo-state="active"] #chatMessagesHalo {',
    '  border-color: #fbbf24;',
    '  box-shadow: 0 0 10px rgba(251, 191, 36, .55);',
    '}',
    '/* ---- 峰終露珠消散：不攔截預設行為，不改 layout ---- */',
    '.cm-halo-dissipate {',
    '  animation: cmCalmDrop 280ms ease-out forwards;',
    '}',
    '@keyframes cmCalmBreathe {',
    '  0%, 100% { opacity: .78; transform: scale(1); }',
    '  50% { opacity: 1; transform: scale(1.08); }',
    '}',
    '@keyframes cmCalmResonance {',
    '  0%, 100% { opacity: .72; transform: scale(1); }',
    '  50% { opacity: 1; transform: scale(1.1); }',
    '}',
    '@keyframes cmCalmResonanceRing {',
    '  0% { opacity: 0; transform: translate(-50%, -50%) scale(.55); }',
    '  35% { opacity: .9; }',
    '  100% { opacity: 0; transform: translate(-50%, -50%) scale(1.55); }',
    '}',
    '@keyframes cmCalmResonanceInner {',
    '  0%, 100% { opacity: .45; transform: scale(.88); }',
    '  50% { opacity: .95; transform: scale(1.08); }',
    '}',
    '@keyframes cmCalmDrop {',
    '  0% { opacity: 1; filter: brightness(1); }',
    '  100% { opacity: 0; filter: brightness(1.65); }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  #likesBadge[data-cm-halo="solid"]::before,',
    '  #chatUnreadBadge[data-cm-halo="solid"]::before,',
    '  .msg-dot[data-cm-halo="solid"]::before,',
    '  .new-card[data-cm-halo="solid"]::before,',
    '  #likesBadge[data-cm-halo="resonance"]::before,',
    '  #chatUnreadBadge[data-cm-halo="resonance"]::before,',
    '  .msg-dot[data-cm-halo="resonance"]::before,',
    '  .new-card[data-cm-halo="resonance"]::before {',
    '    animation: none !important;',
    '  }',
    '  .msg-dot[data-cm-halo="resonance"]::after,',
    '  .new-card[data-cm-halo="resonance"]::after,',
    '  #likesBadge[data-cm-halo="resonance"]::after,',
    '  #chatUnreadBadge[data-cm-halo="resonance"]::after {',
    '    animation: none !important;',
    '    opacity: .75;',
    '  }',
    '  .cm-halo-dissipate { animation: none !important; }',
    '}',
    '/* 8 字以內的品牌小環不加入任何布局 */',
    '#chatMessagesHalo::after {',
    '  content: "";',
    '  position: absolute;',
    '  inset: -3px;',
    '  border: 1px solid rgba(56, 189, 248, .35);',
    '  border-radius: 50%;',
    '  opacity: 0;',
    '}',
    '#screenChats[data-cm-halo-state="active"] #chatMessagesHalo::after {',
    '  opacity: .8;',
    '  animation: cmCalmResonanceInner 2.8s ease-in-out infinite;',
    '}'
  ].join('\n');

  var styleEl = null;
  var observer = null;
  var debounceTimer = null;
  var booted = false;
  var recent = Object.create(null);
  var prevNewIds = Object.create(null);

  function q(sel) { return document.querySelector(sel); }
  function qa(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function raw(el) { return el ? String(el.textContent || '') : ''; }
  function count(el) {
    var n = parseInt((raw(el).replace(/[^\d]/g, '')), 10);
    return isNaN(n) ? 0 : n;
  }
  function setMode(el, mode, label) {
    if (!el) return;
    el.setAttribute('data-cm-halo', mode);
    if (label) el.setAttribute('aria-label', label);
  }
  function me() {
    try {
      if (typeof currentProfile !== 'undefined' && currentProfile) return currentProfile;
      if (typeof currentUser !== 'undefined' && currentUser) return currentUser;
    } catch (e) {}
    return window.currentProfile || window.currentUser || null;
  }
  function profileFor(pid) {
    if (!pid) return null;
    try {
      if (typeof matchedProfiles !== 'undefined' && matchedProfiles && matchedProfiles[pid]) return matchedProfiles[pid];
    } catch (e) {}
    return (window.matchedProfiles && window.matchedProfiles[pid]) || null;
  }
  function pool() {
    try {
      if (typeof window.__cmPoolAll === 'function') return window.__cmPoolAll() || [];
    } catch (e) {}
    return [];
  }
  function isResonant(pid) {
    var p = profileFor(pid);
    if (!p) return false;
    try {
      if (typeof window.__cmResonanceTest !== 'undefined' &&
          typeof window.__cmResonanceTest.scorePair === 'function') {
        var hit = window.__cmResonanceTest.scorePair(me(), p, pool());
        return !!(hit && hit.length);
      }
    } catch (e) {}
    return false;
  }
  function recentNew(pid) {
    return !!(pid && recent[pid] && (Date.now() - recent[pid]) < 15000);
  }
  function rowFor(pid) {
    var rows = qa('#messagesList .msg-row');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute('data-partner-id') === pid) return rows[i];
    }
    return null;
  }
  function pruneRecent() {
    var now = Date.now();
    Object.keys(recent).forEach(function (pid) {
      if (!recent[pid] || (now - recent[pid]) > 15000) delete recent[pid];
    });
  }
  function ensureHaloEl() {
    var h = q('#chatMessagesHalo');
    if (h) return h;
    var heading = q('#screenChats h2');
    if (!heading) return null;
    if (heading.textContent.indexOf('訊息') < 0) return null;
    h = document.createElement('span');
    h.id = 'chatMessagesHalo';
    h.className = 'cm-msg-halo';
    h.setAttribute('aria-hidden', 'true');
    heading.appendChild(h);
    return h;
  }
  function computeRow(row) {
    if (!row) return false;
    var pid = row.getAttribute('data-partner-id');
    if (!pid) return false;
    var hit = recentNew(pid) || isResonant(pid);
    row.setAttribute('data-cm-halo', hit ? 'resonance' : 'idle');
    var dot = row.querySelector('.msg-dot');
    if (dot) setMode(dot, hit ? 'resonance' : 'solid', hit ? '共鳴未讀訊息' : '有未讀訊息');
    return hit;
  }
  function update() {
    if (!document.body) return;
    pruneRecent();

    /* 標記目前新配對，建立「新配對 → 首則訊息」的短暂共鳴窗口。 */
    var newIds = Object.create(null);
    qa('#newMatchesRow .new-card[data-partner-id]').forEach(function (card) {
      var pid = card.getAttribute('data-partner-id');
      if (!pid) return;
      newIds[pid] = 1;
      recent[pid] = Date.now();
    });
    Object.keys(prevNewIds).forEach(function (pid) {
      if (!newIds[pid] && rowFor(pid)) recent[pid] = Date.now();
    });
    prevNewIds = newIds;

    var anyRes = false;
    var anyRowUnread = false;
    qa('#messagesList .msg-row').forEach(function (row) {
      var hit = computeRow(row);
      if (row.querySelector('.msg-dot')) anyRowUnread = true;
      if (hit) anyRes = true;
    });
    qa('#newMatchesRow .new-card[data-partner-id]').forEach(function (card) {
      var pid = card.getAttribute('data-partner-id');
      if (!pid) return;
      var hit = isResonant(pid);
      card.setAttribute('data-cm-halo', hit ? 'resonance' : 'solid');
      if (hit) anyRes = true;
    });

    var cq = q('#chatUnreadBadge');
    var lq = q('#likesBadge');
    var cn = cq ? count(cq) : 0;
    var ln = lq ? count(lq) : 0;
    if (cq) {
      var cmode = cn > 0 ? (anyRes ? 'resonance' : 'solid') : 'idle';
      setMode(cq, cmode, cn > 0
        ? (anyRes ? '共鳴未讀訊息 ' + cn + ' 則' : '有未讀訊息 ' + cn + ' 則')
        : '無未讀訊息');
    }
    if (lq) {
      setMode(lq, ln > 0 ? 'solid' : 'idle',
        ln > 0 ? ln + ' 位喜歡你' : '無人喜歡你');
    }

    var chat = q('#screenChats');
    if (chat) {
      chat.setAttribute('data-cm-halo-state',
        (cn > 0 || anyRowUnread || anyRes) ? 'active' : 'quiet');
    }
  }
  function schedule() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      update();
    }, 120);
  }
  function startObserver() {
    if (observer) return;
    if (typeof MutationObserver !== 'function') return;
    observer = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (!t) continue;
        if (t.id === 'messagesList' || t.id === 'newMatchesRow' || t.id === 'screenChats' ||
            t.id === 'tabbar' || t.id === 'chatUnreadBadge' || t.id === 'likesBadge') {
          schedule();
          return;
        }
        if (t.classList && (t.classList.contains('msg-row') || t.classList.contains('new-card') ||
            t.classList.contains('msg-dot') || t.classList.contains('tab-dot'))) {
          schedule();
          return;
        }
      }
    });
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }
  function injectCSS() {
    if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = CSS;
    (document.head || document.documentElement).appendChild(styleEl);
  }
  function boot() {
    if (booted) return;
    booted = true;
    injectCSS();
    ensureHaloEl();
    startObserver();
    update();
    window.__cmCalmHalo = {
      version: VERSION,
      update: update,
      refresh: update,
      boot: boot
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* ---- 峰終：capture click，不攔截預設行為；row 280ms 淡出 ---- */
  function onRowClick(ev) {
    var row = ev.target && ev.target.closest ? ev.target.closest('.msg-row') : null;
    if (!row) return;
    row.classList.add('cm-halo-dissipate');
    if (row.__cmHaloTimer) clearTimeout(row.__cmHaloTimer);
    row.__cmHaloTimer = setTimeout(function () {
      row.classList.remove('cm-halo-dissipate');
      row.__cmHaloTimer = null;
    }, 320);
  }
  function bindClick() {
    var box = q('#messagesList');
    if (box && !box.__cmCalmClickBound) {
      box.__cmCalmClickBound = true;
      box.addEventListener('click', onRowClick, true);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindClick);
  } else {
    bindClick();
  }
})();
