/* ==========================================================================
   CircleMatch 即時定位／模糊距離模組
   2026-12-27
   - navigator.geolocation 僅用於當前用戶的即時定位，不寫入精準座標。
   - 以 0.022 度（約 2.4km）街區網格中心模糊化；其他用戶以行政區文字反查網格。
   - 未授權定位：只顯示「🏠 居住於…」，不計算公里數。
   ========================================================================== */
(function () {
  'use strict';
  if (window.__cmGeoLoaded) return;
  window.__cmGeoLoaded = true;

  var GEO_KEY = 'cm_geo_v1';
  var GRID_DEG = 0.022;
  var KM_PER_DEG_LAT = 111.32;

  /* 台灣主要行政區中心（約 2.4km 街區級，不是精準門牌） */
  var DISTRICTS = [
    { name: '台中市北屯區', short: '北屯區', lat: 24.1430, lng: 120.6920 },
    { name: '台中市西屯區', short: '西屯區', lat: 24.1610, lng: 120.6500 },
    { name: '台中市南屯區', short: '南屯區', lat: 24.1550, lng: 120.6400 },
    { name: '台中市北區', short: '北區', lat: 24.1470, lng: 120.6840 },
    { name: '台中市西區', short: '西區', lat: 24.1430, lng: 120.6700 },
    { name: '台中市中區', short: '中區', lat: 24.1470, lng: 120.6730 },
    { name: '台中市大里區', short: '大里區', lat: 24.1150, lng: 120.7160 },
    { name: '台中市太平區', short: '太平區', lat: 24.1750, lng: 120.7220 },
    { name: '台中市豐原區', short: '豐原區', lat: 24.2300, lng: 120.9330 },
    { name: '台北市中正區', short: '中正區', lat: 25.0330, lng: 121.5160 },
    { name: '台北市大同區', short: '大同區', lat: 25.0600, lng: 121.5110 },
    { name: '台北市中山區', short: '中山區', lat: 25.0470, lng: 121.5240 },
    { name: '台北市萬華區', short: '萬華區', lat: 25.0400, lng: 121.5070 },
    { name: '台北市信義區', short: '信義區', lat: 25.0370, lng: 121.5700 },
    { name: '台北市松山區', short: '松山區', lat: 25.0600, lng: 121.5500 },
    { name: '台北市大安區', short: '大安區', lat: 25.0670, lng: 121.5500 },
    { name: '新北市板橋區', short: '板橋區', lat: 25.0040, lng: 121.4720 },
    { name: '新北市三重區', short: '三重區', lat: 25.0580, lng: 121.2380 },
    { name: '新北市中和區', short: '中和區', lat: 24.9980, lng: 121.5020 },
    { name: '新北市新店區', short: '新店區', lat: 24.9720, lng: 121.5140 },
    { name: '新北市永和區', short: '永和區', lat: 24.8930, lng: 121.5240 },
    { name: '桃園市桃園區', short: '桃園區', lat: 24.9930, lng: 121.3030 },
    { name: '桃園市龜山區', short: '龜山區', lat: 24.9550, lng: 121.2760 },
    { name: '桃園市龍潭區', short: '龍潭區', lat: 24.9300, lng: 121.2570 },
    { name: '新竹市北區', short: '北區', lat: 24.8070, lng: 120.9680 },
    { name: '新竹市東區', short: '東區', lat: 24.8270, lng: 120.9670 },
    { name: '台南市中西區', short: '中西區', lat: 22.9990, lng: 120.2000 },
    { name: '台南市東區', short: '東區', lat: 22.9880, lng: 120.2350 },
    { name: '台南市南區', short: '南區', lat: 22.9900, lng: 120.2100 },
    { name: '高雄市中正區', short: '中正區', lat: 22.6270, lng: 120.3010 },
    { name: '高雄市鼓山區', short: '鼓山區', lat: 22.6290, lng: 120.3340 },
    { name: '高雄市左營區', short: '左營區', lat: 22.6150, lng: 120.2970 },
    { name: '高雄市前金區', short: '前金區', lat: 22.6320, lng: 120.2980 },
    { name: '高雄市苓雅區', short: '苓雅區', lat: 22.6150, lng: 120.3100 }
  ];

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function round2(v) { return Math.round(v * 100) / 100; }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function fuzzyCenter(lat, lng) {
    return {
      lat: Math.floor(lat / GRID_DEG) * GRID_DEG + GRID_DEG / 2,
      lng: Math.floor(lng / GRID_DEG) * GRID_DEG + GRID_DEG / 2
    };
  }

  function haversine(a, b) {
    var lat1 = a.lat * Math.PI / 180, lat2 = b.lat * Math.PI / 180;
    var dlat = b.lat * Math.PI / 180 - lat1;
    var dlng = b.lng * Math.PI / 180 - a.lng * Math.PI / 180;
    var h = Math.sin(dlat / 2) * Math.sin(dlat / 2) +
            Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlng / 2) * Math.sin(dlng / 2);
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function findDistrict(text) {
    var s = String(text || '').trim();
    if (!s) return null;
    var i, d;
    for (i = 0; i < DISTRICTS.length; i++) {
      d = DISTRICTS[i];
      if (s.indexOf(d.name) !== -1) return d;
    }
    for (i = 0; i < DISTRICTS.length; i++) {
      d = DISTRICTS[i];
      if (d.short && s.indexOf(d.short) !== -1) return d;
    }
    return null;
  }

  function nearestDistrict(lat, lng) {
    var best = null, bestD = Infinity, i, d, dist;
    for (i = 0; i < DISTRICTS.length; i++) {
      d = DISTRICTS[i];
      dist = haversine({ lat: lat, lng: lng }, d);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    return best;
  }

  function profileFuzzy(profile) {
    if (!profile) return null;
    if (isNum(profile.fuzzy_lat) && isNum(profile.fuzzy_lng)) {
      return {
        lat: profile.fuzzy_lat,
        lng: profile.fuzzy_lng,
        district: profile.fuzzy_district || ''
      };
    }
    var d = findDistrict(profile.district || profile.city || profile.home_city);
    return d ? { lat: d.lat, lng: d.lng, district: d.name } : null;
  }

  function readState() {
    try {
      var raw = localStorage.getItem(GEO_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  var state = readState();
  if (!state) {
    state = { status: 'idle' };
  }

  function saveState(next) {
    state = next;
    try { localStorage.setItem(GEO_KEY, JSON.stringify(next)); } catch (e) {}
    updateUI();
  }

  function currentFuzzy() {
    if (!state || state.status !== 'granted' || !state.fuzzy) return null;
    return {
      lat: state.fuzzy.lat,
      lng: state.fuzzy.lng,
      district: state.district || ''
    };
  }

  function isReady() {
    return !!currentFuzzy();
  }

  function districtLabel(profile) {
    var d = findDistrict(profile && (profile.district || profile.city));
    if (d) return d.name;
    return String((profile && profile.city) || '未設定');
  }

  function distanceKm(a, b) {
    if (!a || !b || !isNum(a.lat) || !isNum(b.lat)) return null;
    return haversine(a, b);
  }

  function distanceBetween(a, b) {
    if (!isReady()) return null;
    var me = currentFuzzy();
    var them = profileFuzzy(b);
    if (!me || !them) return null;
    var km = distanceKm(me, them);
    if (km === null) return null;
    if (me.lat === them.lat && me.lng === them.lng) {
      return { km: null, sameGrid: true, district: them.district || districtLabel(b), text: '約 2 公里內' };
    }
    if (km <= 2.4) {
      return { km: 2, sameGrid: false, district: them.district || districtLabel(b), text: '約 2 公里內' };
    }
    var shown = Math.round(km);
    return { km: shown, sameGrid: false, district: them.district || districtLabel(b), text: '約 ' + shown + ' 公里遠' };
  }

  function requestLocation() {
    return new Promise(function (resolve) {
      if (!navigator.geolocation) {
        saveState({ status: 'unsupported' });
        resolve(state);
        return;
      }
      navigator.geolocation.getCurrentPosition(function (pos) {
        var raw = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        var fuzzy = fuzzyCenter(raw.lat, raw.lng);
        var d = nearestDistrict(fuzzy.lat, fuzzy.lng);
        saveState({
          status: 'granted',
          lat: raw.lat,
          lng: raw.lng,
          accuracy: raw.accuracy,
          fuzzy: fuzzy,
          district: d ? d.name : '',
          label: d ? d.name : '目前位置',
          updatedAt: new Date().toISOString()
        });
        resolve(state);
      }, function (err) {
        saveState({ status: 'denied', code: err && err.code, message: err && err.message });
        resolve(state);
      }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
    });
  }

  function updateUI() {
    var box = document.getElementById('cmGeoBox');
    if (box) {
      var stateEl = box.querySelector('.cm-geo-state');
      var subEl = box.querySelector('.cm-geo-sub');
      if (stateEl) {
        var stateText = '📡 待更新';
        if (state && state.status === 'granted') stateText = '📡 已授權';
        else if (state && state.status === 'denied') stateText = '📡 未授權';
        else if (state && state.status === 'unsupported') stateText = '📡 不可用';
        if (stateEl.textContent !== stateText) stateEl.textContent = stateText;
      }
      if (subEl) {
        var subText = '📡 尚未取得即時定位；可按「🔄 更新定位」授權手機位置。';
        if (state && state.status === 'granted') {
          subText = '📡 目前即時定位：' + (state.label || '目前位置') + '（2.4km 隱私模糊）';
        } else if (state && (state.status === 'denied' || state.status === 'unsupported')) {
          subText = '📡 即時定位未授權／不可用；目前只顯示居住城市，不計算公里數。';
        }
        if (subEl.textContent !== subText) subEl.textContent = subText;
      }
    }
    var note = document.getElementById('pResidenceNote');
    if (note) {
      var city = (window.currentProfile && window.currentProfile.city) || '';
      var noteText = '🏠 居住於 ' + (city || '—');
      if (note.textContent !== noteText) note.textContent = noteText;
    }
  }

  function ensureBox() {
    var modal = document.getElementById('settingsHubModal');
    if (!modal) return null;
    var host = modal.querySelector('.settings-card') || modal;
    var box = document.getElementById('cmGeoBox');
    if (box && box.parentNode === host) return box;
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = document.createElement('div');
    box.id = 'cmGeoBox';
    box.className = 'cm-geo-box';
    box.innerHTML =
      '<div class="cm-geo-head"><span class="cm-geo-title">📡 即時定位</span><span class="cm-geo-state">📡 待更新</span></div>' +
      '<div class="cm-geo-sub">📡 尚未取得即時定位；可按「🔄 更新定位」授權手機位置。</div>' +
      '<button type="button" class="cm-geo-btn" id="cmGeoUpdate">🔄 更新定位</button>';
    var save = host.querySelector('.settings-save-btn');
    if (save && save.parentNode) save.parentNode.insertBefore(box, save);
    else host.appendChild(box);
    box.querySelector('#cmGeoUpdate').addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      requestLocation();
    });
    return box;
  }

  function init() {
    var style = document.getElementById('cmGeoStyle');
    if (!style) {
      style = document.createElement('style');
      style.id = 'cmGeoStyle';
      style.textContent = [
        '.cm-geo-box{margin:10px 0 12px;padding:10px 12px;border:1px solid rgba(56,189,248,.28);background:rgba(56,189,248,.08);border-radius:12px;}',
        '.cm-geo-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;}',
        '.cm-geo-title{font-weight:800;font-size:.82rem;color:#e0f2fe;}',
        '.cm-geo-state{font-size:.7rem;font-weight:700;color:#7dd3fc;white-space:nowrap;}',
        '.cm-geo-sub{font-size:.72rem;line-height:1.45;color:#cbd5e1;margin-bottom:8px;}',
        '.cm-geo-btn{width:100%;padding:8px 12px;border-radius:999px;border:1px solid rgba(56,189,248,.55);background:rgba(14,165,233,.16);color:#e0f2fe;font-weight:700;font-size:.78rem;cursor:pointer;}',
        '.cm-geo-btn:active{transform:translateY(1px);}',
        '.geo-residence-note{margin-top:4px;font-size:.72rem;color:#7dd3fc;}'
      ].join('');
      document.head.appendChild(style);
    }
    ensureBox();
    updateUI();
    if (!window.__cmGeoObserver) {
      window.__cmGeoObserver = new MutationObserver(function () {
        ensureBox();
        updateUI();
      });
      window.__cmGeoObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  window.CMLocation = {
    version: '20261227_3',
    isReady: isReady,
    currentFuzzy: currentFuzzy,
    profileFuzzy: profileFuzzy,
    districtLabel: districtLabel,
    distanceKm: distanceKm,
    distanceBetween: distanceBetween,
    requestLocation: requestLocation,
    getState: function () { return state; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();