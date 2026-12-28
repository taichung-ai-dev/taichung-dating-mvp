/* ============================================================================
   clock_sync.js?v=20261228_1
   Dating_MVP / CircleMatch — 第 63 講：HTTP Date 標頭校時 + 安全重同步

   - 同源 HEAD ./（降級 GET ./manifest.json，cache:'no-store'）讀 server Date。
   - 只存記憶體 window.__cmClockOffsetMs；不寫 localStorage。
   - window.cmNow() 回傳校準後 Date；偏差 > 120s 在 #cbSensoryCapsule 顯示柔光提示。
   - visibilitychange/focus/online 與每 10 分鐘重同步；單一進行中請求。
   ========================================================================== */
(function () {
  'use strict';
  if (window.__cmClockLoaded) return;
  window.__cmClockLoaded = true;

  var OFFSET_KEY = '__cmClockOffsetMs';
  window[OFFSET_KEY] = 0;
  window.__cmClockOffsetMs = 0;
  window.__cmClockSyncing = false;
  window.__cmClockLastSync = 0;

  function parseDateHeader(value) {
    if (!value) return null;
    var d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  function readDate(response) {
    if (!response) return null;
    var h = response.headers;
    if (!h) return null;
    if (typeof h.get === 'function') return parseDateHeader(h.get('date'));
    if (typeof h.getDate === 'function') return parseDateHeader(h.getDate('date'));
    return null;
  }

  function fetchSync(url, method) {
    var opts = { method: method || 'GET', cache: 'no-store', mode: 'cors' };
    if (method === 'HEAD') opts.headers = { 'Accept': '*/*' };
    return fetch(url, opts);
  }

  function syncOnce() {
    if (window.__cmClockSyncing) return Promise.resolve(false);
    window.__cmClockSyncing = true;
    var t0 = Date.now();
    var timeout = setTimeout(function () { window.__cmClockSyncing = false; }, 4000);
    return fetchSync('./', 'HEAD')
      .then(function (res) {
        if (!res || !res.ok) throw new Error('HEAD ' + (res && res.status));
        var server = readDate(res);
        if (server) return server;
        /* 降級：有些 CDN 不支援 HEAD，改抓小的 manifest JSON。 */
        return fetchSync('./manifest.json', 'GET').then(function (res2) {
          if (!res2 || !res2.ok) throw new Error('manifest ' + (res2 && res2.status));
          var d2 = readDate(res2);
          if (d2) return d2;
          throw new Error('no Date header');
        });
      })
      .then(function (server) {
        var t1 = Date.now();
        var rtt = Math.max(0, t1 - t0);
        var mid = t0 + rtt / 2;
        var offset = Math.round(server.getTime() - mid);
        /* 極端值（> 24h）視為異常，不套用；300 秒測試值會通過。 */
        if (Math.abs(offset) > 24 * 60 * 60 * 1000) return false;
        window.__cmClockOffsetMs = offset;
        window[OFFSET_KEY] = offset;
        window.__cmClockLastSync = t1;
        updateHint();
        return true;
      })
      .catch(function () {
        /* 失敗時維持上一個 offset；不引發 page error。 */
        return false;
      })
      .then(function (ok) {
        clearTimeout(timeout);
        window.__cmClockSyncing = false;
        return ok;
      });
  }

  function updateHint() {
    try {
      var el = document.getElementById('cbSensoryCapsule');
      if (!el) return;
      var hint = el.querySelector('#cmClockHint');
      if (!hint) {
        hint = document.createElement('span');
        hint.id = 'cmClockHint';
        hint.className = 'cm-clock-hint';
        hint.setAttribute('role', 'status');
        hint.setAttribute('aria-live', 'polite');
        el.appendChild(hint);
      }
      var abs = Math.abs(window.__cmClockOffsetMs);
      if (abs > 120000) {
        hint.hidden = false;
        hint.textContent = '⏱ 已自動校正（與伺服器差異 ' + Math.round(abs / 1000) + ' 秒）';
      } else {
        hint.hidden = true;
        hint.textContent = '';
      }
    } catch (e) {}
  }

  function injectStyle() {
    if (document.getElementById('cmClockStyle')) return;
    var st = document.createElement('style');
    st.id = 'cmClockStyle';
    st.textContent = [
      '.cm-clock-hint{display:inline-block;margin-left:6px;font-size:.62rem;font-weight:800;color:#fde68a;',
      '  background:rgba(120,53,15,.35);border:1px solid rgba(251,191,36,.45);border-radius:999px;',
      '  padding:2px 7px;white-space:nowrap;vertical-align:middle;}',
      '.cm-clock-hint[hidden]{display:none!important;}',
      '@media (prefers-reduced-motion:reduce){.cm-clock-hint{transition:none;}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  window.cmNow = function () {
    return new Date(Date.now() + (window.__cmClockOffsetMs || 0));
  };

  window.__cmClockTest = {
    sync: syncOnce,
    getOffsetMs: function () { return window.__cmClockOffsetMs || 0; },
    now: window.cmNow,
    setOffsetForTest: function (ms) {
      window.__cmClockOffsetMs = Number(ms) || 0;
      window[OFFSET_KEY] = window.__cmClockOffsetMs;
      updateHint();
    }
  };

  function boot() {
    injectStyle();
    syncOnce();
    window.addEventListener('focus', function () { syncOnce(); }, { passive: true });
    window.addEventListener('online', function () { syncOnce(); });
    document.addEventListener('visibilitychange', function () {
      try { if (!document.hidden) syncOnce(); } catch (e) {}
    }, { passive: true });
    if (window.cbSensoryRefresh) {
      try { window.cbSensoryRefresh(); } catch (e) {}
    }
    setTimeout(function () {
      if (!window.__cmClockLoaded) return;
      syncOnce();
    }, 10 * 60 * 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
