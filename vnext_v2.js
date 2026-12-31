/* ============================================================================
   CircleMatch vNext 設計規格落地插件（數發部長 2026-12-10）
   ----------------------------------------------------------------------------
   依《CircleMatch 終極融合版設計規格》實裝：
     ① 頂部生活圈層橫向快速篩選條
     ② 全出血卡片 + 6 張切圖綁定獨立人格切片（進度條同步）
     ③ 三向拖曳物理傾斜 + 對角大貼紙（左 -12° ✕ ／ 右 +12° ✓ ／ 上 ★）+ 後卡露出一角
     ④ 操作按鈕列常駐可見（防呆鐵律）+ ↺ 復原（最小）
     ⑤ 個人檔案頁分區卡 + 每區「↩ 回覆」+ 底部安全操作區（🚩 檢舉／🚫 封鎖）
     ⑥ 配對成功「It's a Match!」全屏毛玻璃祝賀頁
   鐵律：append-only（不改 index.html 結構，只加一行 script 標籤）；
        嚴禁干涉 OAuth 登入區塊；不覆寫 app 既有函式，一律「包裝」。
   ========================================================================== */
(function () {
  'use strict';
  if (window.__cmVnextLoaded) return;
  window.__cmVnextLoaded = true;

  /* ======================= 0. 工具 ======================= */
  function hueOf(code) {
    var h = 0, s = String(code || 'GEN');
    for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) >>> 0; }
    return h % 360;
  }
  function cColor(code) { return 'hsl(' + hueOf(code) + ',70%,60%)'; }
  function cName(code) { try { return circleLabel(code); } catch (e) { return code || '未指定圈層'; } }
  function X(s) { try { return esc(s); } catch (e) { return String(s == null ? '' : s); } }

  function vnCityLabel(city) {
    var s = String(city || '').trim();
    if (!s) return '';
    if (/[市縣區]/.test(s)) return s;
    return s + '市';
  }
  function vnDistanceText(u) {
      if (window.CMLocation && typeof window.CMLocation.isReady === 'function' && window.CMLocation.isReady()) {
        try {
          var r = window.CMLocation.distanceBetween(myProfile(), u);
          if (r) return '📍 ' + r.district + ' · ' + r.text;
        } catch (e) {}
      }
      var target = String((u && u.city) || '').trim();
      if (!target) return '📍 城市未設定';
      var label = vnCityLabel(target);
      var from = '';
      try { from = (myProfile() && myProfile().city) || cmCurrentCity() || ''; } catch (e) {}
      if (!from) return '🏠 居住於 ' + label;
      var d = null;
      try { d = cmDistanceKm(from, target); } catch (e) {}
      if (d === null || d === undefined || !isFinite(d)) return '🏠 居住於 ' + label;
      if (d < 1) return '📍 ' + label + ' · 同城約 5 公里內';
      return '📍 ' + label + ' · 約 ' + Math.round(d) + ' 公里遠';
    }
  function me() { try { return currentUser || null; } catch (e) { return null; } }
  function myProfile() { try { return currentProfile || null; } catch (e) { return null; } }
  function deck() { try { return swipeDeck; } catch (e) { return []; } }
  function curIdx() { try { return swipeIndex; } catch (e) { return 0; } }
  function hashN(str, mod) { var h = 0, s = String(str || 'x'); for (var i = 0; i < s.length; i++) { h = (h * 33 + s.charCodeAt(i)) >>> 0; } return h % mod; }
  function toast(msg) {
    var t = document.getElementById('cmVnToast');
    if (!t) { t = document.createElement('div'); t.id = 'cmVnToast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t.__h); t.__h = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  /* ======================= 0.5 唯一篩選狀態：localStorage.cm_vn_filters ======================= */
  var FILTER_KEY = 'cm_vn_filters';
  var FILTER_DEFAULTS = { ageMin:18, ageMax:35, expandAge:false, maxDistKm:40, expandDist:false, lookingFor:'all' };
  /* 19 個台灣縣市中心（純資料，零 API）。城市字串可含「市/縣/區」。 */
  var TAIWAN_CITY_CENTERS = {
    '台北':[25.0330,121.5654], '新北':[25.0045,121.5360], '桃園':[24.9934,121.3009],
    '新竹':[24.8063,120.9716], '苗栗':[24.5590,120.8340], '台中':[24.1477,120.6736],
    '彰化':[24.0708,120.5286], '南投':[23.8700,120.8717], '雲林':[23.7800,120.4130],
    '嘉義':[23.4790,120.9630], '台南':[22.9900,120.2260], '高雄':[22.6273,120.3014],
    '屏東':[22.6719,120.4750], '宜蘭':[24.7494,121.7517], '花蓮':[23.9844,121.6015],
    '台東':[22.7587,120.3937], '澎湖':[23.5717,119.5700], '金門':[24.4167,118.3167],
    '連江':[26.1530,119.9150]
  };
  function cmNum(v, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    var n = Number(v);
    return isFinite(n) ? n : fallback;
  }
  function cmBool(v, fallback) {
    if (v === true || v === 1 || v === '1' || v === 'true') return true;
    if (v === false || v === 0 || v === '0' || v === 'false' || v === '') return false;
    return fallback;
  }
  function cmNormalizeFilters(f) {
    f = f || {};
    var out = {
      ageMin: cmNum(f.ageMin, FILTER_DEFAULTS.ageMin),
      ageMax: cmNum(f.ageMax, FILTER_DEFAULTS.ageMax),
      expandAge: cmBool(f.expandAge, FILTER_DEFAULTS.expandAge),
      maxDistKm: cmNum(f.maxDistKm, FILTER_DEFAULTS.maxDistKm),
      expandDist: cmBool(f.expandDist, FILTER_DEFAULTS.expandDist),
      lookingFor: (f.lookingFor === 'female' || f.lookingFor === 'male') ? f.lookingFor : 'all'
    };
    if (out.ageMin > out.ageMax) { var t = out.ageMin; out.ageMin = out.ageMax; out.ageMax = t; }
    return out;
  }
  function cmReadLegacyNumber(key) {
    try { var v = localStorage.getItem(key); return v === null ? null : Number(v); }
    catch (e) { return null; }
  }
  function cmReadLegacyBool(key) {
    try { var v = localStorage.getItem(key); return v === null ? null : (v === 'true' || v === '1'); }
    catch (e) { return null; }
  }
  function getFilters() {
    var raw = null, f = {};
    try { raw = localStorage.getItem(FILTER_KEY); if (raw) f = JSON.parse(raw) || {}; } catch (e) { f = {}; }
    if (!f || typeof f !== 'object') f = {};
    /* 舊鍵遷移：只補齊 cm_vn_filters 未出現的欄位；舊有值優先。 */
    if (f.ageMin === undefined && f.ageMax === undefined) {
      var lm = cmReadLegacyNumber('hubAgeMin'), lx = cmReadLegacyNumber('hubAgeMax');
      if (lm !== null) f.ageMin = lm;
      if (lx !== null) f.ageMax = lx;
    }
    if (f.maxDistKm === undefined) { var ld = cmReadLegacyNumber('hubMaxDist'); if (ld !== null) f.maxDistKm = ld; }
    if (f.expandAge === undefined) { var le = cmReadLegacyBool('hubAutoExpandAge'); if (le !== null) f.expandAge = le; }
    if (f.expandDist === undefined) { var ld2 = cmReadLegacyBool('hubAutoExpandDist'); if (ld2 !== null) f.expandDist = ld2; }
    if (f.lookingFor === undefined) {
      try { var llf = localStorage.getItem('hubLookingFor'); if (llf) f.lookingFor = llf; } catch (e) {}
    }
    return cmNormalizeFilters(f);
  }
  function setFilters(o) {
    var next = cmNormalizeFilters(Object.assign({}, getFilters(), o || {}));
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }
  function cmAgeOf(u) {
    if (!u) return null;
    if (u.age !== undefined && u.age !== null && u.age !== '') return Number(u.age);
    if (u.birth_year !== undefined && u.birth_year !== null && u.birth_year !== '') {
      return new Date().getFullYear() - Number(u.birth_year);
    }
    return null;
  }
  function cmCityCenter(name) {
    var s = String(name || '').trim();
    if (!s) return null;
    var keys = Object.keys(TAIWAN_CITY_CENTERS);
    for (var i = 0; i < keys.length; i++) {
      if (s.indexOf(keys[i]) !== -1) return TAIWAN_CITY_CENTERS[keys[i]];
    }
    return null;
  }
  function cmHaversineKm(a, b) {
    var R = 6371, toRad = function (d) { return d * Math.PI / 180; };
    var dLat = toRad(b[0] - a[0]), dLon = toRad(b[1] - a[1]);
    var lat1 = toRad(a[0]), lat2 = toRad(b[0]);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function cmDistanceKm(fromCity, toCity) {
      if (window.CMLocation && typeof window.CMLocation.isReady === 'function' && window.CMLocation.isReady()) {
        var me = window.CMLocation.currentFuzzy();
        var them = window.CMLocation.profileFuzzy({ city: toCity });
        if (me && them) return window.CMLocation.distanceKm(me, them);
      }
      var a = cmCityCenter(fromCity), b = cmCityCenter(toCity);
      if (!a || !b) return null;
      return cmHaversineKm(a, b);
    }
  function cmCurrentCity() {
    try { if (myProfile() && myProfile().city) return myProfile().city; } catch (e) {}
    try { var v = localStorage.getItem('cm_vn_city') || localStorage.getItem('cm_city'); if (v) return v; } catch (e) {}
    return '';
  }
  /* inRange 先列；expandAge/expandDist 只在對應條件被打開時，把超出條件者接到尾端。 */
  function applyFilterRules(list, f, userCity) {
    var rules = cmNormalizeFilters(f || {});
    var from = userCity || cmCurrentCity();
    var inRange = [], expanded = [];
    (list || []).forEach(function (u) {
      if (!u || !u.id) return;
      var age = cmAgeOf(u);
      var ageOk = age === null || (age >= rules.ageMin && age <= rules.ageMax);
      var genderOk = rules.lookingFor === 'all' || !u.gender || u.gender === rules.lookingFor;
      var d = cmDistanceKm(from, u.city);
      var distOk = d === null || d <= rules.maxDistKm;
      if (genderOk && ageOk && distOk) { inRange.push(u); return; }
      var ageBad = age !== null && !(age >= rules.ageMin && age <= rules.ageMax);
      var distBad = d !== null && d > rules.maxDistKm;
      var okAge = ageOk || (rules.expandAge && ageBad);
      var okDist = distOk || (rules.expandDist && distBad);
      if (genderOk && okAge && okDist) expanded.push(u);
    });
    /* 僅在「範圍內全部」已排完時才把超範圍者接到尾端；若 inRange 尚有，
       預設/開啟 expand 都不得提前把範圍外對象混進隊列。 */
    return (inRange.length === 0 && (rules.expandAge || rules.expandDist)) ? inRange.concat(expanded) : inRange;
  }
  window.CMFilter = {
    get: getFilters, set: setFilters, apply: applyFilterRules,
    age: cmAgeOf, distance: cmDistanceKm, city: cmCityCenter, defaults: FILTER_DEFAULTS
  };

  /* ======================= 1. 樣式 ======================= */
  var CSS = [
    /* 篩選條 */
    '.vn-filter{display:flex;gap:8px;overflow-x:auto;padding:2px 14px 10px;scrollbar-width:none;}',
    '.vn-filter::-webkit-scrollbar{display:none;}',
    '.vn-chip{flex:0 0 auto;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#cbd5e1;',
    '  border-radius:999px;padding:7px 13px;font-size:.76rem;font-weight:800;cursor:pointer;white-space:nowrap;font-family:inherit;transition:transform .12s;}',
    '.vn-chip:active{transform:scale(.94);}',
    '.vn-chip.on{background:var(--vnc,#f97316);border-color:transparent;color:#0b0c10;}',
    /* 卡片：外層透明化，內部改雙層堆疊以露出後卡 */
    '#swipeCard.swipe-card{overflow:hidden!important;background:#0b0c13!important;box-shadow:0 16px 40px rgba(0,0,0,.5)!important;}',
    '.vn-next{position:absolute;inset:0;z-index:0;transform:scale(.93) translateY(9px);filter:brightness(.5) saturate(.6);overflow:hidden;background:radial-gradient(120% 90% at 18% 8%, rgba(56,189,248,.22), transparent 62%), linear-gradient(145deg,#11141f,#07080d);}',
    '.vn-next img{width:100%;height:100%;object-fit:cover;display:block;opacity:0;transition:opacity .18s ease;}',
    '.vn-next img.is-ready{opacity:1;}',
    '.vn-cur{position:absolute;inset:0;z-index:3;will-change:transform;transform-origin:50% 92%;touch-action:none;cursor:grab;}',
    '.vn-cur.grab{cursor:grabbing;}',
    '.vn-cur>*{position:absolute;}',
    /* 圈層色左帶 */
    '.vn-band{position:absolute;left:0;top:0;bottom:0;width:4px;z-index:9;pointer-events:none;background:linear-gradient(180deg,var(--vnc,#f97316),transparent 90%);}',
    /* 貼紙 */
    '.vn-stamp{position:absolute;z-index:14;pointer-events:none;opacity:0;transform:scale(.72);transform-origin:center;',
    '  display:flex;align-items:center;justify-content:center;font-weight:900;border-radius:50%;}',
    '.vn-stamp.no{top:46px;right:20px;width:90px;height:90px;background:#fff;color:#111;border:5px solid #fff;font-size:2.9rem;box-shadow:0 12px 30px rgba(0,0,0,.55);}',
    '.vn-stamp.yes{top:46px;left:20px;width:90px;height:90px;background:#fff;color:#16a34a;border:5px solid #16a34a;font-size:2.9rem;box-shadow:0 12px 30px rgba(0,0,0,.55);}',
    '.vn-stamp.sup{top:50%;left:50%;margin:-58px 0 0 -58px;width:116px;height:116px;background:var(--vnc,#f97316);color:#fff;font-size:3rem;box-shadow:0 14px 36px rgba(0,0,0,.5);}',
    /* 人格切片區 */
    '.vn-slice{position:absolute;left:0;right:0;bottom:0;z-index:8;pointer-events:none;padding:76px 16px 18px;background:linear-gradient(transparent,rgba(0,0,0,.55) 40%,rgba(0,0,0,.92));}',
    '.vn-slice h2{font-size:1.72rem;font-weight:900;margin:0;display:flex;align-items:baseline;gap:8px;text-shadow:0 2px 10px rgba(0,0,0,.7);}',
    '.vn-slice h2 .age{font-size:1.2rem;font-weight:400;opacity:.9;}',
    '.vn-slice .ln{display:flex;align-items:center;gap:7px;margin-top:7px;font-size:.85rem;color:#e8edf5;text-shadow:0 1px 8px rgba(0,0,0,.85);}',
    '.vn-slice .sec{display:flex;align-items:center;gap:6px;margin-top:10px;font-size:.75rem;font-weight:800;color:#fff;opacity:.95;}',
    '.vn-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;}',
    '.vn-tags span{font-size:.71rem;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22);color:#fff;backdrop-filter:blur(6px);}',
    '.vn-pro{position:relative;margin-top:10px;padding:10px 12px;border-radius:13px;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.14);border-left:3px solid var(--vnc,#f97316);}',
    '.vn-pro .q{font-size:.67rem;font-weight:800;color:var(--vnc,#f97316);letter-spacing:.4px;}',
    '.vn-pro .a{font-size:.9rem;font-weight:700;margin-top:4px;line-height:1.45;}',
    '.vn-co{display:inline-flex;align-items:center;gap:6px;margin-top:9px;font-size:.72rem;font-weight:800;padding:6px 12px;border-radius:999px;background:linear-gradient(90deg,rgba(249,115,22,.34),transparent);border:1px solid rgba(249,115,22,.5);}',
    /* 常駐操作列（防呆鐵律）：★ 只在使用者「看得到卡片」時強制可見；
       空狀態時 app 會給 .act-row 加 .hidden，這裡絕不用 !important 蓋掉（否則會復活死鈕）。 */
    '#screenSwipe .act-row:not(.hidden){display:flex!important;visibility:visible!important;opacity:1!important;}',
    '.vn-btn{border:none;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;font-family:inherit;color:#fff;',
    '  box-shadow:0 10px 24px rgba(0,0,0,.45);transition:transform .14s cubic-bezier(.34,1.56,.64,1),box-shadow .14s;}',
    '.vn-btn:active{transform:scale(.92);}',
    '.vn-btn.bump{transform:scale(1.22);box-shadow:0 0 0 4px rgba(255,255,255,.9),0 14px 32px rgba(0,0,0,.6);}',
    '.vn-btn.undo{width:42px;height:42px;font-size:1rem;background:#3a2a12;color:#fbbf24;}',
    '.vn-btn.skip{width:54px;height:54px;font-size:1.45rem;background:#20242e;}',
    '.vn-btn.star{width:50px;height:50px;font-size:1.3rem;background:linear-gradient(135deg,#38bdf8,#2563eb);}',
    '.vn-btn.like{width:64px;height:64px;font-size:1.8rem;background:linear-gradient(135deg,#34d399,#059669);}',
    /* 檔案頁分區卡 */
    '.vn-mod{background:linear-gradient(160deg,rgba(30,32,42,.96),rgba(18,19,26,.98));border:1px solid rgba(255,255,255,.10);border-radius:17px;padding:14px 15px;margin-top:12px;}',
    '.vn-mod.hi{border-left:3px solid var(--vnc,#f97316);}',
    '.vn-mod h3{display:flex;align-items:center;gap:7px;font-size:.79rem;font-weight:800;margin:0;color:#e8edf5;}',
    '.vn-mod h3 .more{margin-left:auto;color:#6b7280;letter-spacing:1px;}',
    '.vn-mod .big{font-size:1.32rem;font-weight:800;margin-top:9px;line-height:1.35;}',
    '.vn-mod p{font-size:.9rem;line-height:1.6;color:#d7dde7;margin:8px 0 0;}',
    '.vn-row{display:flex;align-items:center;gap:9px;margin-top:9px;font-size:.87rem;color:#d7dde7;}',
    '.vn-reply{margin-top:11px;margin-left:auto;display:flex;align-items:center;gap:6px;font-size:.73rem;font-weight:800;width:max-content;',
    '  padding:6px 13px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#e8edf5;cursor:pointer;font-family:inherit;}',
    '.vn-reply:active{background:rgba(255,255,255,.16);}',
    '.vn-safe{display:flex;gap:10px;margin-top:14px;}',
    '.vn-safe button{flex:1;padding:13px 8px;border-radius:14px;border:1px solid rgba(239,68,68,.4);background:rgba(239,68,68,.1);',
    '  color:#fca5a5;font-weight:800;font-size:.83rem;cursor:pointer;font-family:inherit;}',
    '.vn-safe button.blk{border-color:rgba(148,163,184,.4);background:rgba(148,163,184,.1);color:#cbd5e1;}',
    '#profileDrawer .drawer-hero{position:relative;width:100%;aspect-ratio:3/4;height:auto;max-height:70dvh;border-radius:18px;overflow:hidden;touch-action:pan-y;}',
    '#profileDrawer .drawer-hero img{width:100%;height:100%;object-fit:cover;object-position:center 12% !important;}',
    '#profileDrawer .vn-sections{display:flex;flex-direction:column;gap:10px;}',
    '#profileDrawer .vn-sections .vn-mod{height:auto;min-height:0;padding:14px 16px;margin-top:0;}',
    '#profileDrawer .drawer-card,#profileDrawer #drawerBioCard{height:auto;min-height:0;padding:14px 16px;margin-top:0;}',
    /* ★ 檔案頁操作列改為「靜態流式置底」：app 原為 sticky+150px 底部內距，
       在上方塞入長分區卡後會「夾」在內容中間（腿間夾心），改為接在分區卡之後。 */
    '#profileDrawer .drawer-actions{position:static!important;margin-top:18px;background:none!important;padding:14px 0 4px!important;}',
    '#profileDrawer{padding-bottom:calc(30px + env(safe-area-inset-bottom,0px))!important;}',
    /* Match 祝賀頁 */
    '#cmVnMatch{position:fixed;inset:0;z-index:100080;display:none;align-items:center;justify-content:center;',
    '  background:rgba(6,8,14,.72);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);padding:22px;}',
    '#cmVnMatch.on{display:flex;}',
    '.vn-m-in{width:100%;max-width:400px;text-align:center;animation:vnPop .42s cubic-bezier(.34,1.3,.64,1);}',
    '@keyframes vnPop{from{transform:scale(.86);opacity:0}to{transform:scale(1);opacity:1}}',
    '.vn-m-in h2{font-size:2rem;font-weight:900;margin:0;background:linear-gradient(90deg,#f97316,#ec4899);-webkit-background-clip:text;background-clip:text;color:transparent;}',
    '.vn-avs{display:flex;align-items:center;justify-content:center;gap:-10px;margin:20px 0 14px;}',
    '.vn-avs img{width:104px;height:104px;border-radius:50%;object-fit:cover;border:3px solid rgba(255,255,255,.9);box-shadow:0 12px 32px rgba(0,0,0,.6);}',
    '.vn-avs img:first-child{transform:translateX(14px) rotate(-6deg);}',
    '.vn-avs img:last-child{transform:translateX(-14px) rotate(6deg);}',
    '.vn-m-circle{display:inline-flex;align-items:center;gap:7px;font-size:.82rem;font-weight:800;padding:8px 15px;border-radius:999px;',
    '  background:rgba(249,115,22,.16);border:1px solid rgba(249,115,22,.42);color:#fdba74;margin-bottom:18px;}',
    '.vn-m-ice{display:flex;flex-direction:column;gap:8px;margin-bottom:14px;}',
    '.vn-m-ice button{width:100%;padding:12px 14px;border-radius:13px;text-align:left;font-size:.85rem;font-weight:700;cursor:pointer;font-family:inherit;',
    '  background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#f1f5f9;line-height:1.45;}',
    '.vn-m-ice button:active{background:rgba(255,255,255,.16);}',
    '.vn-m-row{display:flex;gap:9px;margin-bottom:12px;}',
    '.vn-m-row input{flex:1;padding:13px 15px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font-size:.88rem;font-family:inherit;outline:none;}',
    '.vn-m-row button{width:50px;border-radius:50%;border:none;background:linear-gradient(135deg,#f97316,#ec4899);color:#fff;font-size:1.1rem;cursor:pointer;}',
    '.vn-m-go{width:100%;padding:14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:#e8edf5;font-weight:800;font-size:.92rem;cursor:pointer;font-family:inherit;}',
    /* 通用彈窗 */
    '#cmVnModal{position:fixed;inset:0;z-index:100085;display:none;align-items:center;justify-content:center;background:rgba(6,8,14,.72);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);padding:22px;}',
    '#cmVnModal.on{display:flex;}',
    '.vn-md-in{width:100%;max-width:380px;background:linear-gradient(160deg,#1e2029,#12141c);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:20px;}',
    '.vn-md-in h3{margin:0 0 14px;font-size:1.02rem;font-weight:800;}',
    '.vn-md-in .opt{display:block;width:100%;text-align:left;padding:12px 14px;margin-bottom:8px;border-radius:12px;cursor:pointer;font-family:inherit;',
    '  background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.13);color:#e8edf5;font-size:.87rem;font-weight:600;}',
    '.vn-md-in .opt:active{background:rgba(255,255,255,.14);}',
    '.vn-md-in .cancel{width:100%;padding:11px;margin-top:6px;border-radius:12px;cursor:pointer;font-family:inherit;background:transparent;border:1px solid rgba(255,255,255,.16);color:#9aa3b2;font-weight:700;}',
    /* Toast */
    '#cmVnToast{position:fixed;left:50%;bottom:96px;transform:translate(-50%,14px);z-index:100090;max-width:86vw;padding:11px 18px;border-radius:999px;',
    '  background:rgba(15,17,24,.96);border:1px solid rgba(255,255,255,.16);color:#f1f5f9;font-size:.82rem;font-weight:700;text-align:center;',
    '  opacity:0;pointer-events:none;transition:opacity .22s,transform .22s;}',
    '#cmVnToast.on{opacity:1;transform:translate(-50%,0);}',
    /* ===== 誰喜歡我（Likes You）===== */
    '.likes-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:10px;}',
    '.vn-like-card{position:relative;border-radius:14px;overflow:hidden;background:var(--card);border:1px solid rgba(255,255,255,.12);cursor:pointer;}',
    '.vn-like-card img{width:100%;aspect-ratio:3/4;object-fit:cover;display:block;}',
    '.vn-like-card .cap{position:absolute;left:0;right:0;bottom:0;padding:16px 9px 8px;background:linear-gradient(transparent,rgba(0,0,0,.9));}',
    '.vn-like-card .nm{font-size:.8rem;font-weight:800;color:#fff;}',
    '.vn-like-card .cc{font-size:.62rem;color:#cbd5e1;margin-top:2px;}',
    '.vn-like-card .badge{position:absolute;top:7px;right:7px;background:linear-gradient(135deg,#f97316,#ec4899);color:#fff;border-radius:999px;padding:3px 8px;font-size:.6rem;font-weight:800;}',
    '.vn-like-card .back{position:absolute;top:7px;left:7px;background:rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.3);color:#fff;border-radius:999px;padding:3px 9px;font-size:.62rem;font-weight:800;}',
    /* 新的配對橫排首位的「X 個讚」入口 */
    '.vn-likes-entry{border:1.5px dashed rgba(249,115,22,.6);background:linear-gradient(160deg,rgba(249,115,22,.16),rgba(236,72,153,.10));}',
    '.vn-likes-entry .n{font-size:1.5rem;font-weight:900;color:#fdba74;}',
    /* 房間頂部配對橫幅 */
    '.vn-match-banner{display:flex;align-items:center;justify-content:center;gap:6px;margin:0 0 6px;padding:9px 12px;border-radius:12px;',
    '  background:linear-gradient(135deg,rgba(16,185,129,.20),rgba(5,150,105,.10));border:1px solid rgba(16,185,129,.45);',
    '  color:#6ee7b7;font-size:.8rem;font-weight:800;text-align:center;}',
    '.vn-match-banner.hidden{display:none!important;}',
    /* 個人中心：相簿管理鈕 ＋ 篩選卡 */
    '.vn-photo-acts{position:absolute;left:0;right:0;bottom:0;display:flex;gap:4px;justify-content:center;padding:5px;background:linear-gradient(transparent,rgba(0,0,0,.85));}',
    '.vn-photo-acts button{border:none;border-radius:8px;padding:4px 8px;font-size:.66rem;font-weight:800;cursor:pointer;font-family:inherit;background:rgba(255,255,255,.16);color:#fff;}',
    '.vn-photo-acts button.main{background:rgba(249,115,22,.85);}',
    '.vn-photo-cell{position:relative;border-radius:12px;overflow:hidden;}',
    '.vn-filter-card select,.vn-filter-card input{width:100%;background:var(--card2,#1b1e27);border:1px solid rgba(255,255,255,.14);border-radius:10px;color:#fff;padding:9px 11px;font-size:.85rem;font-family:inherit;outline:none;margin-top:6px;}',
    '.vn-filter-card label{display:block;font-size:.7rem;font-weight:800;color:#9aa3b2;margin-top:10px;}',
    '.vn-filter-card .row2{display:flex;gap:8px;}',
    '.vn-filter-card .row2>div{flex:1;}'
  ].join('\n');
  var stEl = document.createElement('style'); stEl.id = 'cmVnextStyle'; stEl.textContent = CSS;
  document.head.appendChild(stEl);

  /* ======================= 2. 黑名單 / 檢舉（DB 優先，localStorage 後備） ======================= */
  var LS_BLOCK = 'cm_vn_blocks';
  var LS_REPORT = 'cm_vn_reports';
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var blocked = new Set(lsGet(LS_BLOCK));
  function isBlocked(id) { return blocked.has(String(id)); }

  /* ★ 2026-12-10：黑名單改為「雲端為主、localStorage 為離線後備」 */
  async function loadBlocksFromCloud() {
    var c = await sb(); if (!c || !me()) return;
    try {
      var r = await c.from('user_blocks').select('blocked_id').eq('owner_id', me().id);
      if (r && !r.error && r.data) {
        r.data.forEach(function (x) { if (x && x.blocked_id) blocked.add(String(x.blocked_id)); });
        lsSet(LS_BLOCK, Array.from(blocked));
      }
    } catch (e) {}
  }

  async function sb() { try { return sbClient; } catch (e) { return window.sbClient || null; } }

  async function backendBlock(id, on) {
    var c = await sb(); if (!c || !me()) return false;
    try {
      if (on) {
        var r = await c.from('user_blocks').insert({ owner_id: me().id, blocked_id: id });
        return !r.error;
      }
      var d = await c.from('user_blocks').delete().eq('owner_id', me().id).eq('blocked_id', id);
      return !d.error;
    } catch (e) { return false; }
  }
  async function backendReport(id, reason, detail) {
    var c = await sb(); if (!c || !me()) return false;
    try {
      var r = await c.from('user_reports').insert({ reporter_id: me().id, reported_id: id, reason: reason, detail: detail || null });
      return !r.error;
    } catch (e) { return false; }
  }

  /* ======================= 3. 圈層快速篩選條 ======================= */
  var activeCircle = 'ALL';
  var poolAll = [];
  window.__cmPoolAll = function () { return poolAll.slice(); };

  function buildFilter() {
    var host = document.getElementById('screenSwipe');
    if (!host) return;
    var bar = document.getElementById('vnFilter');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'vnFilter'; bar.className = 'vn-filter';
      var wrap = host.querySelector('.swipe-wrap');
      if (wrap) host.insertBefore(bar, wrap); else host.insertBefore(bar, host.firstChild);
    }
    var codes = [];
    poolAll.forEach(function (u) { if (u && u.home_circle && codes.indexOf(u.home_circle) < 0) codes.push(u.home_circle); });
    var mine = myProfile() && myProfile().home_circle;
    codes.sort(function (a, b) { if (a === mine) return -1; if (b === mine) return 1; return String(a).localeCompare(String(b)); });
    var html = '<button class="vn-chip ' + (activeCircle === 'ALL' ? 'on' : '') + '" data-c="ALL">🌐 全部圈層</button>';
    codes.forEach(function (c) {
      html += '<button class="vn-chip ' + (activeCircle === c ? 'on' : '') + '" data-c="' + X(c) + '">' + X(cName(c)) + '</button>';
    });
    bar.innerHTML = html;
    bar.style.setProperty('--vnc', activeCircle === 'ALL' ? '#f97316' : cColor(activeCircle));
    Array.prototype.forEach.call(bar.querySelectorAll('.vn-chip'), function (b) {
      b.onclick = function () { applyFilter(b.getAttribute('data-c')); };
    });
  }

  function applyFilter(code) {
    activeCircle = code || 'ALL';
    try {
      var list = poolAll.slice();
      if (activeCircle !== 'ALL') list = list.filter(function (u) { return u.home_circle === activeCircle; });
      swipeDeck = dedupeDeck(list);
      swipeIndex = 0; carouselIndex = 0;
      renderSwipeCard();
    } catch (e) {}
    var bar = document.getElementById('vnFilter');
    if (bar) bar.style.setProperty('--vnc', activeCircle === 'ALL' ? '#f97316' : cColor(activeCircle));
    Array.prototype.forEach.call(document.querySelectorAll('#vnFilter .vn-chip'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-c') === activeCircle);
    });
  }

  async function loadPool() {
    var c = await sb(); var u = me();
    if (!c || !u) { poolAll = []; return; }
    try {
      /* ★ 唯一真相：cm_vn_filters；全量抓取後由 applyFilterRules 做 age/distance/gender/expand。 */
      var f = getFilters();
      var q = c.from('users_profile').select('*').neq('id', u.id).limit(1000);
      var r = await q;
      poolAll = applyFilterRules(r.data || [], f, myProfile() && myProfile().city);
    } catch (e) { poolAll = []; }
    buildFilter();
    applyFilter(activeCircle);
  }
  /* 去重 + 排除黑名單（不依賴 app 的 dedupeDeck，避免黑名單被繞過） */
  function dedupeDeckNoBlock(list) {
    var meId = me() && me().id, seen = new Set(), out = [];
    (list || []).forEach(function (u) {
      if (!u || !u.id) return;
      if (meId && u.id === meId) return;
      if (seen.has(u.id)) return;
      if (isBlocked(u.id)) return;
      var matched = false; try { matched = matchedIds.has(u.id); } catch (e) {}
      if (matched) return;
      seen.add(u.id); out.push(u);
    });
    return out;
  }

  /* 包裝 loadSwipeDeck：先建池（含全圈層＋expand 尾端）→ 套用當前圈層。 */
  var _loadSwipeDeck = window.loadSwipeDeck;
  window.loadSwipeDeck = async function () {
    await loadPool();
    applyFilter(activeCircle);
  };

  /* ======================= 4. 6 張人格切片 ======================= */
  function sliceHTML(u, i) {
    var nm = u.nickname || '圈友';
    var age = u.age || u.birth_year ? (u.age || (new Date().getFullYear() - Number(u.birth_year))) : null;
    var head = '<h2>' + X(nm) + (age ? '<span class="age">' + X(age) + '</span>' : '') + '</h2>';
    var bio = u.bio || u.self_intro || u.introduction || '';
    var mine = (myProfile() && myProfile().home_circle) || null;
    var ci = u.home_circle || null;
    switch (i % 6) {
      case 0:
        return '<span class="vn-tags" style="margin:0 0 8px"><span>⚡ 最近活躍</span></span>' + head
          + '<div class="ln">' + vnDistanceText(u) + '</div>'
          + '<div class="ln">' + X(bio || '還沒寫自我介紹，先從打招呼開始吧！') + '</div>';
      case 1:
        return head
          + '<div class="ln">' + vnDistanceText(u) + '</div>'
          + '<div class="ln">💞 ' + X(u.looking_for || u.dating_expect || '認識新朋友') + '</div>'
          + (u.profession ? '<div class="ln">💼 ' + X(u.profession) + '</div>' : '');
      case 2: {
        var same = mine && ci && mine === ci;
        var s = head + '<div class="sec">🧭 共同生活圈層</div>';
        s += same
          ? '<div class="vn-co">' + X(cName(ci)) + ' · 你們同圈</div>'
          : '<div class="ln" style="margin-top:8px">對方所在：' + X(cName(ci)) + '</div>';
        if (same) s += '<div class="ln" style="opacity:.9">同圈的人最懂彼此的作息與節奏，這是最快的破冰起點。</div>';
        return s;
      }
      case 3: {
        var tags = [];
        if (u.zodiac) tags.push('♈ ' + u.zodiac);
        if (u.body_type) tags.push('🧍 ' + u.body_type);
        if (u.languages) tags.push('🗣️ ' + u.languages);
        if (u.education) tags.push('🎓 ' + u.education);
        if (u.profession) tags.push('💼 ' + u.profession);
        if (!tags.length) tags = ['☕ 咖啡', '🎧 音樂', '🚶 散步', '🍜 小吃'];
        return head + '<div class="sec">🎯 興趣標籤</div><div class="vn-tags">'
          + tags.map(function (t) { return '<span>' + X(t) + '</span>'; }).join('') + '</div>';
      }
      case 4: {
        var life = [];
        if (u.pets) life.push('🐾 ' + u.pets);
        if (u.fitness) life.push('🏃 ' + u.fitness);
        if (u.drinking) life.push('🍷 ' + u.drinking);
        if (u.smoking) life.push('🚬 ' + u.smoking);
        if (u.communication || u.communication_style) life.push('💬 ' + (u.communication || u.communication_style));
        if (!life.length) life = ['🌙 作息規律', '☕ 喜歡小店', '🚶 喜歡散步'];
        return head + '<div class="sec">📋 生活方式與習慣</div><div class="vn-tags">'
          + life.map(function (t) { return '<span>' + X(t) + '</span>'; }).join('') + '</div>';
      }
      default: {
        var q = '同在「' + cName(ci) + '」的你，最近一次讓你眼睛一亮的事是什麼？';
        var a = bio || '還沒想到怎麼寫，等你來問我。';
        return head + '<div class="vn-pro"><div class="q">💬 圈層破冰問答</div>'
          + '<div class="a">' + X(q) + '</div>'
          + '<div class="a" style="opacity:.85;font-weight:600;margin-top:6px">▸ ' + X(a) + '</div></div>';
      }
    }
  }

  /* ======================= 5. 卡片裝飾 + 拖曳 ======================= */
  var _renderSwipeCard = window.renderSwipeCard;

  /* .vn-next 底牌圖：預載後才顯示；失敗退頭像/隱藏，不留瀏覽器破圖 icon */
  function vnSetNextPhoto(img, u) {
    if (!img || !u) return;
    const np = photosOf(u);
    const url = np[0];
    if (!url) {
      img.removeAttribute('src');
      img.classList.remove('is-ready');
      img.style.opacity = '0';
      return;
    }
    if (img.dataset.vnPhoto === url && (img.classList.contains('is-ready') || img.dataset.vnFallback === 'avatar')) return;
    img.referrerpolicy = 'no-referrer';
    img.decoding = 'async';
    img.alt = '';
    img.dataset.vnPhoto = url;
    img.dataset.vnFallback = '0';
    img.classList.remove('is-ready', 'is-fallback');
    img.style.opacity = '0';
    img.removeAttribute('src');
    img.onerror = function () {
      if (img.dataset.vnFallback === 'avatar') {
        img.removeAttribute('src');
        img.style.opacity = '0';
        return;
      }
      img.dataset.vnFallback = 'avatar';
      img.src = avatarOf(u);
    };
    vnPreloadPhoto(url).then(function (ok) {
      if (img.dataset.vnPhoto !== url) return;
      if (ok) {
        img.src = url;
        img.classList.add('is-ready');
        img.style.opacity = '1';
      } else {
        img.dataset.vnFallback = 'avatar';
        img.src = avatarOf(u);
        img.classList.add('is-ready');
        img.style.opacity = '1';
      }
    });
  }

  function decorateCard() {
    var box = document.getElementById('swipeCard');
    if (!box || !deck().length || curIdx() >= deck().length) return;
    var u = deck()[curIdx()];
    if (!u) return;
    window.__cmCurrentProfile = u;
    window.__cmCurrentUid = u.id;
    var photos = photosOf(u);
    var ci = carouselIndex || 0; if (ci >= photos.length) ci = 0;

    /* 已有 .vn-cur → 只更新切片與後卡，避免重建造成閃爍 */
    var cur = box.querySelector('.vn-cur');
    if (!cur) {
      /* 把 app 原有的所有子節點整批搬進 .vn-cur */
      cur = document.createElement('div'); cur.className = 'vn-cur';
      while (box.firstChild) cur.appendChild(box.firstChild);
      var next = document.createElement('div'); next.className = 'vn-next';
      next.innerHTML = '<img alt="" referrerpolicy="no-referrer" decoding="async">';
      box.appendChild(next);
      box.appendChild(cur);
      var band = document.createElement('div'); band.className = 'vn-band'; cur.appendChild(band);
      ['no', 'yes', 'sup'].forEach(function (k) {
        var s = document.createElement('div');
        s.className = 'vn-stamp ' + k; s.id = 'vnStamp' + k;
        s.textContent = k === 'no' ? '✕' : (k === 'yes' ? '✓' : '★');
        cur.appendChild(s);
      });
    }
    /* 圈層色 */
    box.style.setProperty('--vnc', cColor(u.home_circle));
    cur.style.setProperty('--vnc', cColor(u.home_circle));

    /* 後卡露出一角 */
    var nx = deck()[curIdx() + 1];
    var nxImg = box.querySelector('.vn-next img');
    if (nxImg) {
      if (nx) { vnSetNextPhoto(nxImg, nx); }
      else { nxImg.removeAttribute('src'); nxImg.classList.remove('is-ready'); nxImg.style.opacity = '0'; }
    }

    /* 人格切片 */
    var ov = cur.querySelector('.overlay');
    if (!ov) { ov = document.createElement('div'); ov.className = 'vn-slice'; cur.appendChild(ov); }
    ov.className = 'vn-slice';
    ov.innerHTML = sliceHTML(u, ci);
    /* 進度條顏色（已看過 = 圈層色） */
    var segs = cur.querySelectorAll('.progress .seg');
    Array.prototype.forEach.call(segs, function (s, i) { s.style.background = i < ci ? cColor(u.home_circle) : (i === ci ? '#fff' : 'rgba(255,255,255,.35)'); });
  }

  window.renderSwipeCard = function () {
    var r = _renderSwipeCard ? _renderSwipeCard.apply(this, arguments) : undefined;
    try { decorateCard(); ensureActRow(); } catch (e) {}
    return r;
  };

  /* 觸發按鈕列的「手勢對應放大」 */
  function bumpBtn(cls, on) {
    var b = document.querySelector('#screenSwipe .vn-btn.' + cls);
    if (b) b.classList.toggle('bump', !!on);
  }

  var drag = null;
    var pendingDrag = null;
    var pointerFallback = null;

    function detachPointerFallback() {
      if (!pointerFallback) return;
      window.removeEventListener('pointermove', pointerFallback.winMove, { passive: true });
      window.removeEventListener('pointerup', pointerFallback.winUp, { passive: true });
      window.removeEventListener('pointercancel', pointerFallback.winUp, { passive: true });
      pointerFallback = null;
    }

    function attachPointerFallback(pid) {
      if (pointerFallback && pointerFallback.pid === pid) return;
      detachPointerFallback();
      var winMove = function (ev) {
        if (ev.pointerId !== pid) return;
        onMove(ev);
      };
      var winUp = function (ev) {
        if (ev.pointerId !== pid) return;
        window.removeEventListener('pointermove', winMove);
        window.removeEventListener('pointerup', winUp);
        window.removeEventListener('pointercancel', winUp);
        pointerFallback = null;
        onUp(ev);
      };
      window.addEventListener('pointermove', winMove, { passive: true });
      window.addEventListener('pointerup', winUp, { passive: true });
      window.addEventListener('pointercancel', winUp, { passive: true });
      pointerFallback = { pid: pid, winMove: winMove, winUp: winUp };
    }

    function onDown(e) {
      var cur = document.querySelector('#swipeCard .vn-cur');
      if (!cur || !deck().length || curIdx() >= deck().length) return;
      if (e.target && e.target.closest && e.target.closest('.expand-btn')) return;
      /* ★ Deferred Pointer Start：先記錄，不立即 setPointerCapture。
         只有 pointermove 超過 10px 才 promoted 並 capture；<=10px 放行原生 click。 */
      pendingDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: Date.now(),
        cur: cur,
        promoted: false
      };
    }

    function promoteDrag(pending, e) {
      if (pending.promoted) return;
      pending.promoted = true;
      drag = {
        x: pending.startX,
        y: pending.startY,
        dx: e.clientX - pending.startX,
        dy: e.clientY - pending.startY,
        moved: true,
        pid: pending.pointerId,
        cur: pending.cur,
        startTime: pending.startTime
      };
      pending.cur.classList.add('grab');
      try {
        pending.cur.setPointerCapture(e.pointerId);
      } catch (err) {
        /* 合成 PointerEvent / 部分手機瀏覽器可能擋捕獲失敗：改由 window 層補接，... */
        attachPointerFallback(e.pointerId);
      }
    }

    function applyDragMove(d, e) {
      d.dx = e.clientX - d.x;
      d.dy = e.clientY - d.y;
      if (!d.moved && (Math.abs(d.dx) > 10 || Math.abs(d.dy) > 10)) d.moved = true;
      if (!d.moved) return;
      var rot = Math.max(-15, Math.min(15, d.dx * 0.075));
      d.cur.style.transition = 'none';
      d.cur.style.transform = 'translate(' + d.dx + 'px,' + (d.dy * 0.35) + 'px) rotate(' + rot + 'deg)';
      var prog = d.dx / 130;
      var sNo = document.getElementById('vnStampno'), sYes = document.getElementById('vnStampyes'), sSup = document.getElementById('vnStampsup');
      if (d.dy < -70 && Math.abs(d.dx) < 60) {
        if (sSup) { sSup.style.opacity = Math.min(1, Math.abs(d.dy) / 200); sSup.style.transform = 'scale(' + (0.7 + Math.min(1, Math.abs(d.dy) / 260) * 0.45) + ')'; }
        if (sNo) sNo.style.opacity = 0; if (sYes) sYes.style.opacity = 0;
      } else {
        var a = Math.min(1, Math.abs(prog)), sc = 0.72 + a * 0.5;
        if (sNo) { sNo.style.opacity = prog < 0 ? a : 0; sNo.style.transform = 'scale(' + sc + ')'; }
        if (sYes) { sYes.style.opacity = prog > 0 ? a : 0; sYes.style.transform = 'scale(' + sc + ')'; }
        if (sSup) sSup.style.opacity = 0;
      }
      bumpBtn('skip', prog < -0.55); bumpBtn('like', prog > 0.55);
    }

    function onMove(e) {
      if (pendingDrag && pendingDrag.pointerId === e.pointerId && !pendingDrag.promoted) {
        var pdx = e.clientX - pendingDrag.startX;
        var pdy = e.clientY - pendingDrag.startY;
        if (Math.hypot(pdx, pdy) <= 10) return;
        promoteDrag(pendingDrag, e);
      }
      if (!drag || drag.pid !== e.pointerId) return;
      applyDragMove(drag, e);
    }

    function clearStamps() {
      ['no', 'yes', 'sup'].forEach(function (k) { var s = document.getElementById('vnStamp' + k); if (s) s.style.opacity = 0; });
      bumpBtn('skip', false); bumpBtn('like', false);
    }

    function onUp(e) {
      if (pendingDrag && (!drag || !pendingDrag.promoted)) {
        if (!drag || drag.pid === pendingDrag.pointerId) {
          pendingDrag = null;
          return;
        }
      }
      if (!drag) { pendingDrag = null; return; }
      if (e && e.pointerId != null && e.pointerId !== drag.pid) return;
      var d = drag; drag = null;
      pendingDrag = null;
      detachPointerFallback();
      d.cur.classList.remove('grab');
      if (!d.moved) return;
      /* ★ 300ms 幽靈點擊時間窗：必須在 onUp() 內設定 —— 因為此處已把 drag 設為 null，
         若改用另一個 pointerup 監聽（後註冊）會讀不到 drag.moved 而永遠不觸發（本輪實測抓到的 bug）。 */
      var cardEl = document.getElementById('swipeCard');
      if (cardEl) cardEl.__vnBlockUntil = Date.now() + 300;
      var fly = Math.abs(d.dx) > 112, up = d.dy < -130 && Math.abs(d.dx) < 70;
      if (fly || up) {
        var tx = up ? 0 : (d.dx > 0 ? 700 : -700), ty = up ? -900 : 90;
        var rot2 = up ? 0 : Math.max(-22, Math.min(22, d.dx * 0.12));
        d.cur.style.transition = 'transform .38s cubic-bezier(.22,.61,.36,1),opacity .38s';
        d.cur.style.transform = 'translate(' + tx + 'px,' + ty + 'px) rotate(' + rot2 + 'deg)';
        d.cur.style.opacity = '0';
        setTimeout(function () {
          d.cur.style.transition = ''; d.cur.style.transform = ''; d.cur.style.opacity = '';
          clearStamps();
          /* ★ 不在此處 vnRecord：likeCard/skipCard/starCard 本身已被包裝並記錄，重複記錄會讓 ↺ 需按兩次 */
          if (up) { starCard(); }
          else if (d.dx > 0) { likeCard(); }
          else { skipCard(); }
        }, 340);
      } else {
        d.cur.style.transition = 'transform .32s cubic-bezier(.34,1.56,.64,1)';
        d.cur.style.transform = '';
        clearStamps();
        setTimeout(function () { d.cur.style.transition = ''; }, 330);
      }
    }

    function onCancel(e) { onUp(e); }

    function bindDrag() {
      var box = document.getElementById('swipeCard');
      if (!box || box.__vnDrag) return;
      box.__vnDrag = true;
      box.addEventListener('pointerdown', onDown);
      box.addEventListener('pointermove', onMove);
      box.addEventListener('pointerup', onUp);
      box.addEventListener('pointercancel', onCancel);
      /* ★ 幽靈點擊抑制改為「300ms 時間窗鎖」（2026-12-10）：
         拖曳位移 >10px 放開後設 __vnBlockUntil，300ms 內攔截卡片內一切 click；
         時間到自動失效 → 不再像舊版「旗標式」那樣殘留、誤擋下一次正常輕點。 */
      box.addEventListener('click', function (e) {
        if (Date.now() < (box.__vnBlockUntil || 0)) { e.stopPropagation(); e.preventDefault(); }
      }, true);
      box.addEventListener('touchend', function (e) {
        if (Date.now() < (box.__vnBlockUntil || 0)) { e.stopPropagation(); }   /* 攔下 app 原生的 touchend 換圖手勢 */
      }, true);
      /* 註：300ms 時間窗在 onUp() 內設定（見該處註解），此處不再另掛 pointerup 監聽。 */
    }

  /* ======================= 6. 常駐操作列 + ↺ 復原 ======================= */
  /* ★★ 防呆鐵律的「正確」實作：有卡 → 常駐可見；空狀態（已滑完）→ 必須遵守 app 的 D-1，隱藏防死鈕。
     2026-12-10 真機回報：本函式原本無條件 row.classList.remove('hidden')，
     把 app 在空狀態加的 hidden 拔掉 → 「已滑完所有候選」底下又冒出 ❌⭐💚 死鈕。 */
  function deckEmpty() {
    try { return !deck().length || curIdx() >= deck().length; } catch (e) { return false; }
  }
  function ensureActRow() {
    var row = document.querySelector('#screenSwipe .act-row');
    if (!row) return;
    /* ★ 篩選條保險：只要卡片有渲染過就確保篩選條存在（不依賴 loadSwipeDeck 是否走過本外掛） */
    if (!document.getElementById('vnFilter')) { try { buildFilter(); } catch (e) {} }
    /* 空狀態：渲染彈性引導卡片，不讓用戶面對空白 */
    if (deckEmpty()) {
      row.classList.add('hidden');
      renderEmptyDeckGuidance();
      return;
    }
    row.classList.remove('hidden');
    var emptyGuidance = document.getElementById('vnEmptyGuidance');
    if (emptyGuidance) emptyGuidance.remove();
    if (!row.querySelector('.vn-btn.undo')) {
      var b = document.createElement('button');
      b.className = 'vn-btn undo'; b.title = '復原上一步'; b.textContent = '↺';
      b.onclick = function () { vnUndo(); };
      row.insertBefore(b, row.firstChild);
    }
    /* 統一改掛階層式樣式（保留原 onclick） */
    var map = { skip: 'skip', star: 'star', like: 'like' };
    Object.keys(map).forEach(function (k) {
      var el = row.querySelector('.circbtn.' + k);
      if (!el) return;
      el.classList.remove('circbtn'); el.classList.add('vn-btn', map[k]);
    });
  }

  /* 空牌堆彈性引導卡片。
     * ★ 2026-12-25：cold_start_icebreaker.js 是唯一負責畫面與按鈕的負責人，
     *   此處只保留掛鉤，不再 append 第二張 #vnEmptyGuidance，避免上下重複空畫面。 */
  function renderEmptyDeckGuidance() {
    return;
  }

  function clearRegionFilter() {
    var f = getFilters();
    f.city = '';
    setFilters(f);
    toast('已清除地區限制，正在重新載入候選池…');
    activeCircle = 'ALL';
    loadPool().then(function () { applyFilter('ALL'); });
  }

  var _hist = [];
  function vnRecord(type) {
    try { _hist.push({ type: type, u: deck()[curIdx()], idx: curIdx() }); } catch (e) {}
    if (_hist.length > 20) _hist.shift();
    var b = document.querySelector('#screenSwipe .vn-btn.undo');
    if (b) b.classList.remove('bump');
  }
  async function vnUndo() {
    var h = _hist.pop();
    if (!h || !h.u) { toast('沒有可復原的動作了'); return; }
    try {
      if (h.type !== 'skip') {
        try { matchedIds.delete(h.u.id); } catch (e) {}
        if (h.type === 'like' || h.type === 'star') {
          var c = await sb();
          if (c && me()) {
            var a = me().id, b2 = h.u.id, sa = [a, b2].sort();
            try { await c.from('matches_and_meets').delete().eq('user_a', sa[0]).eq('user_b', sa[1]); } catch (e) {}
          }
        }
      }
      var list = deck().slice();
      if (!list.some(function (x) { return x.id === h.u.id; })) list.splice(Math.min(h.idx, list.length), 0, h.u);
      swipeDeck = list; swipeIndex = Math.min(h.idx, list.length - 1); carouselIndex = 0;
      renderSwipeCard();
      try { await renderChatList(); } catch (e) {}
      toast('已復原：' + (h.u.nickname || '這位圈友'));
    } catch (e) { toast('復原失敗'); }
  }

  /* 記錄 skip / like / star（包裝，不覆寫） */
  var _skip = window.skipCard, _like = window.likeCard, _star = window.starCard;
  window.skipCard = function () { vnRecord('skip'); return _skip ? _skip.apply(this, arguments) : undefined; };
  window.likeCard = async function () {
    var u = (arguments[0] && arguments[0].id) ? arguments[0] : (deck()[curIdx()] || null);
    vnRecord('like');
    var r = _like ? await _like.apply(this, arguments) : undefined;
    if (u) { vnLogLike(u, 'like'); vnShowMatch(u); }
    return r;
  };
  /* ★★ 2026-12-10 修復「祝賀頁『繼續滑卡 →』誤跳聊天室」：
     app 的 starCard()（index.html:675）結尾會自作主張 openChatRoom()，
     導致使用者「先被丟進聊天室、才看到祝賀頁」，一按繼續滑卡就發現人已在房內。
     修法：呼叫 _star() 期間，暫時把 openChatRoom 換成 no-op 攔截器；
     等使用者在祝賀頁選擇「破冰語」或送出訊息時，才真正進房。 */
  window.starCard = async function () {
    var u = (arguments[0] && arguments[0].id) ? arguments[0] : (deck()[curIdx()] || null);
    vnRecord('star');
    var _oc = window.openChatRoom;
    var sup = { room: null, invited: false };
    window.openChatRoom = function (id, nm) { sup.room = { id: id, name: nm }; return Promise.resolve(); };
    var r;
    try { r = _star ? await _star.apply(this, arguments) : undefined; }
    finally { window.openChatRoom = _oc; }
    if (u) { vnLogLike(u, 'super'); vnShowMatch(u, true, sup.invited); }
    return r;
  };

  /* ── 滑卡時同步寫入雲端 swipe_likes（供「💎 誰喜歡我」使用）── */
  function vnLogLike(u, action) {
    try {
      var c = window.sbClient, m = me();
      if (!c || !m || !u || !u.id) return;
      c.from('swipe_likes').insert({ from_user: m.id, to_user: u.id, action: action || 'like' })
        .then(function () {}, function () {});
    } catch (e) {}
  }

  /* 抑制 app 內建的配對 alert（改用祝賀頁） */
  var _alert = window.alert;
  window.alert = function (msg) {
    var s = String(msg == null ? '' : msg);
    if (s.indexOf('配對成功') !== -1 || s.indexOf('已與') !== -1) { return undefined; }
    return _alert ? _alert.apply(this, arguments) : undefined;
  };

  /* ======================= 7. It's a Match! 祝賀頁 ======================= */
  function icebreakers(u) {
    var c = cName(u.home_circle);
    return [
      '嗨 ' + (u.nickname || '') + '！同樣在「' + c + '」的我們，最近有遇到什麼讓你眼睛一亮的事嗎？',
      '看到你也在「' + c + '」，先交換一下口袋名單如何？你最推的一個地方是？',
      '同圈的你好 👋 想問你平常週末都怎麼安排？有沒有推薦的同好活動？'
    ];
  }
  function vnShowMatch(u, isStar, autoInvite) {
    var host = document.getElementById('cmVnMatch');
    if (!host) {
      host = document.createElement('div'); host.id = 'cmVnMatch';
      host.innerHTML = '<div class="vn-m-in"></div>';
      document.body.appendChild(host);
    }
    var mineAv = (myProfile() && (myProfile().avatar_url || (photosOf(myProfile())[0]))) || 'https://api.dicebear.com/7.x/notionists/svg?seed=me';
    var ci = u.home_circle || (myProfile() && myProfile().home_circle);
    var same = myProfile() && myProfile().home_circle && u.home_circle && myProfile().home_circle === u.home_circle;
    var inner = host.querySelector('.vn-m-in');
    inner.innerHTML =
      '<h2>' + (isStar ? '⭐ 超級喜歡 × 配對成功！' : "It's a Match!") + '</h2>'
      + '<div class="vn-avs"><img src="' + X(mineAv) + '" alt="我"><img src="' + X(photosOf(u)[0]) + '" alt="' + X(u.nickname || '') + '"></div>'
      + '<div class="vn-m-circle">🧭 ' + (same ? '你們同在「' + X(cName(ci)) + '」— 同頻的開始' : '共同圈層起點：' + X(cName(ci))) + '</div>'
      + '<div class="vn-m-ice">' + icebreakers(u).map(function (t, i) {
        return '<button data-ice="' + i + '">💬 ' + X(t) + '</button>';
      }).join('') + '</div>'
      + '<div class="vn-m-row"><input id="vnMatchInput" placeholder="或直接輸入你想說的第一句話…"><button id="vnMatchSend">➤</button></div>'
      + '<button class="vn-m-go" id="vnMatchGo">繼續滑卡 →</button>';
    /* 事件 */
    Array.prototype.forEach.call(inner.querySelectorAll('[data-ice]'), function (b) {
      b.onclick = function () { vnCloseMatch(); vnOpenChatWith(u, icebreakers(u)[Number(b.getAttribute('data-ice'))], autoInvite); };
    });
    var send = function () {
      var v = (document.getElementById('vnMatchInput') || {}).value || '';
      if (!v.trim()) { toast('先寫一句話吧'); return; }
      vnCloseMatch(); vnOpenChatWith(u, v.trim(), autoInvite);
    };
    inner.querySelector('#vnMatchSend').onclick = send;
    inner.querySelector('#vnMatchInput').addEventListener('keypress', function (e) { if (e.key === 'Enter') send(); });
    inner.querySelector('#vnMatchGo').onclick = vnCloseMatch;
    host.classList.add('on');
    host.onclick = function (e) { if (e.target === host) vnCloseMatch(); };
  }
  function vnCloseMatch() { var h = document.getElementById('cmVnMatch'); if (h) h.classList.remove('on'); }

  /* ★ 房間頂部配對提示橫幅：`✨ 你已與 <暱稱> 配對 · 剛剛` */
  function vnSetMatchBanner(name) {
    try {
      var b = document.getElementById('vnMatchBanner');
      if (!b) return;
      if (!name) { b.classList.add('hidden'); return; }
      b.textContent = '✨ 你已與 ' + name + ' 配對 · 剛剛';
      b.classList.remove('hidden');
    } catch (e) {}
  }
  /* 包裝 openChatRoom：進房即顯示配對橫幅（並套用真實配對時間） */
  var _openChatRoom = window.openChatRoom;
  if (_openChatRoom) {
    window.openChatRoom = async function (id, name) {
      var r = await _openChatRoom.apply(this, arguments);
      try {
        var nm = name || (matchedProfiles && matchedProfiles[id] && matchedProfiles[id].nickname) || '圈友';
        vnSetMatchBanner(nm);
        /* 若有配對時間就換成相對時間 */
        var c = await sb();
        if (c && me() && id) {
          var q = await c.from('matches_and_meets').select('created_at')
            .or('and(user_a.eq.' + me().id + ',user_b.eq.' + id + '),and(user_a.eq.' + id + ',user_b.eq.' + me().id + ')')
            .limit(1);
          var row = (q && q.data && q.data[0]) || null;
          if (row && row.created_at) {
            var mins = Math.max(0, Math.round((Date.now() - new Date(row.created_at).getTime()) / 60000));
            var txt = mins < 1 ? '剛剛' : (mins < 60 ? mins + ' 分鐘前' : Math.round(mins / 60) + ' 小時前');
            var b = document.getElementById('vnMatchBanner');
            if (b && !b.classList.contains('hidden')) b.textContent = '✨ 你已與 ' + nm + ' 配對 · ' + txt;
          }
        }
      } catch (e) {}
      return r;
    };
  }

  async function vnOpenChatWith(u, text, autoInvite) {
    try {
      /* ★ 先刷新配對清單，確保 matchIdByPartner 已建立 → openChatRoom 才能設好 activeMatchId
         （否則使用者進房後按「📅 見面護照邀約」會拿到 alert『請先進入聊天室』） */
      try { await renderChatList(); } catch (e) {}
      if (typeof openChatRoom === 'function') await openChatRoom(u.id, u.nickname);
      /* ★ 真正送出訊息；若為超級喜歡配對且帶 autoInvite，才補送見面邀請 */
      setTimeout(async function () {
        var inp = document.getElementById('chatInput');
        if (inp && text) {
                  inp.value = text;
                  try { inp.dataset.cmAuto = '1'; } catch (e) {}
                  try { if (typeof sendMessage === 'function') { await sendMessage(); } else { inp.focus(); } }
                  catch (e) { try { inp.focus(); } catch (x) {} }
                  finally { try { delete inp.dataset.cmAuto; } catch (e2) {} }
                } else if (text) {
          toast('已複製開場白，配對後即可送出');
          try { navigator.clipboard.writeText(text); } catch (e) {}
        }
        if (autoInvite) {
          // sendMeetInvite 已移除，保留佔位邏輯
        }
      }, 480);
    } catch (e) { toast('開啟聊天室失敗'); }
  }

  /* ======================= 8. 檔案頁分區卡 + ↩ 回覆 + 安全操作區 ======================= */
  var _renderDrawer = window.renderDrawer;
  var replyTopic = {};
  function buildSections(u) {
    var bio = u.bio || u.self_intro || u.introduction || '這個會員還沒寫自我介紹，來主動打招呼吧！';
    var ci = u.home_circle;
    var mine = myProfile() && myProfile().home_circle;
    var same = mine && ci && mine === ci;
    var tags = [];
    if (u.zodiac) tags.push('♈ ' + u.zodiac);
    if (u.body_type) tags.push('🧍 ' + u.body_type);
    if (u.languages) tags.push('🗣️ ' + u.languages);
    if (u.education) tags.push('🎓 ' + u.education);
    if (u.profession) tags.push('💼 ' + u.profession);
    var life = [];
    if (u.pets) life.push('🐾 ' + u.pets);
    if (u.fitness) life.push('🏃 ' + u.fitness);
    if (u.drinking) life.push('🍷 ' + u.drinking);
    if (u.smoking) life.push('🚬 ' + u.smoking);
    var q = '同在「' + cName(ci) + '」的你，最近一次讓你眼睛一亮的事是什麼？';
    var html = '';
    html += '<div class="vn-mod drawer-card"><h3>❝ 關於我<span class="more">…</span></h3><p>' + X(bio) + '</p>'
      + '<button class="vn-reply" data-topic="' + X('你的自我介紹讓我印象深刻，想多認識你一點！') + '">↩ 回覆</button></div>';
    html += '<div class="vn-mod drawer-card"><h3>ℹ️ 基本資料<span class="more">…</span></h3>'
      + '<div class="vn-row">' + vnDistanceText(u) + '</div>'
      + (u.profession ? '<div class="vn-row">💼 ' + X(u.profession) + '</div>' : '')
      + (u.birth_year ? '<div class="vn-row">🎂 ' + X(new Date().getFullYear() - Number(u.birth_year)) + ' 歲</div>' : '')
      + '<button class="vn-reply" data-topic="' + X('想多了解你的日常～你都住在哪一區呢？') + '">↩ 回覆</button></div>';
    html += '<div class="vn-mod drawer-card"><h3>🎯 興趣標籤<span class="more">…</span></h3><div class="vn-tags" style="filter:none">'
      + (tags.length ? tags.map(function (t) { return '<span>' + X(t) + '</span>'; }).join('') : '<span>☕ 咖啡</span><span>🎧 音樂</span>')
      + '</div><button class="vn-reply" data-topic="' + X('看到你的興趣標籤，我們好像有共同喜好，想聊聊！') + '">↩ 回覆</button></div>';
    html += '<div class="vn-mod drawer-card"><h3>📋 生活方式<span class="more">…</span></h3><div class="vn-tags" style="filter:none">'
      + (life.length ? life.map(function (t) { return '<span>' + X(t) + '</span>'; }).join('') : '<span>🌙 作息規律</span><span>🚶 喜歡散步</span>')
      + '</div><button class="vn-reply" data-topic="' + X('你們的作息好像很接近，想問你平常都幾點睡？') + '">↩ 回覆</button></div>';
    html += '<div class="vn-mod hi drawer-card"><h3>🧭 共同生活圈層<span class="more">…</span></h3>'
      + '<div class="big">' + X(cName(ci)) + '</div>'
      + '<p>' + (same ? '你們同在這個圈層 — 這是 Tinder／Bumble 沒有的破冰素材：作息相近、更容易聊得起來。'
        : '對方在「' + X(cName(ci)) + '」，也是認識不同生活節奏的好機會。') + '</p>'
      + '<button class="vn-reply" data-topic="' + X('我也在「' + cName(ci) + '」！想請教你平常同圈都在做些什麼？') + '">↩ 回覆圈層</button></div>';
    html += '<div class="vn-mod drawer-card"><h3>💬 圈層破冰問答<span class="more">…</span></h3><div class="big">' + X(q) + '</div>'
      + '<button class="vn-reply" data-topic="' + X(q) + '">💬 小紙條</button></div>';
    html += '<div class="vn-safe">'
      + '<button id="vnReportBtn">🚩 檢舉不當行為</button>'
      + '<button id="vnBlockBtn" class="blk">🚫 封鎖此用戶</button></div>';
    html += '<div style="text-align:center;color:#6b7280;font-size:.7rem;margin-top:12px;line-height:1.6">'
      + '純面交、零金流。任何要求先匯款、投資穩賺、假賣貨便的都是詐騙，請立即檢舉。</div>'
    return html;
  }

  window.renderDrawer = function () {
    var r = _renderDrawer ? _renderDrawer.apply(this, arguments) : undefined;
    try {
      var u = null; try { u = drawerUser; } catch (e) {}
      if (!u) return r;
      /* ★ 保留 app 原有 .mod（僅隱藏，絕不刪除）：#drawerSeek/#drawerBio/#drawerEssentials 住在其中，
         刪掉會讓 app 的 renderDrawer() 二次呼叫時找不到節點而 TypeError 崩潰。 */
      var d = document.getElementById('profileDrawer');
      if (!d) return r;
      Array.prototype.forEach.call(d.querySelectorAll('.mod'), function (m) { m.style.display = 'none'; });
      var old = d.querySelector('.vn-sections');
      if (old) old.remove();
      var host = document.createElement('div');
      host.className = 'vn-sections';
      host.innerHTML = buildSections(u);
      host.style.setProperty('--vnc', cColor(u.home_circle));
      var acts = d.querySelector('.drawer-actions');
      if (acts) d.insertBefore(host, acts); else d.appendChild(host);
      /* ↩ 回覆 */
      Array.prototype.forEach.call(host.querySelectorAll('.vn-reply'), function (b) {
        b.onclick = function () { vnReply(u, b.getAttribute('data-topic') || ''); };
      });
      var rb = host.querySelector('#vnReportBtn'); if (rb) rb.onclick = function () { vnReport(u); };
      var bb = host.querySelector('#vnBlockBtn'); if (bb) bb.onclick = function () { vnBlock(u); };
    } catch (e) {}
    return r;
  };

  async function vnReply(u, topic) {
    vnCloseMatch();
    closeProfileDrawer();
    var isMatched = false; try { isMatched = matchedIds.has(u.id); } catch (e) {}
    if (isMatched) {
      await vnOpenChatWith(u, topic);
    } else {
      try { navigator.clipboard.writeText(topic); } catch (e) {}
      toast('已複製開場白：先按 💚 喜歡，配對後就能直接送出');
      window.__vnPendingOpener = { id: u.id, text: topic };
    }
  }

  /* 檢舉彈窗 */
  function vnModal(title, options, onPick) {
    var host = document.getElementById('cmVnModal');
    if (!host) {
      host = document.createElement('div'); host.id = 'cmVnModal';
      document.body.appendChild(host);
    }
    host.innerHTML = '<div class="vn-md-in"><h3>' + X(title) + '</h3>'
      + options.map(function (o, i) { return '<button class="opt" data-i="' + i + '">' + X(o) + '</button>'; }).join('')
      + '<button class="cancel">取消</button></div>';
    Array.prototype.forEach.call(host.querySelectorAll('.opt'), function (b) {
      b.onclick = function () { host.classList.remove('on'); onPick(Number(b.getAttribute('data-i'))); };
    });
    host.querySelector('.cancel').onclick = function () { host.classList.remove('on'); };
    host.onclick = function (e) { if (e.target === host) host.classList.remove('on'); };
    host.classList.add('on');
  }
  function vnReport(u) {
    var reasons = ['詐騙推銷 / 要求先匯款', '假照片 / 冒用他人身分', '言語騷擾 / 不當內容', '其他不當行為'];
    vnModal('🚩 檢舉「' + (u.nickname || '這位用戶') + '」', reasons, async function (i) {
      var list = lsGet(LS_REPORT);
      list.push({ id: u.id, nickname: u.nickname, reason: reasons[i], at: new Date().toISOString() });
      lsSet(LS_REPORT, list);
      /* ★ 2026-12-10：雲端為主，localStorage 僅後備 */
      var ok = await backendReport(u.id, reasons[i], null);
      toast(ok ? '✅ 已送出檢舉至雲端風控，感謝你讓社群更安全' : '⚠️ 雲端寫入失敗，已暫存本機稍後同步');
    });
  }
  function vnBlock(u) {
    vnModal('🚫 封鎖「' + (u.nickname || '這位用戶') + '」？', ['確定封鎖（將從滑卡與聊天永久隱藏）'], async function () {
      blocked.add(String(u.id)); lsSet(LS_BLOCK, Array.from(blocked));
      var ok = await backendBlock(u.id, true);
      try { matchedIds.delete(u.id); } catch (e) {}
      try { swipeDeck = deck().filter(function (x) { return x.id !== u.id; }); } catch (e) {}
      closeProfileDrawer();
      try { renderSwipeCard(); await renderChatList(); } catch (e) {}
      toast(ok ? '🚫 已封鎖（雲端同步）將不再出現' : '🚫 已封鎖（本機）將不再出現');
    });
  }

  /* 黑名單過濾：包裝 renderChatList（隱藏被封鎖者）+ dedupeDeck */
  var _renderChatList = window.renderChatList;
  if (_renderChatList) {
    window.renderChatList = async function () {
      var r = await _renderChatList.apply(this, arguments);
      try {
        Array.prototype.forEach.call(document.querySelectorAll('#messagesList .msg-row'), function (row) {
          var pid = row.getAttribute('data-partner-id');
          if (pid && isBlocked(pid)) row.remove();
        });
      } catch (e) {}
      return r;
    };
  }
  var _dedupeDeck = window.dedupeDeck;
  if (_dedupeDeck) {
    window.dedupeDeck = function (list) {
      var out = _dedupeDeck.apply(this, arguments) || [];
      return out.filter(function (u) { return u && !isBlocked(u.id); });
    };
  }

  /* ======================= 9. 💎 誰喜歡我（Likes You） ======================= */
  var likesCache = [];

  async function vnFetchLikes() {
    var c = await sb(), m = me();
    if (!c || !m) return [];
    try {
      var r = await c.from('swipe_likes').select('from_user,action,created_at')
        .eq('to_user', m.id).order('created_at', { ascending: false }).limit(300);
      var rows = (r && r.data) || [];
      var picks = [], seen = {};
      rows.forEach(function (x) {
        var f = x.from_user; if (!f || f === m.id) return;
        try { if (matchedIds.has(f)) return; } catch (e) {}   /* 已配對 → 不算「誰喜歡我」 */
        if (isBlocked(f)) return;
        if (seen[f]) return; seen[f] = 1;
        picks.push({ id: f, action: x.action, at: x.created_at });
      });
      if (!picks.length) { likesCache = []; return []; }
      var q = await c.from('users_profile').select('*').in('id', picks.map(function (x) { return x.id; }));
      var byId = {}; ((q && q.data) || []).forEach(function (p) { byId[p.id] = p; });
      likesCache = picks.map(function (x) {
        return { profile: byId[x.id] || { id: x.id, nickname: '圈友' }, action: x.action, at: x.at };
      });
      return likesCache;
    } catch (e) { likesCache = []; return []; }
  }

  async function vnRefreshLikesBadge() {
    var list = await vnFetchLikes();
    try { setLikesBadge(list.length); } catch (e) {}
    return list.length;
  }

  window.__vnRenderLikes = async function () {
    var grid = document.getElementById('likesGrid');
    var empty = document.getElementById('likesEmpty');
    var sub = document.getElementById('likesSub');
    if (!grid) return;
    var list = await vnFetchLikes();
    try { setLikesBadge(list.length); } catch (e) {}
    if (sub) sub.textContent = list.length ? ('共 ' + list.length + ' 位圈友喜歡你，回讚即可配對') : '對我按過喜歡、但還沒配對的圈友';
    if (!list.length) {
      grid.innerHTML = '';
      if (empty) empty.classList.remove('hidden');
      return;
    }
    if (empty) empty.classList.add('hidden');
    grid.innerHTML = list.map(function (L) {
      var p = L.profile, ph = photosOf(p)[0];
      return '<div class="vn-like-card" data-uid="' + X(p.id) + '">'
        + '<img src="' + X(ph) + '" alt="' + X(p.nickname) + '">'
        + (L.action === 'super' ? '<div class="badge">⭐ 超級喜歡</div>' : '<div class="badge">💚 喜歡</div>')
        + '<div class="back">↩ 回讚</div>'
        + '<div class="cap"><div class="nm">' + X(p.nickname || '圈友') + '</div>'
        + '<div class="cc">' + X(cName(p.home_circle)) + '</div></div></div>';
    }).join('');
    Array.prototype.forEach.call(grid.querySelectorAll('.vn-like-card'), function (card) {
      card.onclick = function () { vnLikeBack(card.getAttribute('data-uid')); };
    });
  };

  /* 一鍵回讚 → 建立配對 → 綠色通知橫幅 ＋ 更新聊天紅點 */
  async function vnLikeBack(uid) {
    var c = await sb(), m = me();
    if (!c || !m || !uid) return;
    try {
      var pair = [m.id, uid].sort();
      var ex = await c.from('matches_and_meets').select('match_id').eq('user_a', pair[0]).eq('user_b', pair[1]).maybeSingle();
      if (!ex || !ex.data) {
        var ins = await c.from('matches_and_meets').insert({ user_a: pair[0], user_b: pair[1] });
        if (ins && ins.error) { toast('回讚失敗：' + ins.error.message); return; }
      }
      try { matchedIds.add(uid); matchedAtByPartner[uid]=new Date().toISOString(); } catch (e) {}
      var p = null;
      try { p = likesCache.filter(function (x) { return x.profile.id === uid; })[0]; } catch (e) {}
      if (p && p.profile) { try { matchedProfiles[uid] = p.profile; } catch (e) {} }
      vnLogLike({ id: uid }, 'like');
      toast('🎉 配對成功！已加入你的聊天列表');
      await renderChatList();
      window.__vnRenderLikes();
    } catch (e) { toast('回讚失敗'); }
  }

  /* 進房時的配對橫幅：openChatRoom 已於上方包裝；此處僅在關房時清除 */
  var _closeChatRoom = window.closeChatRoom;
  if (_closeChatRoom) {
    window.closeChatRoom = function () {
      try { vnSetMatchBanner(null); } catch (e) {}
      return _closeChatRoom.apply(this, arguments);
    };
  }

  /* 「X 個讚」入口：注入「💕 新的配對」橫排首位 */
  var _renderChatListBefore = window.renderChatList;
  if (_renderChatListBefore) {
    window.renderChatList = async function () {
      var r = await _renderChatListBefore.apply(this, arguments);
      try {
        /* 補：黑名單的 new-card 過濾（msg-row 已由上一層處理） */
        Array.prototype.forEach.call(document.querySelectorAll('#newMatchesRow .new-card[data-partner-id]'), function (el) {
          if (isBlocked(el.getAttribute('data-partner-id'))) el.remove();
        });
        var nr = document.getElementById('newMatchesRow');
        var nw = document.getElementById('newMatchesWrap');
        if (nr && nw) {
          var n = await vnRefreshLikesBadge();
          var e = document.getElementById('vnLikesEntry');
          if (n > 0) {
            nw.classList.remove('hidden');
            if (!e) {
              e = document.createElement('div');
              e.id = 'vnLikesEntry'; e.className = 'new-card vn-likes-entry';
              e.onclick = function () { try { switchSection('likes'); } catch (x) {} };
              nr.insertBefore(e, nr.firstChild);
            }
            e.innerHTML = '<div class="n">' + n + '</div><p>個讚 💎</p>';
          } else if (e) { e.remove(); }
        }
      } catch (e) {}
      return r;
    };
  }

  /* ======================= 10. 👤 個人中心：相簿管理 ＋ 篩選器 ======================= */
  /* 單一真相已在 0.5 定義；此處保留舊名稱對應，避免舊卡片/外部呼叫斷。 */
  var FILTER_KEY = 'cm_vn_filters';
  /* 版本／舊介面：getFilters/setFilters 已在上方定義，避免覆蓋造成遞迴。 */

  /* 相簿管理：已停用（由 index.html 原生 1+5 網格 + 全屏預覽 + 底部抽屜取代）。
   注意：舊版本此處用 return 早於 IIFE 結束，會讓 boot() 永遠不執行、拖曳根本未綁定；
   故整段 disabled wrapper 移除，不再提前 return。 */

  async function vnPatchGallery(next) {
    var c = await sb(), m = me();
    if (!c || !m) { toast('未登入'); return false; }
    try {
      var r = await c.from('users_profile').update({ photo_gallery: next, avatar_url: next[0] || null }).eq('id', m.id);
      if (r && r.error) { toast('更新失敗：' + r.error.message); return false; }
      try { galleryPhotos = next; } catch (e) {}
      try { if (currentProfile) { currentProfile.photo_gallery = next; currentProfile.avatar_url = next[0] || null; } } catch (e) {}
      try { renderGallery(); } catch (e) {}
      return true;
    } catch (e) { toast('更新失敗'); return false; }
  }
  async function vnSetMainPhoto(i) {
    var arr = (typeof galleryPhotos !== 'undefined' && Array.isArray(galleryPhotos)) ? galleryPhotos.slice() : [];
    if (i <= 0 || i >= arr.length) return;
    var pick = arr.splice(i, 1)[0]; arr.unshift(pick);
    if (await vnPatchGallery(arr)) toast('已設為主頭像');
  }
  async function vnDeletePhoto(i) {
    var arr = (typeof galleryPhotos !== 'undefined' && Array.isArray(galleryPhotos)) ? galleryPhotos.slice() : [];
    if (i < 0 || i >= arr.length) return;
    if (arr.length <= 1) { toast('至少需保留 1 張照片'); return; }
    arr.splice(i, 1);
    if (await vnPatchGallery(arr)) toast('已刪除該照片');
  }

  /* 篩選器卡：插在頭像卡與相簿卡之間 — 已停用，個人資料頁已由 index.html 雙入口按鈕（編輯檔案／設定偏好）取代 */
  function buildFilterCard() {
    // Disabled: duplicate filter card conflicts with new SettingsHub unified entry
    return;
    var host = document.getElementById('screenProfile');
    if (!host || document.getElementById('vnFilterCard')) return;
    var cards = host.querySelectorAll('.card');
    if (!cards.length) return;
    var f = getFilters();
    var card = document.createElement('div');
    card.className = 'card vn-filter-card';
    card.id = 'vnFilterCard';
    card.innerHTML = '<h3 class="section-title" style="font-size:1rem;">🎯 配對篩選器</h3>'
      + '<p class="sub" style="margin-bottom:4px;">只影響滑卡候選池，其他分頁不受影響。</p>'
      + '<label>性別</label><select id="vnFGender"><option value="">不限</option><option>女</option><option>男</option><option>其他</option></select>'
      + '<label>年齡區間</label><div class="row2"><div><input id="vnFAgeMin" type="number" min="18" max="80" placeholder="最小"></div><div><input id="vnFAgeMax" type="number" min="18" max="80" placeholder="最大"></div></div>'
      + '<label>偏好生活圈層</label><select id="vnFCircle"></select>'
      + '<div style="display:flex;gap:8px;margin-top:12px;"><button class="btn-ghost" id="vnFApply" style="flex:1;padding:9px;">套用篩選</button><button class="btn-ghost" id="vnFReset" style="flex:1;padding:9px;">清除</button></div>'
      + '<p class="sub" id="vnFStatus" style="margin-top:8px;"></p>';
    cards[0].insertAdjacentElement('afterend', card);
    /* 圈層選項 */
    var sel = card.querySelector('#vnFCircle');
    try {
      sel.innerHTML = '<option value="">不限</option>' + ALL_CIRCLES.map(function (x) { return '<option value="' + X(x.code) + '">' + X(x.icon + ' ' + x.name) + '</option>'; }).join('');
    } catch (e) {}
    card.querySelector('#vnFGender').value = f.gender || '';
    card.querySelector('#vnFAgeMin').value = f.ageMin || '';
    card.querySelector('#vnFAgeMax').value = f.ageMax || '';
    sel.value = f.circle || '';
    card.querySelector('#vnFApply').onclick = function () {
      setFilters({
        gender: card.querySelector('#vnFGender').value || '',
        ageMin: card.querySelector('#vnFAgeMin').value || '',
        ageMax: card.querySelector('#vnFAgeMax').value || '',
        circle: sel.value || ''
      });
      card.querySelector('#vnFStatus').textContent = '已套用，重新載入候選池…';
      activeCircle = 'ALL';
      try { loadPool().then(function () { applyFilter('ALL'); }); } catch (e) {}
    };
    card.querySelector('#vnFReset').onclick = function () {
      setFilters({}); card.querySelector('#vnFGender').value = ''; card.querySelector('#vnFAgeMin').value = '';
      card.querySelector('#vnFAgeMax').value = ''; sel.value = '';
      card.querySelector('#vnFStatus').textContent = '已清除篩選';
      try { loadPool().then(function () { applyFilter('ALL'); }); } catch (e) {}
    };
  }

  /* ======================= 11. 啟動 ======================= */
  function boot() {
    if (window.__vnBooted) return;
    window.__vnBooted = true;
    try { bindDrag(); ensureActRow(); buildFilter(); } catch (e) {}
    /* ★ vnext 可能晚於 app 首次 render 載入：若 #swipeCard 已有內容但尚無 .vn-cur，
       補呼一次 decorateCard，避免 onDown 因找不到 .vn-cur 而直接 return。 */
    try {
      var bootBox = document.getElementById('swipeCard');
      if (bootBox && bootBox.firstChild && !bootBox.querySelector('.vn-cur')) {
        decorateCard();
      }
    } catch (e) {
      window.__vnDecorateError = e;
      console.error('[vnext] boot decorateCard failed', e);
    }
    /* 登入後 / 換分頁時重建。
       ★ 2026-12-10 真機回報：原設計 60 秒後就停止保險，若使用者的登入/session 還原發生在
         保險視窗之後（或 loadSwipeDeck 走的不是本外掛的包裝），圈層篩選條就永遠不會被建立。
         改為「未就緒就一直重試」，且以『篩選條已存在』為停止條件，而非固定次數。 */
    var tries = 0, blocksLoaded = false, filterCardBuilt = false;
    var iv = setInterval(function () {
      tries++;
      try {
        if (me()) {
          ensureActRow();
          if (!document.getElementById('vnFilter')) buildFilter();
          /* 雲端黑名單（一次）＋ 個人中心篩選卡（一次）＋ 誰喜歡我徽章 */
          if (!blocksLoaded) { blocksLoaded = true; loadBlocksFromCloud(); }
          if (!filterCardBuilt && document.getElementById('myPhotoGrid')) { filterCardBuilt = true; buildFilterCard(); }
          if (document.getElementById('tabbar') && !document.getElementById('tabbar').classList.contains('hidden')) {
            vnRefreshLikesBadge();
          }
        }
        var ready = !!me() && !!document.getElementById('vnFilter') && !!document.querySelector('#screenSwipe .vn-btn.like');
        if (ready && tries > 3 && blocksLoaded && filterCardBuilt) { clearInterval(iv); return; }
      } catch (e) {}
      if (tries > 240) clearInterval(iv);   /* 6 分鐘硬上限，避免永久輪詢 */
    }, 1500);
  }
  if (document.getElementById('swipeCard')) boot();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();

})();
