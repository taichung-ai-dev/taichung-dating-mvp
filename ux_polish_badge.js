/* ux_polish_badge.js v20261225_2 */
(function () {
  'use strict';
  try {
    if (window.__uxPolishBadgeInstalled) return;
    window.__uxPolishBadgeInstalled = true;

    var VERSION = '20261225_2';
    var STYLE_ID = 'uxPolishStyles';
    var SKELETON_CLASS = 'ux-skeleton-root';
    var SKELETON_CARD = 'ux-skeleton-card';
    var SKELETON_LEAVE = 'ux-skeleton-leave';
    var PRESS_CLASS = 'ux-press';
    var SYNC_INTERVAL_MS = 30000;
    var MAX_SKELETON_MS = 4000;
    var FADE_MS = 260;
    var badgeSupported = typeof navigator !== 'undefined' && typeof navigator.setAppBadge === 'function';
    var lastRefreshAt = 0;
    var refreshHandler = null;
    var skeletonTimers = new Map();
    var skeletonFades = new Map();
    var seenContainers = new WeakSet();
    var containerObservers = new WeakMap();
    var buttonObserver = null;
    var badgeObserver = null;
    var buttonTimer = 0;
    var badgeTimer = 0;

    var CSS = [
      '.ux-skeleton-root{display:grid;gap:12px;padding:4px 0;pointer-events:none!important;}',
      '.ux-skeleton-card{position:relative;overflow:hidden;border-radius:18px;background:linear-gradient(145deg,rgba(22,24,31,.96),rgba(15,17,24,.96));border:1px solid rgba(148,163,184,.16);box-shadow:0 12px 30px rgba(0,0,0,.28);padding:16px;min-height:96px;}',
      '.ux-skeleton-shimmer{position:relative;overflow:hidden;border-radius:12px;background:rgba(148,163,184,.12);}',
      '.ux-skeleton-shimmer::after{content:"";position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(90deg,transparent,rgba(255,255,255,.10),transparent);animation:cbShimmer 1.6s cubic-bezier(.4,0,.6,1) infinite;}',
      '@keyframes cbShimmer{0%{transform:translateX(-100%);}100%{transform:translateX(100%);}}',
      '.ux-skeleton-line{height:12px;border-radius:999px;margin:10px 0;background:rgba(148,163,184,.14);}',
      '.ux-skeleton-line.short{width:62%;}',
      '.ux-skeleton-leave{opacity:0;transform:translateY(-4px);transition:opacity .22s ease,transform .22s ease;}',
      '.ux-press{transition:transform 180ms cubic-bezier(.22,1,.36,1),box-shadow 180ms cubic-bezier(.22,1,.36,1);will-change:transform;}',
      '.ux-press:active{transform:scale(.97);}',
      '@media (prefers-reduced-motion: reduce){.ux-skeleton-shimmer::after{animation:none;}.ux-skeleton-leave{transition:none;}.ux-press{transition-duration:1ms;}}'
    ].join('\n');

    function injectStyles() {
      if (document.getElementById(STYLE_ID)) return;
      var style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (document.head || document.documentElement).appendChild(style);
    }

    function isVisible(el) {
      if (!el) return false;
      if (el.offsetParent === null && el.position !== 'fixed') return false;
      var cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    }

    function hasRealContent(container) {
      if (!container) return false;
      var sel = '.post-card, .post-item, article, .card, .swipe-card, .swipe-photo, .overlay, img, h2, h3';
      return !!container.querySelector(sel);
    }

    function makeSkeleton() {
      var root = document.createElement('div');
      root.className = SKELETON_CLASS;
      root.setAttribute('data-ux-skeleton', 'true');
      root.setAttribute('aria-busy', 'true');
      root.setAttribute('aria-label', '載入中');
      root.innerHTML =
        '<div class="' + SKELETON_CARD + '"><div class="ux-skeleton-shimmer" style="height:40px;width:42%;border-radius:999px;"></div>' +
        '<div class="ux-skeleton-line"></div><div class="ux-skeleton-line short"></div><div class="ux-skeleton-line"></div></div>' +
        '<div class="' + SKELETON_CARD + '"><div class="ux-skeleton-shimmer" style="height:40px;width:32%;border-radius:999px;"></div>' +
        '<div class="ux-skeleton-line"></div><div class="ux-skeleton-line short"></div><div class="ux-skeleton-line"></div></div>' +
        '<div class="' + SKELETON_CARD + '"><div class="ux-skeleton-shimmer" style="height:40px;width:38%;border-radius:999px;"></div>' +
        '<div class="ux-skeleton-line"></div><div class="ux-skeleton-line short"></div><div class="ux-skeleton-line"></div></div>';
      return root;
    }

    function hideSkeleton(container) {
      if (!container) return;
      var root = container.querySelector('.' + SKELETON_CLASS);
      if (!root) {
        var t = skeletonTimers.get(container);
        if (t) { clearTimeout(t); skeletonTimers.delete(container); }
        return;
      }
      var timer = skeletonTimers.get(container);
      if (timer) { clearTimeout(timer); skeletonTimers.delete(container); }
      if (root.classList.contains(SKELETON_LEAVE)) return;
      root.classList.add(SKELETON_LEAVE);
      var fade = setTimeout(function () {
        if (root.parentNode) root.parentNode.removeChild(root);
        var f = skeletonFades.get(container);
        if (f) { clearTimeout(f); skeletonFades.delete(container); }
      }, FADE_MS);
      skeletonFades.set(container, fade);
    }

    function showSkeleton(container) {
          if (!container || !isVisible(container)) return;
          if (container.getAttribute('data-ux-skeleton-gave-up') === '1') return;
          if (container.querySelector('.' + SKELETON_CLASS)) return;
      if (hasRealContent(container)) return;
      var root = makeSkeleton();
      container.appendChild(root);
      var timer = setTimeout(function () {
              if (container.isConnected && !hasRealContent(container)) {
                container.setAttribute('data-ux-skeleton-gave-up', '1');
                hideSkeleton(container);
              }
            }, MAX_SKELETON_MS);
      skeletonTimers.set(container, timer);
    }

    function observeContainer(container) {
      if (!container || seenContainers.has(container)) return;
      seenContainers.add(container);
      var check = function () {
        if (!isVisible(container)) return;
        if (hasRealContent(container)) hideSkeleton(container);
        else showSkeleton(container);
      };
      check();
      var mo = new MutationObserver(check);
      mo.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-busy', 'style'] });
      containerObservers.set(container, mo);
    }

    function initContainers() {
      ['#postList', '#swipeCard', '[data-ux-list]', '[data-ux-cards]'].forEach(function (sel) {
        var el = document.querySelector(sel);
        if (el) observeContainer(el);
      });
    }

    function decorateButtons() {
      var nodes = document.querySelectorAll('button, a[href], [role="button"], .btn, .btn-ghost, .icon-btn');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (!el || el.classList.contains(PRESS_CLASS)) continue;
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
        el.classList.add(PRESS_CLASS);
      }
    }

    function scheduleButtons() {
      if (buttonTimer) clearTimeout(buttonTimer);
      buttonTimer = setTimeout(decorateButtons, 120);
    }

    function observeButtons() {
      decorateButtons();
      if (buttonObserver) return;
      buttonObserver = new MutationObserver(scheduleButtons);
      buttonObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    }

    function readUnread() {
      var selectors = ['#chatUnreadBadge', '#unreadCount', '[data-unread-count]', '.unread-count'];
      for (var i = 0; i < selectors.length; i++) {
        var el = document.querySelector(selectors[i]);
        if (!el) continue;
        var raw = el.getAttribute('data-unread-count') || el.textContent || '';
        var n = parseInt(String(raw).replace(/[^\d-]/g, ''), 10);
        if (isFinite(n) && n >= 0) return n;
      }
      if (typeof window.uxPolishUnread === 'number') return Math.max(0, window.uxPolishUnread | 0);
      return 0;
    }

    function updateAppBadge(unreadCount) {
      var n = Number(unreadCount);
      if (!isFinite(n) || n < 0) n = 0;
      n = Math.floor(n);
      if (!badgeSupported) return;
      try {
        if (n > 0) {
          var p = navigator.setAppBadge(n);
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } else {
          var c = navigator.clearAppBadge();
          if (c && typeof c.catch === 'function') c.catch(function () {});
        }
      } catch (e) {}
    }

    function syncBadge() {
      updateAppBadge(readUnread());
    }

    function scheduleBadge() {
      if (badgeTimer) clearTimeout(badgeTimer);
      badgeTimer = setTimeout(syncBadge, 150);
    }

    function observeBadge() {
      syncBadge();
      if (badgeObserver) return;
      badgeObserver = new MutationObserver(scheduleBadge);
      badgeObserver.observe(document.documentElement, {
        childList: true, subtree: true, characterData: true,
        attributes: true, attributeFilter: ['class', 'hidden', 'data-unread-count']
      });
    }

    function isTextFieldFocused() {
      var a = document.activeElement;
      return !!(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable));
    }

    function callAsync(fn) {
      try {
        var r = fn();
        if (r && typeof r.catch === 'function') r.catch(function () {});
        return true;
      } catch (e) {
        return false;
      }
    }

    function refresh() {
      if (isTextFieldFocused()) return false;
      if (typeof refreshHandler === 'function') return callAsync(refreshHandler);
      if (typeof window.__uxPolishRefresh === 'function') return callAsync(window.__uxPolishRefresh);
      if (typeof window.loadSwipeDeck === 'function') return callAsync(window.loadSwipeDeck);
      if (typeof window.renderChatList === 'function') return callAsync(window.renderChatList);
      if (typeof window.loadPosts === 'function') return callAsync(window.loadPosts);
      try { document.dispatchEvent(new CustomEvent('uxPolish:refresh')); } catch (e) {}
      return false;
    }

    function onVisibilityChange() {
      if (document.visibilityState !== 'visible') return;
      var now = Date.now();
      if (now - lastRefreshAt < SYNC_INTERVAL_MS) return;
      lastRefreshAt = now;
      setTimeout(function () { refresh(); }, 0);
    }

    function boot() {
      injectStyles();
      initContainers();
      observeButtons();
      observeBadge();
      lastRefreshAt = Date.now();
      document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
    }

    boot();

    window.uxPolishBadge = {
      version: VERSION,
      updateAppBadge: updateAppBadge,
      refresh: refresh,
      syncBadge: syncBadge,
      setRefreshHandler: function (fn) { refreshHandler = typeof fn === 'function' ? fn : null; },
      setSyncInterval: function (ms) { var n = Number(ms); if (isFinite(n) && n > 0) SYNC_INTERVAL_MS = n; }
    };
  } catch (e) {
    try { console.warn('[ux_polish_badge] 啟動跳過:', e && e.message); } catch (_) {}
  }
})();
