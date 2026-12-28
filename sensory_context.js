/* sensory_context.js — v20261227_1
 * 12ms machine-haptic feedback + circadian/weekend context engine.
 * Independent IIFE, fail-soft, no Auth/OAuth changes, zero paid compute.
 * v20261227_1: capsule centered via auto margins; hidden outside swipe via switchSection.
 */
(function () {
  'use strict';
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.__cbSensoryLoaded) return;
    window.__cbSensoryLoaded = true;

    /* ------------------------------------------------------------------
       1. Haptic API — safe compatibility wrapper.
       - 'vibrate' in navigator + function check
       - all calls in try/catch; unsupported/desktop/blocked = silent false
       ------------------------------------------------------------------ */
    function cbHaptic(pattern) {
      try {
        if (typeof navigator === 'undefined') return false;
        if (!('vibrate' in navigator) || typeof navigator.vibrate !== 'function') return false;

        if (typeof pattern === 'number') {
          if (!(pattern > 0)) return false;
        } else if (Array.isArray(pattern)) {
          if (!pattern.length) return false;
          for (var i = 0; i < pattern.length; i++) {
            if (typeof pattern[i] !== 'number' || pattern[i] < 0) return false;
          }
        } else {
          return false;
        }

        return navigator.vibrate(pattern) !== false;
      } catch (e) {
        return false;
      }
    }
    window.cbHaptic = cbHaptic;

    /* ------------------------------------------------------------------
       2. Deterministic daily spotlight + circadian/weekend context.
       ------------------------------------------------------------------ */
    var SPOTLIGHT = [
      { emoji: '🌙', name: '夜貓生活', hint: '深夜聊天／夜景／睡前自律' },
      { emoji: '☕', name: '咖啡漫遊', hint: '一杯下午／市集探新' },
      { emoji: '🎨', name: '創作打造', hint: '作品／限動／設計' },
      { emoji: '🏃', name: '步行練習', hint: '步行／健身／環島' },
      { emoji: '🧑‍🤝‍🧑', name: '同頻聚會', hint: '同圈層聚會／破冰' },
      { emoji: '🍜', name: '美食夜談', hint: '美食／夜市／宵夜' },
      { emoji: '📷', name: '光影紀錄', hint: '拍照／紀錄／分享' },
      { emoji: '🧠', name: '自我成長', hint: '閱讀／學習／計畫' }
    ];

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function dateKey(d) {
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    /* FNV-1a 32-bit; deterministic for the same local YYYY-MM-DD. */
    function hash32(str) {
      var h = 2166136261;
      for (var i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
      }
      return h >>> 0;
    }

    function contextOf(d) {
      var h = d.getHours();
      if (h >= 6 && h < 12) return 'morning';
      if (h >= 12 && h < 18) return 'afternoon';
      if (h >= 18 && h < 22) return 'evening';
      return 'night';
    }

    /* Fri evening through Sun = weekend mode; Sat/Sun all day. */
    function weekendOf(d) {
      var day = d.getDay();
      if (day === 0 || day === 6) return true;
      return day === 5 && d.getHours() >= 18;
    }

    function spotFor(d) {
      var i = hash32(dateKey(d)) % SPOTLIGHT.length;
      return SPOTLIGHT[i];
    }

    function mainText(d, ctx, isWeekend) {
      var h = d.getHours();
      var day = d.getDay();

      if (ctx === 'night' && h >= 22) {
        return '🌙 深夜星夜 · 給還沒睡的同頻靈魂';
      }
      if (ctx === 'evening' && isWeekend) {
        var wn = day === 5 ? '週五' : (day === 6 ? '週六' : '週日');
        return '✨ ' + wn + '微醺夜色 · 適合週末夜貓';
      }
      if (ctx === 'evening') return '🌃 微醺夜色 · 適合低調夜間話題';
      if (ctx === 'afternoon') return '🌤️ 午後漫遊 · 適合換話題與實地探新';
      if (ctx === 'morning') return '☀️ 晨光活力 · 適合一日之初探索';
      return '🌙 深夜星夜 · 給還沒睡的同頻靈魂';
    }

    function ensureCapsule() {
      var old = document.getElementById('cbSensoryCapsule');
      if (old) return old;

      var el = document.createElement('div');
      el.id = 'cbSensoryCapsule';
      el.className = 'cb-sensory-capsule';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<span class="cb-sensory-text"></span>';

      var anchors = [
        '#topbar', '.topbar', 'header', 'nav', '#cbCircleCapsule',
        '#screenSwipe', 'main'
      ];
      for (var i = 0; i < anchors.length; i++) {
        var a = document.querySelector(anchors[i]);
        if (a && a.parentNode) {
          a.parentNode.insertBefore(el, a.nextSibling);
          return el;
        }
      }
      document.body.appendChild(el);
      return el;
    }

    function injectStyle() {
      if (document.getElementById('cbSensoryStyle')) return;
      var style = document.createElement('style');
      style.id = 'cbSensoryStyle';
      style.textContent = [
        'html{--cb-ambient:rgba(56,189,248,.16);--cb-weekend:rgba(251,191,36,.12);}',
        'html[data-circadian="morning"]{--cb-ambient:rgba(125,211,252,.24);}',
        'html[data-circadian="afternoon"]{--cb-ambient:rgba(52,211,153,.18);}',
        'html[data-circadian="evening"]{--cb-ambient:rgba(167,139,250,.22);}',
        'html[data-circadian="night"]{--cb-ambient:rgba(16,185,129,.20);}',
        'html[data-weekend="1"]{--cb-weekend:rgba(251,191,36,.20);}',
        'body::before{content:"";position:fixed;left:0;right:0;top:0;height:45vh;pointer-events:none;z-index:0;background:radial-gradient(120% 80% at 50% -10%,var(--cb-ambient),transparent 70%),radial-gradient(100% 60% at 85% 0%,var(--cb-weekend),transparent 70%);opacity:.5;transition:background 1.2s ease;}',
        '.cb-sensory-capsule{position:sticky; top:8px; z-index:35; display:flex; align-items:center; width:max-content; max-width:calc(100vw - 16px); margin:7px auto 0; box-sizing:border-box; padding:0 8px;height:28px;min-height:28px;border-radius:999px;background:rgba(15,23,42,.86);color:#e2e8f0;border:1px solid rgba(148,163,184,.28);box-shadow:0 8px 22px rgba(0,0,0,.28);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font:600 10px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;white-space:nowrap;overflow:hidden;}',
        'html[data-circadian="morning"] .cb-sensory-capsule{border-color:rgba(125,211,252,.45);}',
        'html[data-circadian="afternoon"] .cb-sensory-capsule{border-color:rgba(52,211,153,.40);}',
        'html[data-circadian="evening"] .cb-sensory-capsule{border-color:rgba(167,139,250,.45);}',
        'html[data-circadian="night"] .cb-sensory-capsule{border-color:rgba(16,185,129,.42);}',
        'html[data-weekend="1"] .cb-sensory-capsule{box-shadow:0 8px 22px rgba(0,0,0,.28),0 0 20px rgba(251,191,36,.18);}',
        '.cb-sensory-text{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1;}',
        '@media (max-width:640px){.cb-sensory-capsule{max-width:calc(100vw - 16px);font-size:9.5px;padding:0 7px;}}'
      ].join('\n');
      document.head.appendChild(style);
    }

    function update() {
      try {
        var d = (window.cmNow ? window.cmNow() : new Date());
        var ctx = contextOf(d);
        var wk = weekendOf(d);
        var root = document.documentElement;
        root.setAttribute('data-circadian', ctx);
        root.setAttribute('data-weekend', wk ? '1' : '0');

        injectStyle();
        var el = ensureCapsule();
        var textEl = el.querySelector('.cb-sensory-text');
        if (textEl) {
          var s = spotFor(d);
          textEl.textContent = mainText(d, ctx, wk) + ' · 今日靈感：' + s.emoji + ' ' + s.name;
        } else {
          el.textContent = mainText(d, ctx, wk);
        }
      } catch (e) {
        /* fail-soft: context UI must never break the page */
      }
    }

    /* ------------------------------------------------------------------
       3. Event delegation — 12ms taps, [14,30,18] confirmations.
       ------------------------------------------------------------------ */
    function isHapticTarget(t) {
      if (!t || !t.closest) return null;
      return t.closest(
        '.tapzone, .gal-slide, .cb-vote-btn, .vote-btn[data-vote], .cm-mw-like, ' +
        '.cm-ice-pill, [data-ice], .circle-chip, .chip-circle, [data-filter], ' +
        '.icebreaker-task, .task-capsule, [data-haptic="12"]'
      );
    }

    function isConfirmTarget(t) {
      if (!t || !t.closest) return null;
      return t.closest(
        '#cbPosterDownload, [data-action="send"], [data-action="accept"], ' +
        '[data-action="accept-reply"], [data-haptic="confirm"], .poster-download, ' +
        '.btn-nod, .chat-nod, #screenSwipe .vn-btn.like, .circbtn.like'
      );
    }

    document.addEventListener('click', function (ev) {
      try {
        if (ev.defaultPrevented) return;
        var t = ev.target;
        if (isHapticTarget(t)) { cbHaptic(12); return; }
        if (isConfirmTarget(t)) { cbHaptic([14, 30, 18]); }
      } catch (e) { /* silent */ }
    }, true);

    document.addEventListener('change', function (ev) {
      try {
        var t = ev.target;
        if (t && (t.id === 'circleSelect' || t.id === 'guideCircleSelect')) cbHaptic(12);
      } catch (e) { /* silent */ }
    }, true);

    /* ------------------------------------------------------------------
       4. Boot + light time refresh (30s; visibility/focus catch long sleeps).
       ------------------------------------------------------------------ */
    update();
    window.cbSensoryRefresh = update;
    window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', function () {
      try { if (!document.hidden) update(); } catch (e) {}
    });
    window.addEventListener('focus', update, true);
  } catch (e) {
    /* The entire add-on is isolated: no core UI or auth flow may throw. */
  }
})();