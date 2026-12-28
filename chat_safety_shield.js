/* ============================================================================
   chat_safety_shield.js — 圈圈 CircleMatch 聊天室安全護盾
   v20261228_2
   ----------------------------------------------------------------------------
   純前端、無 Supabase、無 Auth/OAuth 修改、零資料庫寫入。
   ① LINE 詐騙微光提醒（非 modal、保留輸入焦點/游標）
   ② 頁面失焦/分頁隱藏起霧；#chatMessages 低透明度背景浮水印；未來圖片預留
      防右鍵/拖曳與 data-cb-watermark（頭像 .bubble-row > img 嚴格排除）
   ③ 打字節奏軟提示（paste/drop/composition/vnext 自動開場豁免；不阻擋）

   載入順序：index.html 於 cold_start_icebreaker.js 之後，讓外掛包裝最終
   window.sendMessage；cold_start 再包一層時，外掛仍可在最終入口決策。
   ========================================================================== */
(function () {
  'use strict';

  /* 2026-12-28：預設關閉失焦/分頁隱藏的自動起霧；保留水印、安全提示與節奏提示。 */
  var CHAT_FOG_ENABLED = false;

  if (window.__cmChatShieldInstalled) return;
  window.__cmChatShieldInstalled = true;

  var TIP_ID = 'cmChatShieldTip';
  var STYLE_ID = 'cmChatShieldStyle';
  var ALLOW_KEY = '__cmChatShieldAllow';
  var TIP_TEXT = '🛡️ 安全小叮嚀：交友初期建議留在平台內互動，若對方引導加 LINE 或涉及投資代操請提高警覺';
  var RHYTHM_TEXT = '⏱️ 打字節奏提示：檢測到超高速連續輸入，請確認是否為人工輸入；本提示不會阻擋你。';

  var BASE_WORDS = (typeof DANGER_WORDS !== 'undefined' && Array.isArray(DANGER_WORDS))
    ? DANGER_WORDS.slice()
    : ['假賣貨便', '先匯款', '投資穩賺', '穩賺不賠', '高報酬', '保證獲利', '轉帳到',
      'bit.ly', 'tinyurl', 'goo.gl', 'reurl.cc', '短網址'];
  var EXTRA_WORDS = ['加LINE', '加賴', 'LINE ID', '投資保證獲利', '代操', '點數卡'];
  var PATTERNS = BASE_WORDS.concat(EXTRA_WORDS).map(normalizePattern).filter(Boolean);

  var tipEl = null;
  var tipTimer = null;
  var lastTipAt = 0;
  var lastKeyAt = 0;
  var fastRuns = 0;
  var rhythmTipShown = false;
  var composing = false;
  var watermarkKey = '';
  var observer = null;
  var raf = 0;

  function normalizePattern(s) {
    return normalize(s);
  }

  function normalize(s) {
    var t = String(s || '');
    try { t = t.normalize('NFKC'); } catch (e) {}
    return t.toLowerCase().replace(/\s+/g, '');
  }

  function matches(text) {
    var n = normalize(text);
    if (!n) return [];
    return PATTERNS.filter(function (p) { return p && n.indexOf(p) >= 0; });
  }

  function hash8(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function chatOpen() {
    var room = document.getElementById('screenChatRoom');
    return !!(room && !room.classList.contains('hidden') &&
      typeof activeMatchId !== 'undefined' && activeMatchId);
  }

  function ensureCss() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '#screenChatRoom .cm-chat-shield-tip{',
      'position:relative;z-index:3;margin:0 12px 8px;padding:8px 12px;',
      'border-radius:12px;background:rgba(56,189,248,.10);',
      'border:1px solid rgba(56,189,248,.30);color:#bae6fd;',
      'font-size:.78rem;line-height:1.5;pointer-events:none;',
      'box-shadow:0 8px 22px rgba(2,6,23,.35);}',
      '#screenChatRoom .cm-chat-shield-tip.hidden{display:none!important;}',
      '#screenChatRoom.cb-chat-fog #chatMessages,',
      '#chatMessages.cb-chat-fog{',
      'filter:blur(7px) saturate(.92);opacity:.82;',
      'transition:filter .25s ease,opacity .25s ease;}',
      '#chatMessages{position:relative;isolation:isolate;}',
      '#chatMessages.cb-chat-watermarked::before{',
      'content:attr(data-cb-watermark);position:absolute;inset:0;z-index:0;',
      'display:flex;align-items:center;justify-content:center;',
      'transform:rotate(-24deg) scale(1.15);',
      'font:700 18px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;',
      'color:#fff;opacity:.045;pointer-events:none;white-space:nowrap;',
      'background:repeating-linear-gradient(45deg,rgba(255,255,255,.04) 0 10px,transparent 10px 20px);',
      'animation:cbChatDrift 80s linear infinite;}',
      '#chatMessages.cb-chat-watermarked > *{position:relative;z-index:1;}',
      '#chatMessages .cb-chat-image{position:relative;display:inline-block;max-width:100%;}',
      '#chatMessages .cb-chat-image::after{',
      'content:attr(data-cb-watermark);position:absolute;inset:0;',
      'display:flex;align-items:center;justify-content:center;',
      'transform:rotate(-18deg);',
      'font:700 10px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;',
      'color:#fff;background:rgba(0,0,0,.18);opacity:.55;',
      'pointer-events:none;white-space:nowrap;}',
      '@keyframes cbChatDrift{',
      '0%{transform:rotate(-24deg) translate3d(-2%,0,0);}',
      '50%{transform:rotate(-24deg) translate3d(2%,0,0);}',
      '100%{transform:rotate(-24deg) translate3d(-2%,0,0);}}',
      '@media (max-width:480px){',
      '#screenChatRoom .cm-chat-shield-tip{margin:0 10px 6px;font-size:.74rem;}',
      '#chatMessages.cb-chat-watermarked::before{font-size:14px;}}',
      '@media (prefers-reduced-motion:reduce){',
      '#chatMessages.cb-chat-watermarked::before{animation:none;}}'
    ].join('');
    (document.head || document.documentElement).appendChild(st);
  }

  function ensureTip() {
    if (tipEl && tipEl.isConnected) return tipEl;
    var box = document.getElementById('chatMessages');
    if (!box) return null;
    tipEl = document.getElementById(TIP_ID);
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = TIP_ID;
      tipEl.className = 'cm-chat-shield-tip hidden';
      tipEl.setAttribute('role', 'status');
      tipEl.setAttribute('aria-live', 'polite');
      tipEl.setAttribute('aria-atomic', 'true');
      box.parentNode.insertBefore(tipEl, box);
    }
    return tipEl;
  }

  function showTip(text, cooldown) {
    var el = ensureTip();
    if (!el) return;
    var now = Date.now();
    if (cooldown && now - lastTipAt < cooldown) return;
    lastTipAt = now;
    el.textContent = text || TIP_TEXT;
    el.classList.remove('hidden');
    if (tipTimer) clearTimeout(tipTimer);
    tipTimer = setTimeout(function () {
      if (el) el.classList.add('hidden');
    }, 6000);
  }

  function hideTip() {
    if (!tipEl) return;
    tipEl.classList.add('hidden');
    if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
  }

  function currentWatermark() {
    var mid = '';
    if (typeof activeMatchId !== 'undefined' && activeMatchId) mid = String(activeMatchId);
    else if (typeof roomPartnerId !== 'undefined' && roomPartnerId) mid = String(roomPartnerId);
    if (!mid) mid = 'guest';
    var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    return 'CM-' + hash8(mid) + '-' + stamp;
  }

  function decorateWatermark() {
    var box = document.getElementById('chatMessages');
    if (!box) return;
    var key = chatOpen() ? (typeof activeMatchId !== 'undefined' ? String(activeMatchId) : '') + '|' + new Date().toISOString() : '';
    if (key === watermarkKey) return;
    watermarkKey = key;
    box.setAttribute('data-cb-watermark', currentWatermark());
    box.classList.add('cb-chat-watermarked');
  }

  function decorateImages() {
    var box = document.getElementById('chatMessages');
    if (!box) return;
    var imgs = box.querySelectorAll('.bubble img');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (!img || img.dataset.cbShieldImage === '1') continue;
      /* 嚴格排除 .bubble-row > img 對方頭像；.bubble 內的圖片才是內容圖。 */
      if (img.closest && img.closest('.bubble-row > img')) continue;
      img.classList.add('cb-chat-image');
      img.draggable = false;
      img.setAttribute('draggable', 'false');
      img.setAttribute('data-cb-watermark', currentWatermark() + '-img');
      img.dataset.cbShieldImage = '1';
      img.addEventListener('contextmenu', function (e) { e.preventDefault(); }, false);
      img.addEventListener('dragstart', function (e) { e.preventDefault(); }, false);
    }
  }

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      decorateWatermark();
      decorateImages();
    });
  }

  function setFog(on) {
    var room = document.getElementById('screenChatRoom');
    var box = document.getElementById('chatMessages');
    if (room) room.classList.toggle('cb-chat-fog', !!on);
    if (box) box.classList.toggle('cb-chat-fog', !!on);
  }

  function onVisibility() {
    if (!CHAT_FOG_ENABLED) return;
    if (document.hidden) setFog(true);
    else if (chatOpen()) setFog(false);
  }

  function onBlur() {
    if (!CHAT_FOG_ENABLED) return;
    if (chatOpen()) setFog(true);
  }

  function onFocus() {
    if (chatOpen()) setFog(false);
  }

  function bindEvents() {
    if (document.room) return;
    document.room = true;
    document.addEventListener('visibilitychange', onVisibility, true);
    window.addEventListener('blur', onBlur, true);
    window.addEventListener('focus', onFocus, true);
    window.addEventListener('pageshow', function () { if (!document.hidden && chatOpen()) setFog(false); }, true);
  }

  function isAutoMark(input) {
    return !!(input && input.dataset && input.dataset.cmAuto === '1');
  }

  function onInput(e) {
    if (!chatOpen()) return;
    var input = e.target;
    if (!input || input.id !== 'chatInput') return;
    if (isAutoMark(input)) return;
    if (composing || e.isComposing) return;
    var type = e.inputType || '';
    if (/^(insertFromPaste|insertFromDrop|insertCompositionText|insertFromYank)/.test(type)) return;
    if (type && type !== 'insertText' && type !== 'insertReplacementText' && type !== 'insertLineBreak') return;
    var now = performance.now();
    if (!lastKeyAt || now - lastKeyAt > 1200) fastRuns = 0;
    if (lastKeyAt && now - lastKeyAt < 70) fastRuns++;
    else fastRuns = 0;
    lastKeyAt = now;
    if (fastRuns >= 8 && !rhythmTipShown) {
      rhythmTipShown = true;
      showTip(RHYTHM_TEXT, 0);
    }
  }

  function onCompositionStart() { composing = true; }
  function onCompositionEnd() { composing = false; }

  function wrapSend() {
    if (typeof window.sendMessage !== 'function' || window.__cmShieldWrapped) return;
    var original = window.sendMessage;
    window.__cmShieldWrapped = true;
    window.sendMessage = function () {
      var input = document.getElementById('chatInput');
      var text = input ? input.value.trim() : '';
      var bad = matches(text);
      if (!bad.length) return original.apply(this, arguments);

      /* 單一提示槽；不 modal、不阻斷游標。 */
      showTip(TIP_TEXT + '（檢測：' + bad.join('、') + '）', 0);
      window[ALLOW_KEY] = true;
      var result;
      try {
        result = original.apply(this, arguments);
      } catch (err) {
        window[ALLOW_KEY] = false;
        throw err;
      }
      var clear = function () { window[ALLOW_KEY] = false; };
      if (result && typeof result.then === 'function') {
        result.then(clear, clear);
      } else {
        clear();
      }
      return result;
    };
  }

  function boot() {
    ensureCss();
    ensureTip();
    bindEvents();
    wrapSend();
    var room = document.getElementById('screenChatRoom');
    if (room && window.MutationObserver) {
      observer = new MutationObserver(schedule);
      observer.observe(room, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['class']
      });
    }
    var input = document.getElementById('chatInput');
    if (input && window.addEventListener) {
      input.addEventListener('input', onInput, true);
      input.addEventListener('compositionstart', onCompositionStart, true);
      input.addEventListener('compositionend', onCompositionEnd, true);
    }
    decorateWatermark();
    decorateImages();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  /* 供本地 verifier /未來自動化觀察；不改生產行為。 */
  window.__cmChatShieldTest = {
    version: '20261228_2',
    matches: matches,
    tip: function () { return tipEl ? tipEl.textContent : ''; },
    tipVisible: function () { return !!(tipEl && !tipEl.classList.contains('hidden')); },
    fog: function (on) { setFog(!!on); },
    fogEnabled: function () { return CHAT_FOG_ENABLED; },
    decorate: function () { decorateWatermark(); decorateImages(); }
  };
  window.__cmForceSyncNow = async function () {
    try { if (typeof loadMessages === 'function') await loadMessages(); } catch (e) {}
    try { if (typeof syncReadReceipts === 'function') await syncReadReceipts(); } catch (e) {}
  };
})();