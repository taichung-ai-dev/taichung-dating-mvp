/* CircleMatch PWA install nudge — isolated try/catch shell.
 * Does not touch Auth, Supabase, or existing frontend logic. No service worker.
 */
(function () {
  'use strict';
  try {
    var CFG = {
      site: 'dating',
      bannerId: 'cmPwaBanner',
      title: 'CircleMatch',
      message: '將 CircleMatch 釘選到手機桌面，隨時接收同頻訊息。',
      installLabel: '一鍵安裝到桌面',
      androidFallback: '請用瀏覽器選單 ⋮ → 安裝應用程式',
      dismissKey: 'cm_pwa_install_dismiss_until',
      installedKey: 'cm_pwa_installed_at'
    };

    if (location.protocol === 'file:') return;

    var banner = null;
    var deferredPrompt = null;
    var valueSeen = false;
    var installed = false;

    function standalone() {
      try {
        return !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
      } catch (e) { return false; }
    }

    function readDismissUntil() {
      try { return parseInt(localStorage.getItem(CFG.dismissKey) || '0', 10) || 0; } catch (e) { return 0; }
    }

    function isDismissed() {
      return readDismissUntil() > Date.now();
    }

    function hideBanner() {
      if (!banner) return;
      if (banner.parentNode) banner.parentNode.removeChild(banner);
      banner = null;
    }

    function dismiss() {
      try { localStorage.setItem(CFG.dismissKey, String(Date.now() + 7 * 24 * 60 * 60 * 1000)); } catch (e) {}
      hideBanner();
    }

    function isIOS() {
      try {
        return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      } catch (e) { return false; }
    }

    function showBanner() {
      if (standalone() || isDismissed() || installed || !valueSeen || banner) return;
      var ios = isIOS();
      var canPrompt = !ios && !!deferredPrompt;
      var wrap = document.createElement('div');
      wrap.id = CFG.bannerId;
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-live', 'polite');
      wrap.setAttribute('aria-label', CFG.title + ' 安裝提示');
      wrap.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147483000;display:flex;justify-content:center;pointer-events:none;font-family:"PingFang TC","Microsoft JhengHei",system-ui,-apple-system,sans-serif;';
      var icon = ios ? '⍐' : '📱';
      var actionText = canPrompt ? CFG.installLabel : (ios ? '加入主畫面教學' : CFG.androidFallback);
      wrap.innerHTML =
        '<div style="width:min(520px,100%);pointer-events:none;background:rgba(13,20,36,.86);backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);border:1px solid rgba(56,189,248,.38);border-radius:18px;padding:14px 16px;box-shadow:0 18px 60px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.10);color:#e2e8f0;font-size:14px;line-height:1.5;">' +
          '<div style="display:flex;gap:12px;align-items:flex-start;">' +
            '<div aria-hidden="true" style="flex:0 0 auto;width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:20px;background:linear-gradient(135deg,rgba(34,211,238,.22),rgba(232,121,249,.20));border:1px solid rgba(56,189,248,.35);">' + icon + '</div>' +
            '<div style="flex:1 1 auto;">' +
              '<div style="font-weight:800;font-size:15px;color:#f8fafc;letter-spacing:.2px;">' + CFG.title + '</div>' +
              '<div style="margin-top:3px;color:#cbd5e1;">' + CFG.message + '</div>' +
              (ios ? '<div style="margin-top:6px;color:#a5f3fc;font-size:13px;">點下方分享鈕 ⍐ → 選擇【加入主畫面】</div>' : '') +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">' +
            '<button type="button" data-pwa-close style="appearance:none;pointer-events:auto;border:1px solid rgba(148,163,184,.35);background:rgba(148,163,184,.14);color:#cbd5e1;border-radius:999px;padding:9px 13px;font:inherit;font-weight:700;cursor:pointer;">稍後再說</button>' +
            '<button type="button" data-pwa-install style="appearance:none;pointer-events:auto;border:0;border-radius:999px;padding:9px 14px;font:inherit;font-weight:800;cursor:pointer;color:#07111f;background:linear-gradient(135deg,#67e8f9,#e879f9);">' + actionText + '</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(wrap);
      banner = wrap;

      var close = wrap.querySelector('[data-pwa-close]');
      if (close) close.addEventListener('click', dismiss);

      var install = wrap.querySelector('[data-pwa-install]');
      if (install) {
        if (canPrompt) {
          install.addEventListener('click', function () {
            if (!deferredPrompt) return;
            var prompt = deferredPrompt;
            deferredPrompt = null;
            try {
              var result = prompt.prompt();
              if (result && typeof result.then === 'function') {
                result.then(function (choice) {
                  if (choice && choice.outcome === 'accepted') {
                    try { localStorage.setItem(CFG.installedKey, String(Date.now())); } catch (e) {}
                    installed = true;
                    hideBanner();
                  }
                }).catch(function () {});
              }
            } catch (e) {
              /* 提示失敗不影響既有功能；保留引導條，等待下一次價值瞬間 */
            }
          });
        } else {
          install.disabled = true;
          install.style.opacity = '.72';
          install.style.cursor = 'not-allowed';
        }
      }
    }

    function markValue() {
      if (standalone() || isDismissed() || installed || banner) return;
      valueSeen = true;
      showBanner();
    }

    window.addEventListener('beforeinstallprompt', function (event) {
      try {
        event.preventDefault();
        deferredPrompt = event;
        if (valueSeen) showBanner();
      } catch (e) {}
    }, false);

    window.addEventListener('appinstalled', function () {
      try { localStorage.setItem(CFG.installedKey, String(Date.now())); } catch (e) {}
      installed = true;
      deferredPrompt = null;
      hideBanner();
    }, false);

    document.addEventListener('click', function (event) {
      try {
        var el = event.target;
        if (!el || !el.closest) return;
        if (el.closest('#' + CFG.bannerId)) return;

        if (el.closest('[data-pwa-value]')) { markValue(); return; }
        if (el.closest('#auth, .auth, [data-auth], #loginBtn, #signupBtn')) return;
        if (el.closest('#onboarding, .onboarding')) {
          var ob = el.closest('#onboarding, .onboarding');
          if (ob && (ob.classList.contains('hidden') || ob.hasAttribute('hidden'))) { markValue(); return; }
        }
        if (el.closest('.card, [role="button"], button, input[type="submit"], a')) { markValue(); return; }
      } catch (e) {}
    }, true);

    document.addEventListener('change', function (event) {
      try {
        if (CFG.site === 'circle' && event.target && (event.target.id === 'circleSelect' || event.target.id === 'guideCircleSelect')) markValue();
        if (CFG.site === 'dating' && event.target && event.target.tagName === 'SELECT') markValue();
      } catch (e) {}
    }, true);

    /* 完成基礎資料/首次 onboarding 後，若畫面已解鎖，只在「原本可見」後出現。 */
    try {
      var ob = document.querySelector('#onboarding, .onboarding');
      if (ob && !ob.classList.contains('hidden') && !ob.hasAttribute('hidden')) {
        var observer = new MutationObserver(function () {
          try {
            if (!ob.classList.contains('hidden') && !ob.hasAttribute('hidden')) return;
            markValue();
          } catch (e) {}
        });
        observer.observe(ob, { attributes: true, attributeFilter: ['class', 'hidden'] });
      }
    } catch (e) {}
  } catch (e) {
    try { console.warn('[pwa_install] skipped:', e && e.message ? e.message : e); } catch (x) {}
  }
})();
