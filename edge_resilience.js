/* edge_resilience.js — 純幕後底層引擎（v20270101_1）
   鐵律：Zero DOM / Zero CSS / 零 Supabase 寫入 / 不觸碰 Auth/OAuth。
   僅提供 URL 追蹤參數 allowlist 清理、in-flight 互斥鎖、60 秒只讀快取、GET 瞬退避重試、
   讀取請求 AbortController/abortRead、純觀測錯誤熔斷與弱網 profile。 */
(function (global) {
  'use strict';

  if (global.__edgeResilienceLoaded) { return; }
  global.__edgeResilienceLoaded = true;

  var VERSION = '20270101_1';
  var TRACKING_PARAMS = [
    'fbclid', 'gclid', 'msclkid',
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
    'igshid', 'mc_cid', 'mc_eid'
  ];
  var READ_TTL = 60000;
  var DEFAULT_COOLDOWN = 1500;
  var DEFAULT_RETRIES = 2;

  var readCache = new Map();
  var inflight = new Map();
  var cooldowns = new Map();
  var controllers = new Map();

  var networkProfile = { lite: false, effectiveType: 'unknown', saveData: false, offline: false };
  function refreshNetworkProfile() {
    var nav = global.navigator;
    var conn = nav && (nav.connection || nav.mozConnection || nav.webkitConnection);
    var effective = conn && (conn.effectiveType || conn.type) || 'unknown';
    var saveData = !!(conn && conn.saveData);
    var offline = !!(nav && nav.onLine === false);
    var lite = offline || saveData || effective === 'slow-2g' || effective === '2g' || effective === '3g';
    networkProfile = { lite: lite, effectiveType: effective, saveData: saveData, offline: offline };
    return networkProfile;
  }
  function getNetworkProfile() { return refreshNetworkProfile(); }
  if (global.navigator) {
    var conn = global.navigator.connection || global.navigator.mozConnection || global.navigator.webkitConnection;
    if (conn && typeof conn.addEventListener === 'function') conn.addEventListener('change', refreshNetworkProfile, { passive: true });
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('offline', refreshNetworkProfile, { passive: true });
      global.addEventListener('online', refreshNetworkProfile, { passive: true });
    }
  }
  refreshNetworkProfile();

  var errorLedger = [];
  var ERROR_LIMIT = 8;
  var ERROR_WINDOW_MS = 60000;
  function abortError() {
    var err = new Error('Aborted');
    err.name = 'AbortError';
    return err;
  }
  function isAbortError(err) {
    return !!err && (err.name === 'AbortError' || err.name === 'CanceledError');
  }
  function shouldIgnoreError(message, err, filename) {
    if (!message) return false;
    if (isAbortError(err)) return true;
    if (/AbortError|CanceledError|net::ERR_ABORTED/i.test(String(message))) return true;
    if (/ResizeObserver loop/i.test(String(message))) return true;
    if (/^Script error\.?$/i.test(String(message).trim())) {
      if (!filename) return true;
      try { return !global.location || new URL(filename).origin !== global.location.origin; }
      catch (e) { return true; }
    }
    return false;
  }
  function installErrorBreaker() {
    if (global.__edgeErrorBreakerInstalled) return;
    global.__edgeErrorBreakerInstalled = true;
    function record(kind, message, filename) {
      var now = Date.now();
      errorLedger.push({ t: now, kind: kind, message: String(message || ''), source: filename || '' });
      while (errorLedger.length && now - errorLedger[0].t > ERROR_WINDOW_MS) errorLedger.shift();
      if (errorLedger.length >= ERROR_LIMIT) global.__edgeSafeMode = true;
    }
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('error', function (event) {
        var message = event && (event.message || (event.error && event.error.message));
        if (shouldIgnoreError(message, event && event.error, event && event.filename)) return;
        record('error', message, event && event.filename);
      }, true);
      global.addEventListener('unhandledrejection', function (event) {
        var reason = event && event.reason;
        var message = reason && (reason.message || reason.reason) ? (reason.message || reason.reason) : String(reason);
        if (shouldIgnoreError(message, reason, '')) return;
        record('rejection', message, '');
      }, true);
    }
    global.__edgeErrorBreaker = {
      isSafe: function () { return !!global.__edgeSafeMode; },
      stats: function () { return { safeMode: !!global.__edgeSafeMode, errors: errorLedger.length, ledger: errorLedger.slice(-20) }; }
    };
  }
  if (typeof global.addEventListener === 'function') installErrorBreaker();

  function isTrackingParam(name) {
    return TRACKING_PARAMS.indexOf(name) !== -1;
  }

  /* 只刪除純追蹤參數；保留 code / access_token / cb_handoff / circle / c /
     post / comment / ref 與網址 hash。使用 history.replaceState，不是 pathname。 */
  function sanitizeTrackingParams() {
    try {
      var url = new URL(global.location.href);
      var changed = false;
      for (var i = 0; i < TRACKING_PARAMS.length; i++) {
        var name = TRACKING_PARAMS[i];
        if (url.searchParams.has(name)) {
          url.searchParams.delete(name);
          changed = true;
        }
      }
      if (changed) {
        var next = url.pathname + url.search + url.hash;
        global.history.replaceState(global.history.state, '', next);
      }
      return url.href;
    } catch (e) {
      return null;
    }
  }

  function isRetryableError(err) {
    if (!err) return false;
    if (err.name === 'AbortError' || err.name === 'CanceledError') return false;

    var status = err.status || err.statusCode;
    if (typeof status !== 'number') {
      if (typeof err.code === 'number') status = err.code;
      else if (typeof err.code === 'string') {
        var m = String(err.code).match(/^(?:HTTP_)?([45]\d{2})$/);
        if (m) status = Number(m[1]);
      }
    }
    if (typeof status === 'number') {
      return status === 429 || status >= 500;
    }

    var msg = String(err.message || err).toLowerCase();
    if (/network|offline|enotfound|socket|timed?out|timeout|temporar|unavailable|5\d\d|429/i.test(msg)) {
      return true;
    }
    return false;
  }

  /* 僅 GET 會 retry；寫入（POST/PATCH/PUT/DELETE）一律不自動重試。 */
  function withRetry(fn, options) {
    options = options || {};
    var method = String(options.method || 'GET').toUpperCase();
    if (method !== 'GET') {
      return Promise.resolve().then(fn);
    }
    var retries = options.retries == null ? DEFAULT_RETRIES : options.retries;
    var baseMs = options.baseMs == null ? 300 : options.baseMs;
    var factor = options.factor == null ? 2 : options.factor;
    var maxMs = options.maxMs == null ? 3000 : options.maxMs;
    var signal = options.signal || null;

    function attempt(n) {
      if (signal && signal.aborted) return Promise.reject(abortError());
      return Promise.resolve().then(function () { return fn(signal); }).catch(function (err) {
        if (isAbortError(err) || (signal && signal.aborted)) return Promise.reject(abortError());
        if (n >= retries || !isRetryableError(err)) {
          return Promise.reject(err);
        }
        var delay = Math.min(maxMs, baseMs * Math.pow(factor, n));
        delay *= 0.8 + Math.random() * 0.4;
        return new Promise(function (resolve) { setTimeout(resolve, delay); })
          .then(function () {
            if (signal && signal.aborted) return Promise.reject(abortError());
            return attempt(n + 1);
          });
      });
    }

    return attempt(0);
  }

  /* 同 key 只有一個進行中請求；完成/失敗後 cooldownMs 才放行。 */
  function withInFlight(key, fn, options) {
    options = options || {};
    var cooldownMs = options.cooldownMs == null ? DEFAULT_COOLDOWN : options.cooldownMs;
    var active = inflight.get(key);
    if (active) return active;
    if (Date.now() < (cooldowns.get(key) || 0)) return Promise.resolve(null);

    var promise;
    try {
      promise = Promise.resolve().then(fn);
    } catch (err) {
      cooldowns.set(key, Date.now() + cooldownMs);
      return Promise.reject(err);
    }

    inflight.set(key, promise);
    promise.then(function () {
      inflight.delete(key);
      cooldowns.set(key, Date.now() + cooldownMs);
    }, function () {
      inflight.delete(key);
      cooldowns.set(key, Date.now() + cooldownMs);
    });
    return promise;
  }

  /* TTL=0：不快取，但仍享有 GET 瞬退避；只供私訊即時讀取。 */
  function cachedRead(key, fn, ttl) {
    ttl = ttl == null ? READ_TTL : Number(ttl);
    if (!Number.isFinite(ttl) || ttl <= 0) {
      var c0 = new AbortController();
      controllers.set(key, c0);
      var p0 = withRetry(function (signal) { return fn(signal); }, {
        retries: DEFAULT_RETRIES,
        method: 'GET',
        signal: c0.signal
      });
      p0.then(function () { controllers.delete(key); }, function () { controllers.delete(key); });
      return p0;
    }

    var entry = readCache.get(key);
    if (entry && entry.promise) return entry.promise;
    if (entry && entry.data !== undefined && entry.expires > Date.now()) {
      return Promise.resolve(entry.data);
    }

    var c = new AbortController();
    controllers.set(key, c);
    var promise = withRetry(function (signal) { return fn(signal); }, {
      retries: DEFAULT_RETRIES,
      method: 'GET',
      signal: c.signal
    });
    readCache.set(key, { data: undefined, expires: Date.now() + ttl, promise: promise });
    promise.then(function (data) {
      var e = readCache.get(key);
      if (e) { e.data = data; e.expires = Date.now() + ttl; }
      controllers.delete(key);
    }, function () {
      readCache.delete(key);
      controllers.delete(key);
    });
    return promise;
  }

  function invalidateRead(prefix) {
    if (!prefix) return readCache.size;
    var needle = String(prefix).toLowerCase();
    var keys = Array.from(readCache.keys());
    var n = 0;
    keys.forEach(function (k) {
      if (k.toLowerCase().indexOf(needle) !== -1) {
        readCache.delete(k);
        n++;
      }
    });
    return n;
  }

  function clearReadCache() {
    var n = readCache.size;
    readCache.clear();
    return n;
  }

  function isLocked(key) {
    return inflight.has(key) || Date.now() < (cooldowns.get(key) || 0);
  }

  function abortRead(prefix) {
    if (!prefix) return 0;
    var needle = String(prefix).toLowerCase();
    var keys = Array.from(controllers.keys());
    var n = 0;
    keys.forEach(function (k) {
      if (k.toLowerCase().indexOf(needle) !== -1) {
        var c = controllers.get(k);
        if (c) { c.abort(); n++; }
      }
    });
    return n;
  }

  function stats() {
    return {
      version: VERSION,
      readCache: readCache.size,
      inflight: inflight.size,
      cooldowns: cooldowns.size,
      readControllers: controllers.size,
      safeMode: !!global.__edgeSafeMode
    };
  }

  var api = {
    version: VERSION,
    sanitizeTrackingParams: sanitizeTrackingParams,
    withInFlight: withInFlight,
    withRetry: withRetry,
    cachedRead: cachedRead,
    invalidateRead: invalidateRead,
    clearReadCache: clearReadCache,
    isLocked: isLocked,
    abortRead: abortRead,
    installErrorBreaker: installErrorBreaker,
    getNetworkProfile: getNetworkProfile,
    getErrorBreakerStats: function () {
      return global.__edgeErrorBreaker ? global.__edgeErrorBreaker.stats() : {
        safeMode: !!global.__edgeSafeMode,
        errors: 0,
        ledger: []
      };
    },
    stats: stats
  };

  global.EdgeResilience = api;
  /* 立即淨化目前 URL；不等待 DOM，也不改版面。 */
  sanitizeTrackingParams();
})(typeof window !== 'undefined' ? window : globalThis);
