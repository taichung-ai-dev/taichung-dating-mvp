/* invisible_boost.js — CircleMatch / v20261230_1
   Zero layout shift, zero DOM/CSS changes, zero database writes.
   All work is wrapped in try/catch. Private mode or a full local store degrades silently. */
(function () {
  'use strict';
  if (window.__invisibleBoostLoaded) return;
  window.__invisibleBoostLoaded = true;

  try {
    var CFG = {
      site: 'cm',
      storagePrefix: 'cm_draft_v1',
      clearEvent: 'cm:draft:cleared',
      baselineEvent: 'cm:draft:baseline',
      fields: {
        '#chatInput': 'chatInput',
        '#pBio': 'pBio'
      },
      maxChars: 12288,
      debounceMs: 350
    };

    var store = null;
    var disabled = false;
    var persistRequested = false;
    var profileReady = false;
    var timers = Object.create(null);

    function safeStore() {
      if (store) return store;
      try {
        var probe = '__invisible_boost_probe__';
        window.localStorage.setItem(probe, '1');
        window.localStorage.removeItem(probe);
        store = window.localStorage;
        return store;
      } catch (e) {
        disabled = true;
        return null;
      }
    }

    function keyFor(field) {
      return CFG.storagePrefix + ':' + field;
    }

    function isDraftable(el) {
      if (!el || !el.tagName) return false;
      var tag = el.tagName.toLowerCase();
      if (tag !== 'input' && tag !== 'textarea') return false;
      if (el.readOnly || el.disabled) return false;
      var type = (el.type || '').toLowerCase();
      if (type === 'password' || type === 'email' || type === 'url' || type === 'number' ||
          type === 'tel' || type === 'range' || type === 'date' || type === 'time' ||
          type === 'datetime-local' || type === 'color' || type === 'file') return false;
      return true;
    }

    function fieldFor(el) {
      if (!el || !el.id) return null;
      var sel = '#' + el.id;
      return CFG.fields[sel] ? sel : null;
    }

    function read(field) {
      if (disabled) return null;
      var s = safeStore();
      if (!s) return null;
      try {
        var raw = s.getItem(keyFor(field));
        if (!raw) return null;
        var d = JSON.parse(raw);
        if (!d || d.v !== 1 || typeof d.text !== 'string') {
          s.removeItem(keyFor(field));
          return null;
        }
        return d;
      } catch (e) {
        try { if (s) s.removeItem(keyFor(field)); } catch (ignore) {}
        return null;
      }
    }

    function clear(field) {
      if (disabled) return;
      var s = safeStore();
      if (!s) return;
      try { s.removeItem(keyFor(field)); } catch (e) {}
    }

    function save(field) {
      if (disabled) return;
      var el = document.querySelector(field);
      if (!el || !isDraftable(el)) return;
      var text = el.value;
      if (typeof text !== 'string') return;
      if (text.length === 0) { clear(field); return; }
      if (text.length > CFG.maxChars) return;
      var d = { v: 1, ts: Date.now(), text: text };
      if (field === '#pBio') d.base = Number(window.__cmProfileLoadTs || 0);
      var s = safeStore();
      if (!s) return;
      try { s.setItem(keyFor(field), JSON.stringify(d)); }
      catch (e) { disabled = true; }
    }

    function restore(field) {
      if (disabled) return;
      var d = read(field);
      if (!d) return;
      if (field === '#pBio') {
        if (!profileReady) return;
        if (!(Number(d.ts) > Number(d.base || 0))) return;
      }
      var el = document.querySelector(field);
      if (!el || !isDraftable(el)) return;
      if (el.value === d.text) return;
      el.value = d.text;
      try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    }

    function flush(field) {
      if (timers[field]) {
        clearTimeout(timers[field]);
        delete timers[field];
      }
      save(field);
    }

    function schedule(field) {
      if (timers[field]) clearTimeout(timers[field]);
      timers[field] = setTimeout(function () {
        delete timers[field];
        save(field);
      }, CFG.debounceMs);
    }

    function restoreAll() {
      Object.keys(CFG.fields).forEach(function (field) { restore(field); });
    }

    function requestPersistence() {
      if (persistRequested) return;
      persistRequested = true;
      try {
        var storage = navigator.storage;
        if (!storage || !storage.persisted || !storage.persist) return;
        var check = function (granted) {
          if (granted) return;
          var result = storage.persist();
          if (result && typeof result.then === 'function') result.catch(function () {});
        };
        var result = storage.persisted();
        if (result && typeof result.then === 'function') result.then(check).catch(function () {});
        else if (result === false) check(false);
      } catch (e) {}
    }

    ['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
      window.addEventListener(type, requestPersistence, { once: true, capture: true });
    });

    document.addEventListener('input', function (e) {
      var field = fieldFor(e.target);
      if (field) schedule(field);
    }, true);

    document.addEventListener('focusin', function (e) {
      var field = fieldFor(e.target);
      if (!field) return;
      if (field === '#pBio' && !profileReady) return;
      restore(field);
    }, true);

    document.addEventListener(CFG.baselineEvent, function () {
      profileReady = true;
      if (CFG.site === 'cm') restore('#pBio');
    }, true);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) Object.keys(CFG.fields).forEach(flush);
    }, true);

    window.addEventListener('pagehide', function () {
      Object.keys(CFG.fields).forEach(flush);
    }, true);

    window.addEventListener('pageshow', function () {
      restoreAll();
    }, true);

    document.addEventListener(CFG.clearEvent, function (e) {
      var field = e && e.detail && e.detail.field;
      if (!field || !CFG.fields[field]) return;
      clear(field);
      var el = document.querySelector(field);
      if (el && typeof el.value === 'string') el.value = '';
    }, true);

    if (CFG.site === 'cm' && window.__cmProfileLoadTs) profileReady = true;
  } catch (e) {}
})();