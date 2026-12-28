/* ============================================================================
   resonance_rate_guard.js?v=20261228_1
   Dating_MVP / CircleMatch — 第 64／67 講：純前端 TF-IDF 稀有共鳴 + 令牌桶/鎖/斷路器

   設計：
   - 只在前端計算，不呼叫外部 TF-IDF/AI API，不寫 Supabase。
   - 卡片 `.vn-tags` 與詳情 `#drawerEssentials` 的徽章為 absolute/inline，
     不新增 block 級高度；支援 prefers-reduced-motion。
   - like/star/save 共用寫入令牌桶（capacity 5、每 1.5 秒 1 枚）；
     loadSwipeDeck 共用讀取令牌桶；同一 u.id 進行中互斥。
   - 429/5xx 或連續失敗啟動 1s → 2s → 4s … 上限 30s 指數退避斷路器。
   - skipCard 零 DB 寫入，不納入限流（維持流暢）。
   ========================================================================== */
(function () {
  'use strict';
  if (window.__cmResonanceLoaded) return;
  window.__cmResonanceLoaded = true;

  var LIFE_FIELDS = ['pets', 'fitness', 'drinking', 'smoking', 'communication', 'love_style', 'dating_expect'];
  var BIO_WEIGHT = 1.0;
  var LIFE_WEIGHT = 0.6;
  var TOKEN_CAPACITY = 5;
  var TOKEN_REFILL_PER_SEC = 1 / 1.5;
  var MAX_BADGES = 2;

  /* 常用／泛用詞：不算「稀有共鳴」。這裡刻意保留可辨識的生活/興趣詞。 */
  var STOP = new Set([
    'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'with', 'from', 'at', 'by',
    'i', 'me', 'my', 'we', 'you', 'your', 'they', 'it', 'this', 'that',
    'like', 'love', 'want', 'need', 'good', 'nice', 'great', 'very', 'really', 'just', 'also',
    'new', 'friend', 'friends', 'date', 'dates', 'someone', 'somebody',
    'coffee', 'cafe', 'café', 'music', 'travel', 'traveling', 'travelling', 'hiking', 'walking', 'walk',
    'exercise', 'gym', 'read', 'reading', 'movie', 'movies', 'food', 'eat', 'eating',
    'sleep', 'night', 'morning', 'photography', 'photo', 'photos', 'cat', 'dog',
    '我', '你', '他', '她', '我們', '他們', '她們', '很', '很好', '喜歡', '想要', '想', '做',
    '來', '和', '與', '在', '是', '有', '沒有', '一個', '可以', '還', '都', '也', '就',
    '因為', '所以', '但是', '然後', '現在', '今天', '明天', '什麼', '誰', '哪', '怎麼', '為什麼',
    '非常', '超級', '真的', '一樣', '一起'
  ]);

  function tokenize(text) {
    var s = String(text == null ? '' : text).toLowerCase();
    s = s.replace(/<[^>]*>/g, ' ');
    s = s.replace(/[^\p{L}\p{N}]+/gu, ' ');
    var out = [];
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      var seg = new Intl.Segmenter('zh-TW', { granularity: 'word' });
      var parts = Array.from(seg.segment(s));
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].isWordLike) out.push(parts[i].segment);
      }
    } else {
      var chunks = s.split(/\s+/);
      for (var j = 0; j < chunks.length; j++) {
        var t = chunks[j];
        if (!t) continue;
        if (/[\u4e00-\u9fff]/.test(t)) {
          for (var k = 0; k < t.length; k++) {
            out.push(t.charAt(k));
            if (k + 1 < t.length) out.push(t.slice(k, k + 2));
          }
        } else {
          out.push(t);
        }
      }
    }
    return out.filter(function (x) { return !!x; });
  }

  function addTerms(map, text, weight) {
    tokenize(text).forEach(function (term) {
      if (!term) return;
      if (STOP.has(term)) return;
      if (term.length < 2 && !/[\u4e00-\u9fff]/.test(term)) return;
      if (term.length > 40) term = term.slice(0, 40);
      map.set(term, (map.get(term) || 0) + weight);
    });
  }

  function extractTerms(u) {
    var map = new Map();
    if (!u || typeof u !== 'object') return map;
    addTerms(map, u.bio || u.self_intro || u.introduction, BIO_WEIGHT);
    LIFE_FIELDS.forEach(function (field) {
      var v = u[field];
      if (field === 'communication') v = u.communication || u.communication_style || '';
      if (v) addTerms(map, v, LIFE_WEIGHT);
    });
    return map;
  }

  var indexCache = { sig: '', idf: new Map(), rare: new Set(), n: 0 };

  function buildIndex(pool) {
    var docs = (pool || []).filter(function (u) { return u && u.id; });
    var df = new Map();
    var docTerms = [];
    docs.forEach(function (u) {
      var m = extractTerms(u);
      docTerms.push(m);
      m.forEach(function (_w, term) { df.set(term, (df.get(term) || 0) + 1); });
    });
    var n = docs.length || 1;
    var idf = new Map();
    df.forEach(function (count, term) {
      idf.set(term, Math.log((1 + n) / (1 + count)) + 1);
    });
    var sorted = Array.from(idf.keys()).sort(function (a, b) { return idf.get(b) - idf.get(a); });
    var k = Math.max(1, Math.ceil(sorted.length * 0.2));
    var threshold = idf.get(sorted[Math.max(0, sorted.length - k)]) || 0;
    var rare = new Set();
    idf.forEach(function (v, term) { if (v >= threshold) rare.add(term); });
    indexCache = { sig: '', idf: idf, rare: rare, n: n };
    return indexCache;
  }

  function indexFor(pool) {
    var docs = (pool || []).filter(function (u) { return u && u.id; });
    var sig = docs.length + '|' + docs.map(function (u) { return String(u.id); }).join(',');
    if (indexCache.sig !== sig) buildIndex(docs);
    return indexCache;
  }

  function scorePair(me, u, pool) {
    if (!me || !u) return [];
    var idx = indexFor(pool || []);
    var meTerms = extractTerms(me);
    var candTerms = extractTerms(u);
    if (!meTerms.size || !candTerms.size) return [];
    var out = [];
    meTerms.forEach(function (w, term) {
      if (!candTerms.has(term)) return;
      if (!idx.rare.has(term)) return;
      out.push({
        term: term,
        label: term,
        score: Math.min(w, candTerms.get(term)) * idx.idf.get(term),
        userWeight: w,
        candWeight: candTerms.get(term)
      });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, MAX_BADGES);
  }

  function currentMe() {
    return window.currentProfile || window.__cmMe || null;
  }

  function currentCandidate() {
    if (window.__cmCurrentProfile) return window.__cmCurrentProfile;
    if (window.__cmCurrentUid) {
      var pool = typeof window.__cmPoolAll === 'function' ? window.__cmPoolAll() : [];
      for (var i = 0; i < pool.length; i++) if (String(pool[i].id) === String(window.__cmCurrentUid)) return pool[i];
    }
    return null;
  }

  function clearBadges(root) {
    if (!root || !root.querySelectorAll) return;
    Array.prototype.slice.call(root.querySelectorAll('.vn-resonance')).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
  }

  function addBadges(root, terms) {
    if (!root || !terms || !terms.length) return;
    terms.slice(0, MAX_BADGES).forEach(function (t) {
      if (!t) return;
      var span = document.createElement('span');
      span.className = 'vn-resonance';
      span.setAttribute('data-cm-resonance', '1');
      span.setAttribute('data-term', String(t.term || ''));
      span.textContent = '✨ 稀有共鳴 · ' + (t.term || '');
      span.title = '你與對方都命中全卡池的低頻關鍵詞';
      root.appendChild(span);
    });
  }

  function applyCardBadges() {
    var me = currentMe();
    var u = currentCandidate();
    if (!me || !u) return;
    var pool = typeof window.__cmPoolAll === 'function' ? window.__cmPoolAll() : [];
    var terms = scorePair(me, u, pool);
    var slices = document.querySelectorAll('#swipeCard .vn-slice');
    Array.prototype.forEach.call(slices, function (slice) {
      clearBadges(slice);
      var tags = slice.querySelector('.vn-tags');
      if (tags) addBadges(tags, terms);
    });
  }

  function applyDrawerBadges() {
    var me = currentMe();
    var u = window.__cmDrawerProfile;
    if (!me || !u) return;
    var box = document.getElementById('drawerEssentials');
    if (!box) return;
    clearBadges(box);
    addBadges(box, scorePair(me, u, typeof window.__cmPoolAll === 'function' ? window.__cmPoolAll() : []));
  }

  function applyAll() {
    try { applyCardBadges(); } catch (e) {}
    try { applyDrawerBadges(); } catch (e) {}
  }
  window.__cmApplyResonance = applyAll;

  /* ---------------- 樣式：不新增 block 級高度 ---------------- */
  function injectStyle() {
    if (document.getElementById('cmResonanceStyle')) return;
    var st = document.createElement('style');
    st.id = 'cmResonanceStyle';
    st.textContent = [
      '.vn-tags{position:relative;}',
      '.vn-resonance{display:inline-flex;align-items:center;gap:3px;font-size:.65rem;font-weight:900;line-height:1;',
      '  padding:4px 8px;border-radius:999px;color:#fff;white-space:nowrap;',
      '  background:linear-gradient(135deg,rgba(249,115,22,.96),rgba(236,72,153,.92));',
      '  border:1px solid rgba(255,255,255,.55);box-shadow:0 0 0 1px rgba(0,0,0,.25),0 6px 18px rgba(249,115,22,.35);}',
      '.vn-resonance + .vn-resonance{margin-left:4px;}',
      '#drawerEssentials .vn-resonance{position:static;display:inline-flex;margin:2px;}',

      '#cmRateGuardToast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,14px);z-index:2147483000;',
      '  max-width:min(88vw,420px);padding:10px 16px;border-radius:999px;font:700 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;',
      '  color:#f8fafc;background:rgba(15,23,42,.97);border:1px solid rgba(148,163,184,.45);',
      '  box-shadow:0 14px 34px rgba(0,0,0,.45);opacity:0;pointer-events:none;',
      '  transition:opacity .18s ease,transform .18s ease;}',
      '#cmRateGuardToast.on{opacity:1;transform:translate(-50%,0);}',
      '@media (prefers-reduced-motion:reduce){#cmRateGuardToast{transition:none;}}',
      '@media (max-width:640px){#cmRateGuardToast{bottom:18px;font-size:12px;padding:9px 13px;}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------- 令牌桶 / in-flight / 斷路器 ---------------- */
  var buckets = {};
  var inFlight = new Map();
  var targetCooldown = new Map();
  var COOLDOWN_MS = 1500;
  var circuit = { openUntil: 0, level: 0, failures: 0, timer: null };
  var loadGen = 0;
  var toastEl = null;
  var toastTimer = null;

  function nowMs() { return Date.now(); }

  function bucketFor(key) {
    if (!buckets[key]) buckets[key] = { tokens: TOKEN_CAPACITY, last: nowMs() };
    return buckets[key];
  }

  function refill(b) {
    var t = nowMs();
    var elapsed = Math.max(0, (t - b.last) / 1000);
    if (elapsed > 0) {
      b.tokens = Math.min(TOKEN_CAPACITY, b.tokens + elapsed * TOKEN_REFILL_PER_SEC);
      b.last = t;
    }
    return b.tokens;
  }

  function takeToken(key) {
    var b = bucketFor(key);
    refill(b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  function ensureToast() {
    if (toastEl) return toastEl;
    injectStyle();
    toastEl = document.createElement('div');
    toastEl.id = 'cmRateGuardToast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.setAttribute('aria-atomic', 'true');
    document.body.appendChild(toastEl);
    return toastEl;
  }

  function showToast(msg) {
    try {
      var el = ensureToast();
      el.textContent = msg || '請稍候 2 秒再操作';
      el.classList.add('on');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2200);
    } catch (e) {}
  }

  function isServerError(err) {
    if (!err) return false;
    var status = err.status || err.statusCode || (err.error && (err.error.status || err.error.code));
    if (status === 429) return true;
    if (typeof status === 'number' && status >= 500) return true;
    var msg = String(err.message || err || '').toLowerCase();
    return /429|too many requests|5\d\d|server error|internal error/i.test(msg);
  }

  function openCircuit() {
    circuit.level = Math.min(5, circuit.level + 1);
    var secs = [1, 2, 4, 8, 16, 30][Math.min(5, circuit.level - 1)];
    circuit.openUntil = nowMs() + secs * 1000;
    if (circuit.timer) clearTimeout(circuit.timer);
    circuit.timer = setTimeout(function () {
      circuit.openUntil = 0;
      circuit.failures = 0;
    }, secs * 1000 + 50);
  }

  function recordSuccess() {
    circuit.failures = 0;
  }

  function recordError(err) {
    if (isServerError(err)) {
      openCircuit();
      return true;
    }
    circuit.failures += 1;
    if (circuit.failures >= 3) openCircuit();
    return true;
  }

  function targetFor(action, args) {
    if (args && args[0] && args[0].id) return String(args[0].id);
    if (action === 'load') return 'load';
    if (action === 'save') return 'profile';
    if (window.__cmDrawerUid) return String(window.__cmDrawerUid);
    if (window.__cmCurrentUid) return String(window.__cmCurrentUid);
    return '';
  }

  function run(action, args, fn) {
    return Promise.resolve().then(function () {
      var target = targetFor(action, args);
      if (nowMs() < circuit.openUntil) {
        showToast('系統忙碌，請稍後再操作');
        return undefined;
      }
      if (inFlight.has(target)) {
        showToast('請稍候 2 秒再操作');
        return undefined;
      }
      if (targetCooldown.has(target) && nowMs() < targetCooldown.get(target)) {
        showToast('請稍候 2 秒再操作');
        return undefined;
      }
      if (!takeToken(action)) {
        showToast('請稍候 2 秒再操作');
        return undefined;
      }
      inFlight.set(target, true);
      var p;
      try { p = Promise.resolve(fn.apply(this, args)); }
      catch (e) { p = Promise.reject(e); }
      return p.then(function (res) {
        recordSuccess();
        return res;
      }, function (err) {
        recordError(err);
        /* 保留產品 UI：錯誤由原函式 alert/return 處理；此處只記斷路器。 */
        return undefined;
      }).finally(function () {
        inFlight.delete(target);
        targetCooldown.set(target, nowMs() + COOLDOWN_MS);
      });
    });
  }

  function wrap(name, action, original) {
    if (typeof original !== 'function') return;
    window[name] = function () {
      var args = Array.prototype.slice.call(arguments);
      return run(action, args, function () {
        return original.apply(this, args);
      });
    };
  }

  function install() {
    /* #64 徽章：包裝 renderSwipeCard（vnext 已包裝，這裡在外再套一層）。 */
    if (typeof window.renderSwipeCard === 'function') {
      var _render = window.renderSwipeCard;
      window.renderSwipeCard = function () {
        var r = _render.apply(this, arguments);
        try { applyAll(); } catch (e) {}
        return r;
      };
    }

    /* #64 詳情抽屜：renderDrawer 為 index.html 全域函式。 */
    if (typeof window.renderDrawer === 'function') {
      var _drawer = window.renderDrawer;
      window.renderDrawer = function () {
        var r = _drawer.apply(this, arguments);
        try { applyDrawerBadges(); } catch (e) {}
        return r;
      };
    }

    /* #67 寫入/讀取限流；skipCard 不包（零 DB 寫入）。 */
    wrap('likeCard', 'write', window.likeCard);
    wrap('starCard', 'write', window.starCard);
    wrap('loadSwipeDeck', 'load', window.loadSwipeDeck);

    if (window.SettingsHub && typeof window.SettingsHub.saveData === 'function') {
      var _save = window.SettingsHub.saveData;
      window.SettingsHub.saveData = function () {
        var args = Array.prototype.slice.call(arguments);
        return run('save', args, function () {
          return _save.apply(this, args);
        });
      };
    }

    /* 若卡池/卡片已存在（late boot），立刻補一次。 */
    try { applyAll(); } catch (e) {}
  }

  /* ---------------- 供測試／外部調試 ---------------- */
  window.__cmResonanceTest = {
    tokenize: tokenize,
    extractTerms: extractTerms,
    buildIndex: buildIndex,
    indexFor: indexFor,
    scorePair: scorePair,
    computeForPair: scorePair,
    apply: applyAll,
    MAX_BADGES: MAX_BADGES
  };
  window.__cmRateTest = {
    stats: function () {
      return {
        buckets: Object.keys(buckets).map(function (k) {
          var b = buckets[k];
          return { key: k, tokens: Math.round(b.tokens * 1000) / 1000, last: b.last };
        }),
        inFlight: Array.from(inFlight.keys()),
        circuit: { openUntil: circuit.openUntil, level: circuit.level, failures: circuit.failures }
      };
    },
    reset: function () {
      buckets = {};
      inFlight = new Map();
      targetCooldown = new Map();
      circuit = { openUntil: 0, level: 0, failures: 0, timer: null };
      if (toastEl) toastEl.classList.remove('on');
      if (toastTimer) clearTimeout(toastTimer);
    }
  };

  install();
})();
