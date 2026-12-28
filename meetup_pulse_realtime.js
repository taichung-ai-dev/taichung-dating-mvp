/* meetup_pulse_realtime.js v20261228_2 — CircleMatch 第 5B 步（53/54/55 講）
 * 1) Realtime broadcast 打字呼吸點（1.5s 節流／收到後 3s 淡出）
 * 2) 已解锁聊天室的出发前安全确认卡（broadcast + localStorage；不新表、不 Google Maps、不家属通知）
 * 3) window.CM_FEATURE_FLAGS 统一开关（familyGuardianShare 默认 false）
 * 独立 IIFE + 每段 try/catch；不改 Auth/主结构；$0.00。
 */
(function () {
  'use strict';
  if (window.__cmMeetupPulseLoaded) return;
  window.__cmMeetupPulseLoaded = true;
  var VERSION = '20261228_2';

  window.CM_FEATURE_FLAGS = Object.assign({
    preMeetupPulse: false,
    realtimeTyping: true,
    familyGuardianShare: false
  }, window.CM_FEATURE_FLAGS || {});
  var FLAGS = window.CM_FEATURE_FLAGS;

  var STYLE_ID = 'cmMeetupPulseStyles';
  var TYPING_ID = 'cmTypingIndicator';
  var CAPSULE_ID = 'cmPulseCapsule';
  var CARD_ID = 'cmPulseCard';
  var STORE_PREFIX = 'cm_pulse_';
  var TYPING_HIDE_MS = 3000;
  var TYPING_THROTTLE_MS = 1500;

  var state = {
    room: null,
    myId: null,
    partnerId: null,
    channel: null,
    channelName: null,
    lastTypingSent: 0,
    typingHideTimer: null,
    pulse: null,
    inputBound: false
  };

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function storeGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function storeSet(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }

  function getCtx() {
    var room = (typeof activeMatchId !== 'undefined' && activeMatchId)
      || (window.activeMatchId)
      || (window.sup && window.sup.room && window.sup.room.id)
      || '';
    var my = (typeof currentUser !== 'undefined' && currentUser && currentUser.id)
      || (window.currentUser && window.currentUser.id)
      || '';
    var partner = (typeof roomPartnerId !== 'undefined' && roomPartnerId)
      || (window.roomPartnerId)
      || '';
    var set = (typeof matchedIds !== 'undefined' && matchedIds)
      || (window.matchedIds)
      || null;
    var matched = !!(partner && set && typeof set.has === 'function' && set.has(partner));
    var roomEl = qs('#screenChatRoom');
    var chatOpen = !!(roomEl && !roomEl.classList.contains('hidden'));
    var swipeEl = qs('#screenSwipe');
    var swipeOpen = !!(swipeEl && !swipeEl.classList.contains('hidden'));
    return { room: room, my: my, partner: partner, matched: matched, chatOpen: chatOpen, swipeOpen: swipeOpen };
  }

  function getSupabase() {
    try { if (typeof sbClient !== 'undefined' && sbClient) return sbClient; } catch (e) {}
    return window.sbClient || window.supabaseClient || window.supabase || null;
  }

  function ensureStyles() {
    if (qs('#' + STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = ''
      + '#' + TYPING_ID + '{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(82px + env(safe-area-inset-bottom));'
      + 'z-index:2147483000;display:none;align-items:center;gap:8px;padding:9px 14px;border-radius:999px;'
      + 'background:rgba(11,12,16,.94);border:1px solid rgba(255,255,255,.16);box-shadow:0 18px 50px rgba(0,0,0,.55);'
      + 'color:#e5e7eb;font-size:.82rem;font-weight:700;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;'
      + 'backdrop-filter:blur(18px);white-space:nowrap}'
      + '#' + TYPING_ID + '.is-open{display:flex}'
      + '#' + TYPING_ID + ' .cm-typing-dots{display:inline-flex;gap:3px;align-items:flex-end}'
      + '#' + TYPING_ID + ' .cm-typing-dots span{width:4px;height:4px;border-radius:50%;background:#38bdf8;display:inline-block;animation:cmTypingBreathe 1.15s ease-in-out infinite}'
      + '#' + TYPING_ID + ' .cm-typing-dots span:nth-child(2){animation-delay:.12s}'
      + '#' + TYPING_ID + ' .cm-typing-dots span:nth-child(3){animation-delay:.24s}'
      + '@keyframes cmTypingBreathe{0%,100%{opacity:.25;transform:translateY(0)}50%{opacity:1;transform:translateY(-2px)}}'
      + '#' + CAPSULE_ID + '{position:relative;left:auto;right:auto;top:auto;bottom:auto;transform:none;display:flex;align-items:center;gap:8px;width:calc(100% - 24px);margin:8px 12px 0;padding:11px 16px;border:0;border-radius:999px;'
      + 'background:linear-gradient(140deg,rgba(249,115,22,.96),rgba(236,72,153,.96));color:#fff;'
      + 'font-size:.82rem;font-weight:900;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;'
      + 'box-shadow:0 18px 50px rgba(0,0,0,.55);cursor:pointer;white-space:nowrap;box-sizing:border-box}'
      + '#' + CAPSULE_ID + '[hidden]{display:none !important}'
      + '#' + CAPSULE_ID + ':active{transform:scale(.97)}'
      + '#' + CARD_ID + '{position:fixed;inset:0;z-index:2147483002;display:grid;place-items:center;padding:20px;'
      + 'background:rgba(0,0,0,.62);backdrop-filter:blur(6px);font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}'
      + '#' + CARD_ID + '[hidden]{display:none}'
      + '#' + CARD_ID + ' .cm-pulse-sheet{width:min(420px,100%);max-height:calc(100vh - 40px);overflow:auto;position:relative;'
      + 'border-radius:22px;padding:20px;background:rgba(13,15,22,.98);border:1px solid rgba(255,255,255,.16);'
      + 'box-shadow:0 30px 90px rgba(0,0,0,.65);color:#e5e7eb}'
      + '#' + CARD_ID + ' h3{margin:0 0 6px;font-size:1.1rem;color:#f8fafc}'
      + '#' + CARD_ID + ' .cm-pulse-sub{margin:0 0 14px;color:#94a3b8;font-size:.78rem;line-height:1.5}'
      + '#' + CARD_ID + ' label{display:flex;flex-direction:column;gap:6px;margin:0 0 12px;color:#cbd5e1;font-size:.78rem;font-weight:800}'
      + '#' + CARD_ID + ' input{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.16);'
      + 'background:rgba(255,255,255,.06);color:#f8fafc;font:inherit;font-size:.9rem;outline:none}'
      + '#' + CARD_ID + ' input:focus{border-color:rgba(249,115,22,.7);box-shadow:0 0 0 3px rgba(249,115,22,.14)}'
      + '#' + CARD_ID + ' .cm-pulse-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}'
      + '#' + CARD_ID + ' .cm-pulse-actions button{flex:1 1 auto;border:0;border-radius:999px;padding:11px 14px;'
      + 'font:inherit;font-size:.82rem;font-weight:900;cursor:pointer;color:#0b0e14;background:linear-gradient(140deg,#fbbf24,#22d3ee)}'
      + '#' + CARD_ID + ' .cm-pulse-actions button.ghost{background:rgba(255,255,255,.08);color:#cbd5e1}'
      + '#' + CARD_ID + ' .cm-pulse-status{display:flex;flex-direction:column;gap:8px;margin:12px 0}'
      + '#' + CARD_ID + ' .cm-pulse-row{display:flex;align-items:center;justify-content:space-between;gap:10px;'
      + 'padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);font-size:.84rem}'
      + '#' + CARD_ID + ' .cm-pulse-row b{color:#f8fafc}'
      + '#' + CARD_ID + ' .cm-pulse-done{margin-top:4px;padding:12px;border-radius:12px;text-align:center;'
      + 'background:rgba(34,197,94,.16);border:1px solid rgba(34,197,94,.4);color:#86efac;font-weight:900;font-size:.88rem}'
      + '#' + CARD_ID + ' .cm-pulse-detail{color:#94a3b8;font-size:.76rem;line-height:1.6;word-break:break-word}'
      + '#' + CARD_ID + ' .cm-pulse-msg{min-height:1.2em;margin:8px 0 0;color:#fca5a5;font-size:.78rem}'
      + '#' + CARD_ID + ' .cm-pulse-close{position:absolute;top:12px;right:12px;width:32px;height:32px;border-radius:50%;'
      + 'border:0;background:rgba(255,255,255,.08);color:#cbd5e1;cursor:pointer}';
    (document.head || document.documentElement).appendChild(st);
  }

  function ensureTyping() {
    var p = qs('#' + TYPING_ID);
    if (p) return p;
    p = document.createElement('div');
    p.id = TYPING_ID;
    p.hidden = true;
    p.setAttribute('role', 'status');
    p.setAttribute('aria-live', 'polite');
    p.innerHTML = '<span class="cm-typing-dots"><span></span><span></span><span></span></span><span>對方正在輸入⋯</span>';
    document.body.appendChild(p);
    return p;
  }

  function showTyping() {
    if (!FLAGS.realtimeTyping) return;
    var ctx = getCtx();
    if (!ctx.room) return;
    var p = ensureTyping();
    p.hidden = false;
    p.classList.add('is-open');
    if (state.typingHideTimer) clearTimeout(state.typingHideTimer);
    state.typingHideTimer = setTimeout(function () {
      if (!p.isConnected) return;
      p.hidden = true;
      p.classList.remove('is-open');
      state.typingHideTimer = null;
    }, TYPING_HIDE_MS);
  }

  function ensureCapsule() {
    var host = qs('#screenChatRoom .chat-input-row');
    var b = qs('#' + CAPSULE_ID);
    if (!host) {
      if (b && b.parentElement === document.body) b.remove();
      return null;
    }
    if (!b) {
      b = document.createElement('button');
      b.id = CAPSULE_ID;
      b.type = 'button';
      b.textContent = '🤝 發起出發前安全確認';
      b.addEventListener('click', function () { openPulseCard(); });
    }
    if (b.parentElement !== host) host.parentNode.insertBefore(b, host);
    return b;
  }

  function updateCapsule() {
    var ctx = getCtx();
    var b = ensureCapsule();
    if (!b) {
      if (state.typingHideTimer) { clearTimeout(state.typingHideTimer); state.typingHideTimer = null; }
      var p = qs('#' + TYPING_ID);
      if (p) { p.hidden = true; p.classList.remove('is-open'); }
      return;
    }
    var show = !!(ctx.chatOpen && ctx.matched && !ctx.swipeOpen && FLAGS.preMeetupPulse);
    b.hidden = !show;
    if (!show) {
      if (state.typingHideTimer) { clearTimeout(state.typingHideTimer); state.typingHideTimer = null; }
      var p = qs('#' + TYPING_ID);
      if (p) { p.hidden = true; p.classList.remove('is-open'); }
    }
  }

  function ensureCard() {
    var d = qs('#' + CARD_ID);
    if (d) return d;
    d = document.createElement('div');
    d.id = CARD_ID;
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', '出發前安全確認');
    d.hidden = true;
    d.innerHTML = ''
      + '<div class="cm-pulse-sheet">'
      + '<button type="button" class="cm-pulse-close" aria-label="關閉">✕</button>'
      + '<h3>🤝 出發前安全確認</h3>'
      + '<p class="cm-pulse-sub">純面交、零金流。填寫約定時間與公開場所備註；雙方準備後即可出發。</p>'
      + '<div id="cmPulseForm">'
      + '<label>見面時間<input id="cmPulseTime" type="datetime-local" required></label>'
      + '<label>公開場所備註<input id="cmPulsePlace" type="text" maxlength="120" placeholder="例如：台中站前 3 號出口步行 5 分鐘" required></label>'
      + '<div class="cm-pulse-actions">'
      + '<button type="button" id="cmPulseSend">送出確認卡</button>'
      + '<button type="button" id="cmPulseCancel" class="ghost">取消</button>'
      + '</div>'
      + '</div>'
      + '<div id="cmPulseStatus" hidden></div>'
      + '<div id="cmPulseDetail" class="cm-pulse-detail"></div>'
      + '<div id="cmPulseMsg" class="cm-pulse-msg"></div>'
      + '<div class="cm-pulse-actions">'
      + '<button type="button" id="cmPulseReady" hidden>✅ 我已準備出發 / 準時抵達</button>'
      + '</div>'
      + '</div>';
    document.body.appendChild(d);
    d.querySelector('.cm-pulse-close').addEventListener('click', function () { d.hidden = true; });
    d.querySelector('#cmPulseCancel').addEventListener('click', function () { d.hidden = true; });
    d.querySelector('#cmPulseSend').addEventListener('click', submitPulse);
    d.querySelector('#cmPulseReady').addEventListener('click', toggleReady);
    return d;
  }

  function pulseKey(room) { return STORE_PREFIX + room; }
  function savePulse() {
    if (!state.pulse || !state.room) return;
    storeSet(pulseKey(state.room), JSON.stringify(state.pulse));
  }
  function loadPulse(room) {
    if (!room) { state.pulse = null; return; }
    try {
      var raw = storeGet(pulseKey(room));
      state.pulse = raw ? JSON.parse(raw) : null;
    } catch (e) { state.pulse = null; }
  }

  function renderPulse() {
    var d = qs('#' + CARD_ID);
    if (!d) return;
    var form = qs('#cmPulseForm');
    var status = qs('#cmPulseStatus');
    var ready = qs('#cmPulseReady');
    var detail = qs('#cmPulseDetail');
    var msg = qs('#cmPulseMsg');
    if (!state.pulse) {
      if (form) form.hidden = false;
      if (status) status.hidden = true;
      if (ready) ready.hidden = true;
      if (detail) detail.textContent = '';
      if (msg) msg.textContent = '';
      return;
    }
    if (form) form.hidden = true;
    if (status) status.hidden = false;
    if (ready) ready.hidden = false;
    ready.textContent = state.pulse.me === 'ready' ? '✅ 已準備出發' : '✅ 我已準備出發 / 準時抵達';
    if (detail) detail.textContent = '時間：' + state.pulse.time + '　場所：' + state.pulse.place;
    if (msg) msg.textContent = '';
    status.innerHTML = '';
    var me = state.pulse.me === 'ready' ? '✅ 已準備' : '⏳ 待確認';
    var partner = state.pulse.partner === 'ready' ? '✅ 已準備' : '⏳ 待確認';
    var row1 = document.createElement('div'); row1.className = 'cm-pulse-row';
    row1.innerHTML = '<span><b>我</b></span><span>' + me + '</span>'; status.appendChild(row1);
    var row2 = document.createElement('div'); row2.className = 'cm-pulse-row';
    row2.innerHTML = '<span><b>對方</b></span><span>' + partner + '</span>'; status.appendChild(row2);
    if (state.pulse.me === 'ready' && state.pulse.partner === 'ready') {
      var done = document.createElement('div'); done.className = 'cm-pulse-done';
      done.textContent = '✅ 雙向已準備，放心出發';
      status.appendChild(done);
    }
  }

  function openPulseCard() {
    if (!FLAGS.preMeetupPulse) return;
    var ctx = getCtx();
    if (!ctx.room) return;
    ensureCard();
    loadPulse(ctx.room);
    var d = qs('#' + CARD_ID);
    if (!d) return;
    d.hidden = false;
    renderPulse();
    if (state.pulse) {
      var t = qs('#cmPulseTime'); if (t) t.value = state.pulse.time;
      var p = qs('#cmPulsePlace'); if (p) p.value = state.pulse.place;
    }
  }

  function submitPulse() {
    var ctx = getCtx();
    if (!ctx.room) return;
    var time = qs('#cmPulseTime');
    var place = qs('#cmPulsePlace');
    var msg = qs('#cmPulseMsg');
    if (!time || !place) return;
    if (!time.value || !place.value.trim()) { if (msg) msg.textContent = '請填寫見面時間與公開場所備註'; return; }
    state.pulse = {
      room: ctx.room,
      me: 'idle',
      partner: 'idle',
      time: time.value,
      place: place.value.trim(),
      updatedAt: Date.now()
    };
    savePulse();
    renderPulse();
    send({ type: 'pulse:init', room: ctx.room, from: ctx.my, time: time.value, place: place.value.trim() });
  }

  function toggleReady() {
    if (!state.pulse || !state.room) return;
    state.pulse.me = state.pulse.me === 'ready' ? 'idle' : 'ready';
    savePulse();
    renderPulse();
    send({ type: 'pulse:ready', room: state.room, from: state.myId, ready: state.pulse.me === 'ready' });
  }

  function receivePulseInit(data) {
    if (!state.pulse) {
      state.pulse = {
        room: data.room,
        me: 'idle',
        partner: 'idle',
        time: data.time || '',
        place: data.place || '',
        updatedAt: Date.now()
      };
      savePulse();
    }
    renderPulse();
    var d = qs('#' + CARD_ID);
    if (d) d.hidden = false;
  }

  function receivePulseReady(data) {
    if (!state.pulse || data.from === state.myId) return;
    state.pulse.partner = data.ready ? 'ready' : 'idle';
    savePulse();
    renderPulse();
  }

  function send(payload) {
    if (state.channel && typeof state.channel.send === 'function') {
      try {
        state.channel.send({ type: 'broadcast', channel: state.channelName, data: payload });
        return true;
      } catch (e) {}
    }
    try { window.dispatchEvent(new CustomEvent('cm-pulse-message', { detail: payload })); } catch (e) {}
    return false;
  }

  function handleIncoming(data) {
    if (!data || !data.room || data.room !== state.room) return;
    if (data.from && data.from === state.myId) return;
    if (data.type === 'typing') showTyping();
    else if (data.type === 'pulse:init') receivePulseInit(data);
    else if (data.type === 'pulse:ready') receivePulseReady(data);
  }

  function ensureChannel(room) {
    if (!room) return null;
    if (state.channel && state.room === room) return state.channel;
    var sb = getSupabase();
    if (!sb || typeof sb.channel !== 'function') { state.channel = null; return null; }
    var name = 'cm-pulse-' + room;
    try {
      var ch = sb.channel(name);
      ch.on('broadcast', { event: 'typing' }, function (payload) { handleIncoming(payload && payload.data ? payload.data : payload); });
      ch.on('broadcast', { event: 'pulse' }, function (payload) { handleIncoming(payload && payload.data ? payload.data : payload); });
      if (ch.subscribe) ch.subscribe();
      state.channel = ch;
      state.room = room;
      state.channelName = name;
      return ch;
    } catch (e) {
      state.channel = null;
      return null;
    }
  }

  function sendTypingNow() {
    if (!FLAGS.realtimeTyping) return;
    var ctx = getCtx();
    if (!ctx.room || !ctx.my) return;
    var now = Date.now();
    if (now - state.lastTypingSent < TYPING_THROTTLE_MS) return;
    state.lastTypingSent = now;
    send({ type: 'typing', room: ctx.room, from: ctx.my, at: now });
  }

  function bindChatInput() {
    if (state.inputBound) return;
    var input = qs('#chatInput');
    if (!input) return;
    state.inputBound = true;
    input.addEventListener('input', function () { sendTypingNow(); });
  }

  function updateUI() {
    var ctx = getCtx();
    state.room = ctx.room;
    state.myId = ctx.my;
    state.partnerId = ctx.partner;
    updateCapsule();
    if (ctx.room && ctx.my && ctx.partner) {
      ensureChannel(ctx.room);
      loadPulse(ctx.room);
      if (state.pulse) renderPulse();
    } else {
      state.channel = null;
      state.room = null;
    }
  }

  function init() {
    try {
      ensureStyles();
      bindChatInput();
      ensureCapsule();
      updateUI();
      setInterval(updateUI, 500);
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') updateUI(); });
      window.__cmMeetupPulse = {
        version: VERSION,
        flags: FLAGS,
        _handleIncoming: handleIncoming,
        _getState: function () { return { room: state.room, myId: state.myId, partnerId: state.partnerId, pulse: state.pulse, flags: FLAGS, channelName: state.channelName, hasChannel: !!state.channel }; }
      };
    } catch (e) {
      if (window.console && console.debug) console.debug('meetup_pulse_realtime skipped', e);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
