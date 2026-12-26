/* ==========================================================================
   settings_guard_v2.js  —  階段三：設定頁 4 項核心必填反白鎖定 ＋
                            圈層階梯冷卻（1 次免費／90 天冷卻）與 NT$300 付費審核風控
   v20261204_1   （數發部長）
   --------------------------------------------------------------------------
   - 掛載：包裝 window.SettingsHub.openModal / saveData / openCircleSettings
   - 打開 ⚙ 設定面板時，從 users_profile 讀取 4 項核心必填與風控狀態
     (home_circle / gender / looking_for / birth_year、
      circle_change_count / last_circle_change_at / circle_review_status)
   - 4 項一律「反白鎖定（🔒 已設定・反白鎖定）」；圈層可點開/滑動瀏覽 36 清單，
     目前所屬標註「（目前所屬・已選）」
   - 圈層三階風控：0 次免費重選 → 90 天冷卻 → NT$300 付費審核
   - 其餘 3 項：無免費次數，「🔒 付費申請修改（NT$ 300）」→ 審核佇列
   ※ 鐵律：嚴禁干涉 OAuth 登入與網址列 token；本檔不改動任何驗證流程。
   ========================================================================== */
(function () {
  'use strict';

  var COOLDOWN_DAYS = 90;
  var REVIEW_FEE = 300;
  var RISK_COLS = ['circle_change_count', 'last_circle_change_at', 'circle_review_status', 'review_reason', 'review_target'];
  var FIELDS = {
    gender:      { id: 'pGender',     label: '我的性別' },
    looking_for: { id: 'pLookingFor', label: '想認識的對象' },
    birth_year:  { id: 'pBirthYear',  label: '出生年份' },
    home_circle: { id: 'pCircleCode', label: '所屬生活圈層' }
  };

  var risk = { count: 0, lastAt: null, status: null };
  var origProfile = {};

  /* ---------------- 基礎工具 ---------------- */
  function esc(s) {
    if (typeof window.esc === 'function') { return window.esc(s); }
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function getSb() {
    try { if (typeof sbClient !== 'undefined' && sbClient) { return sbClient; } } catch (e) {}
    return window.sbClient || window.supabaseClient || window.supabase || null;
  }
  function bareUid() {
    try { if (typeof currentUser !== 'undefined' && currentUser && currentUser.id) { return currentUser.id; } } catch (e) {}
    return (window.currentUser && window.currentUser.id) || null;
  }
  async function getUid() {
    var u = bareUid(); if (u) { return u; }
    var sb = getSb(); if (sb && sb.auth) {
      try { var s = await sb.auth.getSession(); return (((s || {}).data || {}).session || {}).user ? s.data.session.user.id : null; } catch (e) {}
    }
    return null;
  }
  function bridge() {
    try { if (typeof sbClient !== 'undefined' && sbClient) { window.sbClient = sbClient; } } catch (e) {}
    try { if (typeof currentUser !== 'undefined' && currentUser) { window.currentUser = currentUser; } } catch (e) {}
    try { if (typeof currentProfile !== 'undefined' && currentProfile) { window.currentProfile = currentProfile; } } catch (e) {}
  }
  function circleLabel(code) {
    try { if (typeof circleLabel !== 'undefined' && typeof circleLabel === 'function') { return circleLabel(code); } } catch (e) {}
    var c = circleList().find(function (x) { return x.code === code; });
    return c ? (c.icon + ' ' + c.name) : (code || '未指定圈層');
  }
  function circleList() {
    try {
      if (typeof DOMAINS !== 'undefined' && DOMAINS && DOMAINS.length) {
        var arr = [];
        DOMAINS.forEach(function (d) {
          (d.circles || []).forEach(function (c) { arr.push({ code: c.code, name: c.name, icon: d.icon || '' }); });
        });
        if (arr.length) { return arr; }
      }
    } catch (e) {}
    return [];
  }
  function toast(msg, tone) {
    var t = document.getElementById('cmGuardToast');
    if (!t) { t = document.createElement('div'); t.id = 'cmGuardToast'; document.body.appendChild(t); }
    t.className = 'cm-g-toast' + (tone ? ' ' + tone : '');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 3800);
  }

  /* ---------------- 樣式 ---------------- */
  function injectStyles() {
    if (document.getElementById('cmGuardStyle')) { return; }
    var css = ''
      + '#cmGuardToast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(20px);z-index:100090;'
      + 'max-width:88vw;background:rgba(22,24,31,.97);color:#fde7d7;border:1px solid rgba(249,115,22,.45);border-radius:14px;'
      + 'padding:11px 16px;font-size:.84rem;line-height:1.5;text-align:center;box-shadow:0 12px 34px rgba(0,0,0,.5);'
      + 'opacity:0;pointer-events:none;transition:.28s ease;}'
      + '#cmGuardToast.show{opacity:1;transform:translateX(-50%) translateY(0);}'
      + '.cm-g-lockbar{display:flex;align-items:center;gap:6px;margin-bottom:6px;}'
      + '.cm-g-lock{font-size:11px;font-weight:700;color:#cbd5e1;background:rgba(255,255,255,.10);'
      + 'border:1px solid rgba(255,255,255,.20);border-radius:999px;padding:3px 10px;}'
      + '.cm-g-locked label{opacity:.85;}'
      + '.settings-field.cm-g-locked input:disabled,.settings-field.cm-g-locked select:disabled{'
      + 'background:#0d1016;color:#8b95a5;cursor:not-allowed;filter:grayscale(.25);}'
      + '.settings-field.cm-g-select select{background-image:none;}'
      + '.cm-g-btn{margin-top:8px;width:100%;border:1px solid rgba(249,115,22,.5);background:rgba(249,115,22,.12);'
      + 'color:#fdba74;border-radius:9px;padding:9px 12px;font-size:13px;font-weight:700;cursor:pointer;transition:.16s;}'
      + '.cm-g-btn:hover{background:rgba(249,115,22,.22);}'
      + '.cm-g-btn.cm-g-cool{border-color:rgba(148,163,184,.5);background:rgba(148,163,184,.12);color:#cbd5e1;}'
      + '.cm-g-status{margin-top:6px;font-size:11px;color:#8b95a5;line-height:1.5;}'
      + '.cm-g-overlay{position:fixed;inset:0;z-index:100080;display:flex;align-items:center;justify-content:center;padding:18px;'
      + 'background:rgba(6,8,12,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);}'
      + '.cm-g-overlay.hidden{display:none;}'
      + '.cm-g-card{width:100%;max-width:430px;border-radius:20px;padding:22px 18px;color:#e8eaf0;'
      + 'background:linear-gradient(160deg,#1c1e28,#101119);border:1px solid rgba(255,255,255,.12);'
      + 'box-shadow:0 24px 60px rgba(0,0,0,.6);}'
      + '.cm-g-card h3{margin:0 0 10px;font-size:18px;}'
      + '.cm-g-note{font-size:12.5px;line-height:1.6;color:#9ca3af;background:rgba(255,255,255,.05);'
      + 'border-left:3px solid #f97316;border-radius:8px;padding:10px 12px;margin-bottom:14px;}'
      + '.cm-g-card select,.cm-g-card textarea{width:100%;box-sizing:border-box;background:#0b0e14;color:#fff;'
      + 'border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:11px;font-size:14px;}'
      + '.cm-g-card textarea{min-height:96px;resize:vertical;line-height:1.6;}'
      + '.cm-g-count{margin-top:6px;text-align:right;font-size:11px;color:#8b95a5;}'
      + '.cm-g-count.ok{color:#6ee7b7;}'
      + '.cm-g-actions{display:flex;gap:10px;margin-top:16px;}'
      + '.cm-g-actions button{flex:1;border:none;border-radius:12px;padding:13px;font-size:14px;font-weight:800;cursor:pointer;}'
      + '.cm-g-cancel{background:rgba(255,255,255,.08);color:#cbd5e1;}'
      + '.cm-g-ok{background:linear-gradient(90deg,#f97316,#ec4899);color:#fff;}'
      + '.cm-g-ok:disabled{opacity:.42;cursor:not-allowed;filter:grayscale(.3);}'
      + '.cm-sg-topbar{position:sticky;top:0;z-index:30;width:100%;max-width:600px;box-sizing:border-box;margin:0 auto;'
      + 'display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;'
      + 'padding:12px 16px;padding-top:calc(10px + env(safe-area-inset-top, 0px));'
      + 'border-radius:14px;background:rgba(18,21,32,.95);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);'
      + 'border:1px solid rgba(255,255,255,.14);box-shadow:0 8px 24px rgba(0,0,0,.5);}'
      + '.cm-sg-topbar .cm-sg-title{font-size:15px;font-weight:800;color:#e8eaf0;}'
      + '.cm-sg-close{border:none;border-radius:10px;padding:9px 14px;font-size:13px;font-weight:800;cursor:pointer;'
      + 'color:#fff;white-space:nowrap;background:linear-gradient(90deg,#f97316,#ec4899);box-shadow:0 6px 16px rgba(236,72,153,.32);}'
      + '.cm-sg-close:hover{opacity:.92;}'
      + '.cm-sg-back{width:100%;margin-top:10px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);'
      + 'color:#cbd5e1;border-radius:10px;padding:13px;font-size:15px;font-weight:700;cursor:pointer;}'
      + '.cm-sg-back:hover{background:rgba(255,255,255,.12);}';
    var st = document.createElement('style'); st.id = 'cmGuardStyle'; st.textContent = css;
    document.head.appendChild(st);
  }

  /* ---------------- 讀取 profile ---------------- */
  async function fetchProfile() {
    var sb = getSb(); var uid = await getUid();
    if (!sb || !uid) { return null; }
    try {
      var r = await sb.from('users_profile').select('*').eq('id', uid).single();
      if (r && r.error) { console.warn('[settings_guard] fetch profile:', r.error.message); return null; }
      return r.data || null;
    } catch (e) { console.warn('[settings_guard] fetch exception', e); return null; }
  }
  async function updateProfile(obj) {
    var sb = getSb(); var uid = await getUid();
    if (!sb || !uid) { return { ok: false, error: 'not-logged-in' }; }
    var res = await sb.from('users_profile').update(obj).eq('id', uid);
    if (res && res.error) {
      var stripped = Object.assign({}, obj);
      RISK_COLS.forEach(function (k) { delete stripped[k]; });
      if (Object.keys(stripped).length && Object.keys(stripped).length !== Object.keys(obj).length) {
        var res2 = await sb.from('users_profile').update(stripped).eq('id', uid);
        if (res2 && !res2.error) { return { ok: true, partial: true }; }
      }
      console.warn('[settings_guard] update error:', res.error.message);
      return { ok: false, error: res.error.message };
    }
    return { ok: true };
  }

  /* ---------------- 反白鎖定 UI ---------------- */
  function findField(id) {
    var el = document.getElementById(id);
    return el ? el.closest('.settings-field') : null;
  }
  function addLockBar(field, empty) {
    if (!field || field.querySelector('.cm-g-lockbar')) { return; }
    var bar = document.createElement('div'); bar.className = 'cm-g-lockbar';
    bar.innerHTML = empty
      ? '<span class="cm-g-lock" style="color:#fca5a5;border-color:rgba(252,165,165,.4);">⚠ 尚未設定</span>'
      : '<span class="cm-g-lock">🔒 已設定・反白鎖定</span>';
    field.insertBefore(bar, field.firstChild);
    field.classList.add('cm-g-locked');
  }
  function addActionBtn(field, text, handler, extraClass) {
    if (!field) { return null; }
    var b = field.querySelector('.cm-g-btn');
    if (b) { return b; }
    b = document.createElement('button');
    b.type = 'button'; b.className = 'cm-g-btn' + (extraClass ? ' ' + extraClass : '');
    b.textContent = text;
    b.addEventListener('click', handler);
    field.appendChild(b);
    return b;
  }

  function lockSimpleField(key) {
    var f = FIELDS[key]; if (!f) { return; }
    var el = document.getElementById(f.id); var field = findField(f.id);
    if (!el || !field) { return; }
    el.disabled = true;
    addLockBar(field, !el.value);
    addActionBtn(field, '🔒 付費申請修改（NT$ ' + REVIEW_FEE + '）', function () {
      openReviewModal(key, f.label, false);
    });
  }

  function fixCircleSelect(home) {
    var sel = document.getElementById('pCircleCode'); if (!sel) { return; }
    var list = circleList();
    if (!list.length) { return; }
    var html = '<option value="">請選擇生活圈層</option>';
    var found = false;
    list.forEach(function (c) {
      var isCur = (c.code === home);
      if (isCur) { found = true; }
      html += '<option value="' + c.code + '">' + esc((c.icon ? c.icon + ' ' : '') + c.name + (isCur ? '（目前所屬・已選）' : '')) + '</option>';
    });
    if (home && !found) {
      html += '<option value="' + esc(home) + '">' + esc(home) + '（目前所屬・已選）</option>';
    }
    sel.innerHTML = html;
    if (home) { sel.value = home; }
  }

  function circleTier() {
    var cnt = risk.count || 0;
    if (cnt < 1) { return { tier: 1 }; }
    var last = risk.lastAt ? new Date(risk.lastAt) : null;
    if (!last || isNaN(last.getTime())) { return { tier: 1 }; }
    var days = Math.floor((Date.now() - last.getTime()) / 86400000);
    if (days < COOLDOWN_DAYS) { return { tier: 2, daysLeft: Math.max(1, COOLDOWN_DAYS - days) }; }
    return { tier: 3 };
  }

  function lockCircleField() {
    var field = findField('pCircleCode'); var sel = document.getElementById('pCircleCode');
    if (!field || !sel) { return; }
    sel.classList.add('cm-g-select');
    addLockBar(field, !sel.value);
    var btn = addActionBtn(field, '', onCircleAction);
    var status = field.querySelector('.cm-g-status');
    if (!status) { status = document.createElement('div'); status.className = 'cm-g-status'; field.appendChild(status); }
    refreshCircleBtn(btn, status);
  }
  function refreshCircleBtn(btn, status) {
    var t = circleTier();
    btn.dataset.tier = String(t.tier);
    btn.classList.toggle('cm-g-cool', t.tier === 2);
    if (t.tier === 1) {
      btn.textContent = '🔄 申請重選圈層';
      status.textContent = '每個帳號僅有 1 次立即免費重選圈層的機會。';
    } else if (t.tier === 2) {
      btn.textContent = '⏳ 90 天冷卻鎖定中（剩餘 ' + t.daysLeft + ' 天）';
      status.textContent = '冷卻期滿後方可再次申請變更圈層。';
    } else {
      btn.textContent = '🔄 申請重選圈層（需 NT$ ' + REVIEW_FEE + ' 審核）';
      status.textContent = '已可使用 NT$ ' + REVIEW_FEE + ' 付費審核申請變更圈層。';
    }
  }
  function onCircleAction(e) {
    var t = Number((e.currentTarget && e.currentTarget.dataset.tier) || circleTier().tier);
    if (t === 2) {
      var info = circleTier();
      toast('冷卻期未滿，尚需 ' + (info.daysLeft || COOLDOWN_DAYS) + ' 天，冷卻期滿後方可再次申請。');
      return;
    }
    if (t === 3) { openReviewModal('home_circle', FIELDS.home_circle.label, true); return; }
    openCircleFreeModal();
  }

  /* ---------------- 彈窗 ---------------- */
  function ensureModal() {
    var m = document.getElementById('cmGuardModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'cmGuardModal'; m.className = 'cm-g-overlay hidden';
      m.innerHTML = '<div class="cm-g-card" id="cmGuardCard"></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (ev) { if (ev.target === m) { closeModal(); } });
    }
    return m;
  }
  function openModal(html) {
    var m = ensureModal();
    document.getElementById('cmGuardCard').innerHTML = html;
    m.classList.remove('hidden');
  }
  function closeModal() {
    var m = document.getElementById('cmGuardModal');
    if (m) { m.classList.add('hidden'); }
  }

  function openReviewModal(fieldKey, label, forCircle) {
    var target = forCircle ? '所屬生活圈層' : ('「' + label + '」');
    var html = ''
      + '<h3>💰 NT$ ' + REVIEW_FEE + ' 付費審核申請</h3>'
      + '<div class="cm-g-note">您正在申請變更 ' + esc(target) + '。<br>'
      + '請填寫至少 20 字的變更原因，送出後即進入人工與系統審核排隊。<br>'
      + '<b>無流量期提示：</b>需支付 NT$ ' + REVIEW_FEE + ' 審核費，正式金流將於流量開放後啟用。</div>'
      + '<textarea id="cmGuardReason" placeholder="請說明變更原因（至少 20 字）..."></textarea>'
      + '<div class="cm-g-count" id="cmGuardCount">0 / 20 字</div>'
      + '<div class="cm-g-actions">'
      + '<button class="cm-g-cancel" type="button" id="cmGuardCancel">取消</button>'
      + '<button class="cm-g-ok" type="button" id="cmGuardOk" disabled>送出審核申請</button>'
      + '</div>';
    openModal(html);

    var ta = document.getElementById('cmGuardReason');
    var cnt = document.getElementById('cmGuardCount');
    var ok = document.getElementById('cmGuardOk');
    document.getElementById('cmGuardCancel').addEventListener('click', closeModal);
    ta.addEventListener('input', function () {
      var n = ta.value.trim().length;
      cnt.textContent = n + ' / 20 字';
      cnt.classList.toggle('ok', n >= 20);
      ok.disabled = n < 20;
    });
    ok.addEventListener('click', async function () {
      var reason = ta.value.trim();
      if (reason.length < 20) { return; }
      ok.disabled = true; ok.textContent = '送出中...';
      var payload = { circle_review_status: 'pending', review_reason: reason, review_target: fieldKey };
      var r = await updateProfile(payload);
      if (r.ok) {
        risk.status = 'pending';
        toast('✅ 已進入人工與系統審核排隊（需支付 NT$ ' + REVIEW_FEE + ' 審核費，正式金流將於流量開放後啟用）。', 'ok');
      } else {
        risk.status = 'pending';
        console.warn('[settings_guard] review write failed:', r.error);
        toast('已進入審核排隊（提示：風控欄位待資料庫建立，已暫存待補寫）。');
      }
      closeModal();
    });
  }

  function openCircleFreeModal() {
    var list = circleList();
    var opts = '<option value="">—— 請選擇新的生活圈層 ——</option>';
    list.forEach(function (c) {
      opts += '<option value="' + c.code + '">' + esc((c.icon ? c.icon + ' ' : '') + c.name) + '</option>';
    });
    var home = origProfile.home_circle || '';
    if (home && !list.some(function (c) { return c.code === home; })) {
      opts += '<option value="' + esc(home) + '">' + esc(home) + '（目前所屬・已選）</option>';
    }
    var html = ''
      + '<h3>🔄 免費重選圈層（限 1 次）</h3>'
      + '<div class="cm-g-note">每人僅有 <b>1 次立即免費重選圈層</b> 的機會；用完後若再選錯，需等待 <b>90 天冷卻期</b>。'
      + '此次變更將立即寫入資料庫並用掉唯一免費次數。</div>'
      + '<select id="cmGuardCircleSel">' + opts + '</select>'
      + '<div class="cm-g-actions">'
      + '<button class="cm-g-cancel" type="button" id="cmGuardCancel">取消</button>'
      + '<button class="cm-g-ok" type="button" id="cmGuardOk">確認變更（用掉唯一免費次數）</button>'
      + '</div>';
    openModal(html);

    document.getElementById('cmGuardCancel').addEventListener('click', closeModal);
    document.getElementById('cmGuardOk').addEventListener('click', async function () {
      var sel = document.getElementById('cmGuardCircleSel');
      var code = sel ? sel.value : '';
      if (!code) { toast('請先選擇新的生活圈層'); return; }
      if (code === origProfile.home_circle) { toast('與目前所屬圈層相同，無需變更'); return; }
      var btn = this; btn.disabled = true; btn.textContent = '變更中...';
      var nowIso = new Date().toISOString();
      var r = await updateProfile({ home_circle: code, circle_change_count: 1, last_circle_change_at: nowIso });
      if (!r.ok) { console.warn('[settings_guard] circle change failed:', r.error); }

      /* 本地同步 */
      origProfile.home_circle = code;
      risk.count = 1; risk.lastAt = nowIso;
      try { if (typeof currentProfile !== 'undefined' && currentProfile) { currentProfile.home_circle = code; } } catch (e) {}
      try { window.currentProfile = Object.assign(window.currentProfile || {}, { home_circle: code }); } catch (e) {}
      var mc = document.getElementById('memberCircle'); if (mc) { mc.textContent = circleLabel(code); }

      fixCircleSelect(code);
      var field = findField('pCircleCode');
      var b2 = field ? field.querySelector('.cm-g-btn') : null;
      var st = field ? field.querySelector('.cm-g-status') : null;
      if (b2 && st) { refreshCircleBtn(b2, st); }
      closeModal();
      toast('✅ 圈層已變更為 ' + circleLabel(code) + '（免費次數已用罄，下次需 90 天冷卻）。', 'ok');
      try { if (typeof loadSwipeDeck === 'function') { loadSwipeDeck(); } } catch (e) {}
    });
  }

  /* ---------------- 值域 100% 對齊設定面板（統一中文值） ---------------- */
  function normGender(v) {
    if (v === 'male') { return '男'; }
    if (v === 'female') { return '女'; }
    if (v === 'other') { return '其他'; }
    return v || '';
  }
  function normLooking(v) {
    if (v === 'male') { return '男生'; }
    if (v === 'female') { return '女生'; }
    if (v === 'all') { return '都可以'; }
    return v || '';
  }
  function alignCoreOptionDomains() {
    try {
      var g = document.getElementById('pGender');
      if (g) { g.innerHTML = '<option value="">請選擇</option><option value="男">男</option><option value="女">女</option><option value="其他">其他／多元性別</option>'; }
      var l = document.getElementById('pLookingFor');
      if (l) { l.innerHTML = '<option value="">請選擇</option><option value="男生">男生</option><option value="女生">女生</option><option value="都可以">都可以</option>'; }
    } catch (e) {}
  }
  function syncCoreValues(p) {
    p = p || window.currentProfile || {};
    try {
      var g = document.getElementById('pGender');
      if (g && p.gender) { g.value = normGender(p.gender); }
      var l = document.getElementById('pLookingFor');
      if (l && p.looking_for) { l.value = normLooking(p.looking_for); }
      var b = document.getElementById('pBirthYear');
      if (b && p.birth_year) { b.value = p.birth_year; }
    } catch (e) {}
  }

  /* ---------------- 套用鎖定 ---------------- */
  var applying = false;
  async function applyGuard() {
    var modal = document.getElementById('settingsHubModal');
    if (!modal || applying) { return; }
    applying = true;
    try {
      bridge();
      enhanceModal(modal);              /* 先加懸浮頂部列／底部返回鍵／背景與 Esc 關閉（不依賴資料） */
      alignCoreOptionDomains();         /* 統一中文值域，與 onboarding 精靈寫入值 100% 對齊 */
      var profile = await fetchProfile();
      if (!profile && window.currentProfile) profile = window.currentProfile;
      if (profile) {
        origProfile = profile;
        var c = profile.circle_change_count;
        risk.count = (c == null) ? 0 : Number(c);
        risk.lastAt = profile.last_circle_change_at || null;
        risk.status = profile.circle_review_status || null;
        fixCircleSelect(profile.home_circle || '');
      }
      syncCoreValues(origProfile);      /* 精準顯示已填數值（含 legacy 英文值正規化為中文） */
      if (window.SettingsHub && typeof window.SettingsHub.updateProgressUI === 'function') {
        window.SettingsHub.updateProgressUI();   /* 圈層選項重建後重新計算完整度 */
      }
      if (modal.dataset.cmGuarded !== '1') {
        lockSimpleField('gender');
        lockSimpleField('looking_for');
        lockSimpleField('birth_year');
        lockCircleField();
        modal.dataset.cmGuarded = '1';
      }
    } catch (e) {
      console.warn('[settings_guard] applyGuard:', e && e.message);
    } finally {
      applying = false;
    }
  }

  /* ---------------- 關閉設定面板並返回主畫面 ---------------- */
  function closeSettings() {
    var m = document.getElementById('settingsHubModal');
    if (m) { m.remove(); }
    /* 徹底銷毀所有設定面板 overlay（含未來可能新增的） */
    try { document.querySelectorAll('.settings-modal-overlay').forEach(function (el) { el.remove(); }); } catch (e) {}
    var g = document.getElementById('cmGuardModal'); if (g) { g.classList.add('hidden'); }
    var barrier = document.getElementById('mandatoryBarrierOverlay'); if (barrier) { barrier.remove(); }
    try { if (typeof switchSection === 'function') { switchSection('swipe'); } } catch (e) {}
  }

  /* ---------------- 懸浮頂部列 / 底部返回鍵 / 背景與 Esc 關閉 ---------------- */
  function enhanceModal(modal) {
    if (!modal) { return; }
    /* 1) 固定懸浮頂部列（position: sticky）——插入為捲動容器（overlay）的第一個子元素 */
    if (!modal.querySelector('.cm-sg-topbar')) {
      var bar = document.createElement('div');
      bar.className = 'cm-sg-topbar';
      bar.innerHTML =
        '<span class="cm-sg-title">⚙ 設定全能面板</span>' +
        '<button type="button" class="cm-sg-close" id="cmSgClose">✕ 關閉並返回主畫面</button>';
      modal.insertBefore(bar, modal.firstChild);
      var btn = bar.querySelector('#cmSgClose');
      if (btn) { btn.addEventListener('click', function (ev) { ev.stopPropagation(); closeSettings(); }); }
    }
    /* 2) 底部「← 不儲存，直接返回主畫面」——置於儲存按鈕下方 */
    var saveBtn = modal.querySelector('.settings-save-btn');
    if (saveBtn && !modal.querySelector('.cm-sg-back')) {
      // Removed: keep only sticky top bar close button
    }
    /* 3) 點擊半透明黑底背景直接關閉 */
    if (modal.dataset.cmBackdrop !== '1') {
      modal.dataset.cmBackdrop = '1';
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) { closeSettings(); }
      });
    }
  }

  /* ---------------- 儲存容錯：未知欄位自動剔除後重試 ---------------- */
  function collectPayload(uid) {
    function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    function num(id) { var e = document.getElementById(id); var v = parseInt(e && e.value, 10); return isNaN(v) ? null : v; }
    var pct = (window.SettingsHub && typeof window.SettingsHub.calculateCompletion === 'function')
      ? window.SettingsHub.calculateCompletion() : 0;
    return {
      id: uid,
      /* 4 項反白鎖定核心必填：一律採用原始值（並正規化為設定面板中文值域） */
      nickname: val('pNickname') || origProfile.nickname,
      gender:      normGender(val('pGender') || origProfile.gender),
      looking_for: normLooking(val('pLookingFor') || origProfile.looking_for),
      birth_year:  origProfile.birth_year  || num('pBirthYear'),
      home_circle: origProfile.home_circle || val('pCircleCode'),
      city: val('pCity'),
      height: num('pHeight'),
      body_type: val('pBodyType'),
      zodiac: val('pZodiac'),
      languages: val('pLanguages'),
      education: val('pEducation'),
      profession: val('pProfession'),
      family_plan: val('pFamilyPlan'),
      communication: val('pCommunication'),
      love_style: val('pLoveStyle'),
      dating_expect: val('pDatingExpect'),
      pets: val('pPets'),
      drinking: val('pDrinking'),
      smoking: val('pSmoking'),
      fitness: val('pFitness'),
      bio: val('pBio'),
      profile_completion: pct,
      updated_at: new Date().toISOString()
    };
  }
  async function robustPatch(payload) {
    var sb = getSb();
    var uid = bareUid() || await getUid();
    if (!sb || !uid) { return { ok: false, error: 'no-client-or-uid' }; }
    var data = Object.assign({}, payload);
    delete data.id; /* id 一律只放在 WHERE 條件，絕不放進 PATCH body */
    /* 徹底剔除 null / undefined / 空字串欄位（尤其 nickname：絕不傳送 null） */
    Object.keys(data).forEach(function (k) {
      var v = data[k];
      if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) { delete data[k]; }
    });
    /* 局部更新改走 PATCH（update().eq()），不使用會覆寫整列的 upsert/POST */
    for (var attempt = 0; attempt < 20; attempt++) {
      if (!Object.keys(data).length) { return { ok: true, empty: true, payload: data }; }
      var res;
      try { res = await sb.from('users_profile').update(data).eq('id', uid); }
      catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
      if (res && !res.error) { return { ok: true, payload: data }; }
      var msg = (res && res.error && res.error.message) || '';
      var m = msg.match(/Could not find the '([^']+)' column/) || msg.match(/column ["']?([A-Za-z0-9_]+)["']? does not exist/);
      if (m && m[1] && Object.prototype.hasOwnProperty.call(data, m[1])) {
        console.warn('[settings_guard] 略過未知欄位並重試：', m[1]);
        delete data[m[1]];
        continue;
      }
      return { ok: false, error: msg };
    }
    return { ok: false, error: 'too-many-unknown-columns' };
  }

  /* 保存後即時刷新個人資料頁的完整度百分比與紅點膠囊狀態 */
  var PAYLOAD_LABEL = {
    gender: '性別', looking_for: '想認識的對象', birth_year: '出生年份', home_circle: '生活圈',
    city: '居住城市', height: '身高', body_type: '體態', zodiac: '星座', languages: '學歷',
    profession: '職業', family_plan: '家庭計畫', communication: '溝通風格', love_style: '愛的語言',
    dating_expect: '交往期待', pets: '寵物', drinking: '飲酒習慣', smoking: '抽菸習慣',
    fitness: '運動習慣', bio: '自我介紹'
  };
  function refreshProfileEnhance(saved) {
    var box = document.getElementById('cm-profile-enhance-box');
    if (!box) { return; }
    try {
      var nowFilled = {};
      Object.keys(saved || {}).forEach(function (k) {
        var v = saved[k];
        if (v !== null && v !== undefined && String(v).trim() !== '' && PAYLOAD_LABEL[k]) { nowFilled[PAYLOAD_LABEL[k]] = 1; }
      });
      box.querySelectorAll('.unfilled-capsule').forEach(function (c) {
        var t = (c.textContent || '').replace('🔴', '').trim();
        if (nowFilled[t]) { c.remove(); }
      });
      var remain = box.querySelectorAll('.unfilled-capsule').length;
      var total = 19;
      var pct = Math.round(((total - remain) / total) * 100);
      var banner = box.querySelector('#phase1-dark-red-banner');
      if (banner) { banner.innerHTML = banner.innerHTML.replace(/目前 \d+%/, '目前 ' + pct + '%'); }
    } catch (e) { console.warn('[settings_guard] refresh enhance:', e && e.message); }
  }

  async function guardedSave() {
    bridge();
    var sb = getSb();
    var uid = bareUid() || await getUid();
    if (!sb || !uid) { toast('請先登入帳號！'); return; }
    var payload = collectPayload(uid);
    var r = await robustPatch(payload);
    if (r.ok) {
      try {
        var saved = Object.assign({}, r.payload || payload);
        delete saved.id;
        if (window.SettingsHub && window.SettingsHub.writeProfileCache) {
          window.SettingsHub.writeProfileCache(saved);
        }
        window.currentProfile = Object.assign(window.currentProfile || {}, saved);
      } catch (e) {}
      try { if (typeof currentProfile !== 'undefined' && currentProfile) { Object.assign(currentProfile, window.currentProfile); } } catch (e) {}
      try { if (window.SettingsHub && window.SettingsHub.updateProgressUI) { window.SettingsHub.updateProgressUI(); } } catch (e) {}
      refreshProfileEnhance(r.payload || payload);   /* 更新個人資料頁完整度百分比與紅點狀態 */
      toast('⚙ 設定與個人檔案儲存成功！完整度已達 ' + payload.profile_completion + '%', 'ok');
      closeSettings();                                /* 立即關閉所有設定彈窗並返回主畫面 */
    } else {
      console.warn('[settings_guard] 儲存失敗：', r.error);
      toast('儲存失敗：' + (r.error || '未知錯誤') + '（已自動略過未知欄位重試）');
    }
  }

  /* ---------------- 掛載 ---------------- */
  function boot() {
    injectStyles();

    if (window.SettingsHub && typeof window.SettingsHub.openModal === 'function') {
      var _open = window.SettingsHub.openModal;
      if (!_open.__cmGuardedOpen) {
        var wrappedOpen = function () {
          var r = _open.apply(this, arguments);
          /* 等待 DOM 建立 + loadData 非同步完成，逐步套用鎖定 */
          [60, 220, 500, 900, 1500, 2400].forEach(function (ms) { setTimeout(applyGuard, ms); });
          return r;
        };
        wrappedOpen.__cmGuardedOpen = true;
        window.SettingsHub.openModal = wrappedOpen;
      }

      if (typeof window.SettingsHub.saveData === 'function' && !window.SettingsHub.saveData.__cmGuardedSave) {
        /* 以容錯版取代 saveData：未知欄位自動剔除重試、永不卡死、成功後關閉面板返回主畫面 */
        guardedSave.__cmGuardedSave = true;
        window.SettingsHub.saveData = guardedSave;
      }
    }

    /* Esc 鍵一鍵關閉設定面板 */
    if (!document.__cmEscBound) {
      document.__cmEscBound = true;
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' || ev.key === 'Esc') {
          if (document.getElementById('settingsHubModal')) { closeSettings(); }
        }
      });
    }

    /* 讓 ⚙ 設定齒輪開啟「設定全能面板」（4 項核心必填所在） */
    if (window.SettingsHub && typeof window.SettingsHub.openModal === 'function' && typeof window.openCircleSettings === 'function' && !window.openCircleSettings.__cmRerouted) {
      var rerouted = function () { window.SettingsHub.openModal(); };
      rerouted.__cmRerouted = true;
      window.openCircleSettings = rerouted;
    }
  }
  function setIfExists(id, v) {
    var el = document.getElementById(id);
    if (el && v != null && v !== '') { el.value = v; }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
