/* ==========================================================================
   moments_wall_v2.js  —  階段四：聊天室頭像修正 + 清除見面邀請 + 配對解鎖動態牆
   v20261229_1   （數發部長）
   --------------------------------------------------------------------------
   1) 聊天室頂部永遠顯示「對方」真實頭像與暱稱（絕不顯示自己）；對方訊息泡泡左側加圓形頭像
   2) 攔截 alert 將「見面邀請」配對提示改為「💚 配對成功！已解鎖私訊與彼此個人動態牆。」
      移除聊天室頂部「見面邀請」按鈕；把預設「圈友」即時換成對方真實暱稱
   3) 「📸 圈圈動態」= 雙向配對專屬私密動態牆（僅自己與已配對好友可見），
      發文 + 照片 Canvas 重繪剝除 EXIF + 愛心讚 + 留言
   ※ 鐵律：嚴禁干涉 OAuth 登入與網址列 token；本檔不觸及任何驗證流程。
   ========================================================================== */
(function () {
  'use strict';

  function esc(s) {
    if (typeof window.esc === 'function') { return window.esc(s); }
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function getSb() {
    try { if (typeof sbClient !== 'undefined' && sbClient) { return sbClient; } } catch (e) {}
    return window.sbClient || window.supabaseClient || null;
  }
  function getUid() {
    try { if (typeof currentUser !== 'undefined' && currentUser && currentUser.id) { return currentUser.id; } } catch (e) {}
    return (window.currentUser && window.currentUser.id) || null;
  }
  function getProfile() {
    try { if (typeof currentProfile !== 'undefined' && currentProfile) { return currentProfile; } } catch (e) {}
    return window.currentProfile || null;
  }
  function avatarOf(u) {
    if (typeof window.avatarOf === 'function') { return window.avatarOf(u); }
    return (u && u.avatar_url) || ('https://api.dicebear.com/7.x/notionists/svg?seed=' + encodeURIComponent((u && u.id) || (u && u.nickname) || 'User'));
  }
  function matchedSet() {
    try { if (typeof matchedIds !== 'undefined' && matchedIds && matchedIds.forEach) { return matchedIds; } } catch (e) {}
    return new Set();
  }
  function profileOf(id) {
    try { if (typeof matchedProfiles !== 'undefined' && matchedProfiles && matchedProfiles[id]) { return matchedProfiles[id]; } } catch (e) {}
    return window.matchedProfiles ? window.matchedProfiles[id] : null;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('cmMwToast');
    if (!t) { t = document.createElement('div'); t.id = 'cmMwToast'; t.className = 'cm-mw-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3400);
  }

  /* ---------------- 樣式 ---------------- */
  function injectStyles() {
    if (document.getElementById('cmMwStyle')) { return; }
    var css = ''
      + '.cm-mw-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(20px);z-index:100095;'
      + 'max-width:88vw;background:rgba(22,24,31,.97);color:#fde7d7;border:1px solid rgba(249,115,22,.45);border-radius:14px;'
      + 'padding:11px 16px;font-size:.84rem;line-height:1.5;text-align:center;box-shadow:0 12px 34px rgba(0,0,0,.5);'
      + 'opacity:0;pointer-events:none;transition:.28s ease;}'
      + '.cm-mw-toast.show{opacity:1;transform:translateX(-50%) translateY(0);}'
      + '.cm-mw-privacy{display:flex;align-items:center;gap:8px;font-size:.78rem;font-weight:700;color:#7dd3fc;'
      + 'background:rgba(56,189,248,.10);border:1px solid rgba(56,189,248,.32);border-radius:14px;padding:11px 14px;margin-bottom:12px;}'
      + '.cm-mw-compose{background:linear-gradient(160deg,rgba(30,32,42,.9),rgba(18,19,26,.92));border:1px solid rgba(255,255,255,.10);'
      + 'border-radius:16px;padding:14px;margin-bottom:12px;}'
      + '.cm-mw-chead{display:flex;align-items:center;gap:9px;margin-bottom:10px;}'
      + '.cm-mw-av{width:34px;height:34px;border-radius:50%;object-fit:cover;border:1px solid rgba(255,255,255,.18);background:#20232e;}'
      + '.cm-mw-compose textarea{width:100%;box-sizing:border-box;background:#0b0e14;color:#fff;border:1px solid rgba(255,255,255,.14);'
      + 'border-radius:12px;padding:11px;font-size:.88rem;min-height:64px;resize:vertical;line-height:1.6;}'
      + '.cm-mw-preview{margin-top:10px;position:relative;display:inline-block;}'
      + '.cm-mw-preview img{max-width:100%;max-height:240px;border-radius:12px;display:block;}'
      + '.cm-mw-preview .del{position:absolute;top:6px;right:6px;background:rgba(0,0,0,.6);color:#fff;border:none;border-radius:50%;'
      + 'width:26px;height:26px;cursor:pointer;font-size:.9rem;}'
      + '.cm-mw-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:11px;}'
      + '.cm-mw-actions button{border-radius:999px;padding:9px 16px;font-size:.84rem;font-weight:700;cursor:pointer;}'
      + '.cm-mw-post{background:var(--card,#16181f);border:1px solid rgba(255,255,255,.09);border-radius:16px;padding:15px;margin-bottom:12px;}'
      + '.cm-mw-post-h{display:flex;align-items:center;gap:10px;margin-bottom:10px;}'
      + '.cm-mw-post-h b{font-size:.9rem;}'
      + '.cm-mw-post-h .t{margin-left:auto;font-size:.68rem;color:#6b7280;}'
      + '.cm-mw-body{color:#e5e7eb;font-size:.9rem;white-space:pre-line;line-height:1.6;}'
      + '.cm-mw-img{margin-top:10px;max-width:100%;border-radius:12px;display:block;}'
      + '.cm-mw-bar{display:flex;align-items:center;gap:16px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,.07);}'
      + '.cm-mw-like{background:none;border:none;color:#9ca3af;font-size:.85rem;cursor:pointer;display:flex;align-items:center;gap:5px;}'
      + '.cm-mw-like.on{color:#f472b6;}'
      + '.cm-mw-clist{margin-top:10px;display:flex;flex-direction:column;gap:6px;}'
      + '.cm-mw-cm{font-size:.8rem;color:#cbd5e1;background:rgba(255,255,255,.05);border-radius:9px;padding:7px 10px;}'
      + '.cm-mw-cm b{color:#93c5fd;}'
      + '.cm-mw-cinput{display:flex;gap:8px;margin-top:8px;}'
      + '.cm-mw-cinput input{flex:1;background:#0b0e14;color:#fff;border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:8px 10px;font-size:.8rem;outline:none;}'
      + '.cm-mw-cinput button{background:var(--card2,#1e2029);color:#fff;border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:8px 14px;font-size:.8rem;cursor:pointer;}'
      /* 聊天室對方訊息泡泡頭像（已有樣式，補齊圓形與大小） */
      + '.bubble-row img{width:30px;height:30px;border-radius:50%;object-fit:cover;border:1px solid rgba(255,255,255,.16);background:#20232e;}'
      /* 聊天氣泡排版修正：短句單行、長句自然舒展、對方頭像 32px 垂直對齊 */
      + '.chat-body .bubble-row{align-items:flex-end;}'
      + '.chat-body .bubble-row>div{max-width:none;min-width:0;}'
      + '.chat-body .bubble{max-width:78% !important;width:fit-content;white-space:pre-wrap;word-break:break-word;'
      + 'overflow-wrap:anywhere;line-height:1.5;padding:10px 14px;}'
      + '.chat-body .bubble-row img{width:32px;height:32px;border-radius:50%;object-fit:cover;flex:0 0 auto;align-self:flex-end;}'
      + '.chat-body .bubble-row.mine{justify-content:flex-end;}'
      + '.chat-body .bubble-row.mine .bubble{max-width:78% !important;}'
      /* Maya 示範貼文夜景圖 */
      + '.cm-mw-img{width:100%;}'
      /* 強制展開訊息氣泡（高權重覆寫）：短句務必單行 */
      + '.chat-body .bubble-row .bubble, .chat-body .bubble{width:fit-content !important;max-width:78% !important;min-width:48px !important;'
      + 'white-space:pre-wrap !important;word-break:break-word !important;display:inline-block !important;}'
      + '.chat-body .bubble-row>div{width:fit-content;max-width:78%;}'
      + '.chat-body .bubble-row.mine>div{margin-left:auto;}'
      /* 己方（與對方）訊息氣泡「外層父容器」放寬，4 字短句也能單行 */
      + '.chat-body .bubble-row>div{max-width:82% !important;width:auto !important;}'
      + '.chat-body .bubble-row.mine>div{max-width:82% !important;width:auto !important;margin-left:auto;}';
    var st = document.createElement('style'); st.id = 'cmMwStyle'; st.textContent = css;
    document.head.appendChild(st);
  }

  /* ==========================================================================
     1) 聊天室：永遠顯示對方頭像/暱稱（絕不顯示自己）
     ========================================================================== */
  /* ★ 單一真相：roomId 為身分鎖；prof 為原始配對資料（唯一渲染來源） */
  var partner = { roomId: null, id: null, name: '', avatar: '', prof: null };

  /* 圈層代碼 → 中文名稱（供「🌙 同屬」徽章使用） */
  function circleDisplayName(code) {
    try {
      if (typeof ALL_CIRCLES !== 'undefined' && ALL_CIRCLES && ALL_CIRCLES.length) {
        var c = ALL_CIRCLES.find(function (x) { return x.code === code; });
        if (c) { return c.name; }
      }
    } catch (e) {}
    return code || '生活圈層';
  }

  /* ==========================================================================
     ★ setRoomPartner(prof, roomId) —— 全站唯一允許寫聊天室標題列的地方
       名字、頭像、「🌙 同屬：…」圈層徽章「全部」由同一份配對資料一次寫入，
       且寫入前嚴格比對 String(prof.id) === String(roomPartnerId) 與傳入的 roomId，
       任何身分不符（含跨房 stale 資料）一律直接拒寫。
     ========================================================================== */
  function setRoomPartner(prof, roomId) {
    try {
      if (!prof || roomId == null) { return false; }
      var pid = String(roomId);
      var cur = null;
      try { cur = (typeof roomPartnerId !== 'undefined') ? roomPartnerId : null; } catch (e) { cur = null; }
      if (cur == null || String(cur) !== pid) { return false; }          /* 房間不符 → 拒寫 */
      if (prof.id != null && String(prof.id) !== pid) { return false; }  /* 對象不符 → 拒寫 */

      var nmEl = document.getElementById('roomName');
      if (nmEl) {
        var nm = prof.nickname || '配對對象';
        if (nmEl.textContent !== nm) { nmEl.textContent = nm; }
      }
      var avEl = document.getElementById('roomAvatar');
      if (avEl) {
        var url = avatarOf(prof);
        if (url && avEl.getAttribute('src') !== url) {
          /* ★ 反閃爍：若「同一張圖」先前已載入失敗（phase1_fix 已放上佔位圖），就不再覆寫。
             否則會形成「寫入 URL → 載入失敗 → 兜底佔位圖 → 再寫入 URL」的無限互蓋迴圈
             （實測 5 秒內可達 8 次 src 變動，即使用者看到的頭像閃爍）。 */
          var sameFailed = (avEl.getAttribute('data-cm-imgfail') === '1' && avEl.__cmLastAvatarUrl === url);
          if (!sameFailed) {
            avEl.__cmLastAvatarUrl = url;
            avEl.removeAttribute('data-cm-imgfail');
            avEl.onerror = null;
            avEl.src = url;
          }
        }
      }
      var pillEl = document.getElementById('cmCirclePill');
      if (pillEl) {
        var txt = '🌙 同屬：' + circleDisplayName(prof.home_circle);
        if (pillEl.textContent !== txt) { pillEl.textContent = txt; }
      }
      partner = {
        roomId: pid,
        id: (prof.id != null ? prof.id : pid),
        name: prof.nickname || '配對對象',
        avatar: avatarOf(prof),
        prof: prof
      };
      return true;
    } catch (e) { return false; }
  }

  function removeMeetButtons() {
    try {
      document.querySelectorAll('#screenChatRoom .chat-head button, #screenChatRoom .chat-head .hbtn').forEach(function (b) {
        var t = b.textContent || '';
        if (t.indexOf('見面') !== -1) { b.remove(); }
      });
    } catch (e) {}
  }
  /* 相容舊呼叫點：一律轉呼叫唯一真相函式，並由 roomId 身分鎖擋掉 stale 資料 */
  function applyPartnerToRoom() {
    try {
      if (!partner || !partner.roomId) { return; }
      var cur = null;
      try { cur = (typeof roomPartnerId !== 'undefined') ? roomPartnerId : null; } catch (e) {}
      if (cur == null || String(partner.roomId) !== String(cur)) { return; }   /* ★ 嚴格身分守衛 */
      if (!partner.prof) {
        var p = profileOf(partner.id);
        if (!p) { return; }
        partner.prof = p;
      }
      setRoomPartner(partner.prof, partner.roomId);
    } catch (e) {}
  }

  async function loadPartner(id) {
    /* ★ 先鎖：以 roomId 記錄本次要載入的房間身分 */
    var lock = null;
    try { lock = (typeof roomPartnerId !== 'undefined' && roomPartnerId != null) ? roomPartnerId : id; } catch (e) { lock = id; }
    if (String(lock) !== String(id)) { return; }        /* 房間已切換 → 丟棄本次結果 */

    partner = { roomId: id, id: id, name: '', avatar: '', prof: null };

    var mp = profileOf(id);
    if (mp) { partner.prof = mp; setRoomPartner(mp, id); }

    var sb = getSb();
    if (sb) {
      try {
        var r = await sb.from('users_profile').select('nickname, avatar_url, photo_gallery, home_circle').eq('id', id).single();
        /* await 之後再確認房間沒有被切走（避免慢速回應回來時覆蓋新房間） */
        var cur = null;
        try { cur = (typeof roomPartnerId !== 'undefined') ? roomPartnerId : null; } catch (e) {}
        if (cur == null || String(cur) !== String(id)) { return; }
        if (r && r.data) { setRoomPartner(r.data, id); }
      } catch (e) { console.warn('[moments_wall] partner fetch', e && e.message); }
    }
  }

  /* ★ 供 index.html closeChatRoom() 呼叫：關房時清空外掛狀態，避免 stale 資料污染下一房 */
  window.__cmClearRoomPartner = function () {
    try { partner = { roomId: null, id: null, name: '', avatar: '', prof: null }; } catch (e) {}
  };
  /* ★ 匯出唯一真相寫入器與取資料器（供本檔其他 IIFE ／除錯用） */
  window.__cmSetRoomPartner = setRoomPartner;
  window.__cmRoomPartnerProfile = function (roomId) {
    try {
      if (partner && partner.prof && partner.roomId != null && roomId != null
          && String(partner.roomId) === String(roomId)) { return partner.prof; }
    } catch (e) {}
    try { var mp = profileOf(roomId); if (mp) { return mp; } } catch (e) {}
    return null;
  };

  /* 包裝 openChatRoom / loadMessages */
  function installChatHooks() {
    if (typeof window.openChatRoom === 'function' && !window.openChatRoom.__cmMwWrapped) {
      var _open = window.openChatRoom;
      var w = async function (id, name) {
        /* ★ 先鎖後載：一進房「立即」鎖定本房身分（roomPartnerId = id）並先寫上已知資料，
           之後才 await 原 openChatRoom（其內部含 matches_and_meets 查詢/insert、loadMessages、
           realtime 訂閱等網路往返）。如此徹底消除「等待期間上一個房間的 stale partner 被
           1.2 秒輪詢套用到本房」的跨房污染競態空窗。 */
        try {
          roomPartnerId = id;
          if (name) { roomPartnerName = name; }
          partner = { roomId: id, id: id, name: name || '', avatar: '', prof: null };
          var pre = profileOf(id);
          if (pre) { partner.prof = pre; }
          else if (name) { partner.prof = { id: id, nickname: name, avatar_url: '' }; }
          if (partner.prof) { setRoomPartner(partner.prof, id); }
        } catch (e) {}

        var r = await _open.apply(this, arguments);
        try {
          removeMeetButtons();
          await loadPartner(id);
        } catch (e) {}
        return r;
      };
      w.__cmMwWrapped = true;
      window.openChatRoom = w;
    }
    if (typeof window.loadMessages === 'function' && !window.loadMessages.__cmMwWrapped) {
      var _lm = window.loadMessages;
      var w2 = async function () {
        var r = await _lm.apply(this, arguments);
        try {
          var cur = null;
          try { cur = (typeof roomPartnerId !== 'undefined') ? roomPartnerId : null; } catch (e) {}
          var mine = (partner && partner.roomId != null && cur != null && String(partner.roomId) === String(cur));
          if (mine && partner.prof) {
            var url = avatarOf(partner.prof);
            document.querySelectorAll('#chatMessages .bubble-row:not(.mine) img').forEach(function (im) {
              if (url && im.getAttribute('src') !== url) { im.onerror = null; im.src = url; }
            });
          }
          removeMeetButtons();
          applyPartnerToRoom();
        } catch (e) {}
        return r;
      };
      w2.__cmMwWrapped = true;
      window.loadMessages = w2;
    }
    /* 保險：聊天室開啟時持續確保（避免其他流程重建 DOM）
       ★ 加上嚴格身分守衛：只有 partner.roomId 與目前 roomPartnerId 相符才套用 */
    setInterval(function () {
      try {
        var room = document.getElementById('screenChatRoom');
        if (room && !room.classList.contains('hidden')) {
          removeMeetButtons();
          if (partner.id && partner.roomId != null) {
            var cur = null;
            try { cur = (typeof roomPartnerId !== 'undefined') ? roomPartnerId : null; } catch (e) {}
            if (cur != null && String(partner.roomId) === String(cur)) { applyPartnerToRoom(); }
          }
        }
      } catch (e) {}
    }, 1200);
  }

  /* ==========================================================================
     2) alert 攔截 + 「圈友」預設文字替換
     ========================================================================== */
  function installAlertHook() {
    if (window.alert && window.alert.__cmMwWrapped) { return; }
    var _alert = window.alert;
    var w = function (msg) {
      try {
        if (typeof msg === 'string' && msg.indexOf('見面邀請') !== -1) {
          if (msg.indexOf('配對成功') !== -1 || msg.indexOf('已與') !== -1) {
            msg = '💚 配對成功！已解鎖私訊與彼此個人動態牆。';
          } else {
            msg = msg.replace('並發出 60 分鐘見面邀請！', '已加入你的動態牆好友！').replace(/見面邀請/g, '動態牆');
          }
        }
      } catch (e) {}
      return _alert.call(window, msg);
    };
    w.__cmMwWrapped = true;
    window.alert = w;
  }
  function installChatListHook() {
    if (typeof window.renderChatList !== 'function' || window.renderChatList.__cmMwWrapped) { return; }
    var _r = window.renderChatList;
    var w = async function () {
      var r = await _r.apply(this, arguments);
      try {
        document.querySelectorAll('#messagesList .msg-row').forEach(function (row) {
          var nameEl = row.querySelector('.msg-name'); if (!nameEl) { return; }
          if (nameEl.textContent.trim() === '圈友') {
            var m = (row.getAttribute('onclick') || '').match(/openChatRoom\('([^']+)'/);
            var p = m ? profileOf(m[1]) : null;
            if (p && p.nickname) { nameEl.textContent = p.nickname; }
          }
        });
        document.querySelectorAll('#newMatchesRow .new-card').forEach(function (card) {
          var pEl = card.querySelector('p'); if (!pEl) { return; }
          if (pEl.textContent.trim() === '圈友') {
            var m = (card.getAttribute('onclick') || '').match(/matchCardAction\('([^']+)'/);
            var p = m ? profileOf(m[1]) : null;
            if (p && p.nickname) { pEl.textContent = p.nickname; }
          }
        });
      } catch (e) {}
      return r;
    };
    w.__cmMwWrapped = true;
    window.renderChatList = w;
  }

  /* ==========================================================================
     3) 雙向配對專屬私密動態牆
     ========================================================================== */
  var IMG_MARK = '<<IMG>>';
  var pendingImage = '';

  function parsePost(content) {
    var txt = content || ''; var img = null;
    var i = txt.indexOf(IMG_MARK);
    if (i >= 0) { img = txt.slice(i + IMG_MARK.length); txt = txt.slice(0, i).trim(); }
    return { text: txt, img: img };
  }

  function exifStrip(file) {
    return new Promise(function (resolve, reject) {
      try {
        var reader = new FileReader();
        reader.onload = function (e) {
          var im = new Image();
          im.onload = function () {
            var max = 800, sc = Math.min(1, max / Math.max(im.width, im.height));
            var c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(im.width * sc));
            c.height = Math.max(1, Math.round(im.height * sc));
            c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
            /* Canvas 重繪 → 所有 EXIF（含 GPS 座標）全數剝除 */
            resolve(c.toDataURL('image/jpeg', 0.62));
          };
          im.onerror = reject;
          im.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      } catch (err) { reject(err); }
    });
  }

  function likeKey(pid) { return 'cm_mw_like_' + pid; }
  function cmtKey(pid) { return 'cm_mw_cmts_' + pid; }
  function isLiked(pid) { try { return localStorage.getItem(likeKey(pid)) === '1'; } catch (e) { return false; } }
  function toggleLike(pid) { var v = !isLiked(pid); try { localStorage.setItem(likeKey(pid), v ? '1' : '0'); } catch (e) {} return v; }
  function getComments(pid) { try { return JSON.parse(localStorage.getItem(cmtKey(pid)) || '[]'); } catch (e) { return []; } }
  function addComment(pid, who, text) {
    var arr = getComments(pid); arr.push({ who: who, text: text, ts: Date.now() });
    try { localStorage.setItem(cmtKey(pid), JSON.stringify(arr)); } catch (e) {}
  }

  function buildWallHTML() {
    var me = getProfile() || {};
    var meU = { id: getUid(), nickname: (me && me.nickname) || '深夜圈友', avatar_url: me && me.avatar_url };
    return ''
      + '<div class="cm-mw-privacy">🔒 雙向配對隱私保護：僅已配對好友可互相瀏覽動態牆</div>'
      + '<div class="cm-mw-compose">'
      +   '<div class="cm-mw-chead"><img class="cm-mw-av" src="' + esc(avatarOf(meU)) + '" alt=""><b>' + esc(meU.nickname) + '</b></div>'
      +   '<textarea id="cmMwInput" placeholder="分享此刻心情／生活日常..."></textarea>'
      +   '<div id="cmMwPreview" class="cm-mw-preview hidden"></div>'
      +   '<input type="file" id="cmMwFile" accept="image/*" class="hidden">'
      +   '<div class="cm-mw-actions">'
      +     '<button type="button" class="btn-ghost" id="cmMwPick">📷 上傳照片</button>'
      +     '<button type="button" class="btn-grad" id="cmMwPost">分享此刻</button>'
      +   '</div>'
      + '</div>'
      + '<div id="cmMwList"></div>'
      + '<div id="postsList" style="display:none"></div>';
  }

  function wireCompose() {
    var pick = document.getElementById('cmMwPick');
    var file = document.getElementById('cmMwFile');
    var postBtn = document.getElementById('cmMwPost');
    if (pick && file && !pick.__cmWired) {
      pick.__cmWired = true;
      pick.addEventListener('click', function () { file.click(); });
      file.addEventListener('change', async function () {
        var f = file.files && file.files[0]; if (!f) { return; }
        try {
          pendingImage = await exifStrip(f);
          var pv = document.getElementById('cmMwPreview');
          if (pv) { pv.classList.remove('hidden'); pv.innerHTML = '<img src="' + pendingImage + '" alt="照片預覽"><button class="del" type="button">✕</button>'; pv.querySelector('.del').addEventListener('click', function () { pendingImage = ''; pv.classList.add('hidden'); pv.innerHTML = ''; }); }
          toast('📷 已上傳並自動剝除 GPS／EXIF 座標');
        } catch (e) { toast('照片處理失敗：' + (e && e.message ? e.message : e)); }
      });
    }
    if (postBtn && !postBtn.__cmWired) {
      postBtn.__cmWired = true;
      postBtn.addEventListener('click', publishPost);
    }
  }

  async function publishPost() {
      var sb = getSb(); var uid = getUid();
      if (!sb || !uid) { toast('請先登入帳號！'); return; }
      if (!window.EdgeResilience || typeof window.EdgeResilience.withInFlight !== 'function') return;
      return window.EdgeResilience.withInFlight('cm:moment:' + uid + ':' + (document.getElementById('cmMwInput') ? document.getElementById('cmMwInput').value.trim() : '') + ':' + (pendingImage || ''), function () {
        return publishPostInner();
      }, { cooldownMs: 1500 });
  }
  async function publishPostInner() {
      var sb = getSb(); var uid = getUid();
      if (!sb || !uid) { toast('請先登入帳號！'); return; }
      var input = document.getElementById('cmMwInput');
      var text = input ? input.value.trim() : '';
      if (!text && !pendingImage) { toast('請輸入內容或選擇照片'); return; }
      var ct = text;
      if (pendingImage) { ct = (text ? text + '\n' : '📷 分享了照片\n') + IMG_MARK + pendingImage; }
      var payload = { author_id: uid, circle_code: (getProfile() && getProfile().home_circle) || '', content_text: ct };
      var res = await sb.from('moments_posts').insert(payload);
      if (res && res.error) { toast('發布失敗：' + res.error.message); return; }
      if (window.EdgeResilience) window.EdgeResilience.invalidateRead('moments_posts');
      if (input) { input.value = ''; }
      pendingImage = '';
      var pv = document.getElementById('cmMwPreview'); if (pv) { pv.classList.add('hidden'); pv.innerHTML = ''; }
      toast('✅ 動態已發布到專屬動態牆');
      loadWallPosts();
  }

  async function loadWallPosts() {
    var listEl = document.getElementById('cmMwList'); if (!listEl) { return; }
    var sb = getSb(); var uid = getUid();
    if (!sb || !uid) { listEl.innerHTML = '<div class="cm-mw-post" style="text-align:center;">請先登入</div>'; return; }
    var allow = [uid];
    matchedSet().forEach(function (id) { if (id && id !== uid) { allow.push(id); } });
    var cacheKey = 'cm:moments_posts:moments_wall:' + uid + '|' + allow.slice().sort().join('|');
    var result = window.EdgeResilience && typeof window.EdgeResilience.cachedRead === 'function'
      ? await window.EdgeResilience.cachedRead(cacheKey, function () {
          return sb.from('moments_posts').select('*, users_profile(nickname, avatar_url)').in('author_id', allow).order('created_at', { ascending: false }).limit(40);
        }, 60000)
      : await sb.from('moments_posts').select('*, users_profile(nickname, avatar_url)').in('author_id', allow).order('created_at', { ascending: false }).limit(40);
    var posts = (result && result.data) || [];
    /* ★修復：已徹底移除「Maya 擬真示範子系統」（硬編碼假貼文 ＋ 冒名自動回話），
       動態牆只呈現真實資料，絕不注入任何示範內容。 */
    if (!posts.length) { listEl.innerHTML = '<div class="cm-mw-post" style="text-align:center;color:#9ca3af;">尚無動態，發布第一則貼文與配對好友分享吧！</div>'; return; }
    listEl.innerHTML = posts.map(renderPost).join('');
    wirePostActions();
  }

  function timeAgo(ts) {
    if (!ts) { return ''; }
    var d = new Date(ts), s = Math.floor((Date.now() - d.getTime()) / 1000);
    if (s < 60) { return '剛剛'; }
    if (s < 3600) { return Math.floor(s / 60) + ' 分鐘前'; }
    if (s < 86400) { return Math.floor(s / 3600) + ' 小時前'; }
    return Math.floor(s / 86400) + ' 天前';
  }

  function renderPost(p) {
    var u = p.users_profile || {};
    var parsed = parsePost(p.content_text);
    var img = parsed.img || p.image_url || p.photo_url || null;
    var mine = p.author_id === getUid();
    var liked = isLiked(p.id);
    var cmts = getComments(p.id);
    var cmtHtml = cmts.map(function (c) { return '<div class="cm-mw-cm"><b>' + esc(c.who) + '</b>：' + esc(c.text) + '</div>'; }).join('');
    return ''
      + '<div class="cm-mw-post" data-post="' + esc(p.id) + '">'
      +   '<div class="cm-mw-post-h"><img class="cm-mw-av" src="' + esc(avatarOf(u)) + '" alt="">'
      +     '<b>' + esc(u.nickname || '深夜圈友') + (mine ? '（我）' : '') + '</b><span class="t">' + timeAgo(p.created_at) + '</span></div>'
      +   (parsed.text ? '<div class="cm-mw-body">' + esc(parsed.text) + '</div>' : '')
      +   (img ? '<img class="cm-mw-img" src="' + esc(img) + '" alt="動態照片">' : '')
      +   '<div class="cm-mw-bar">'
      +     '<button type="button" class="cm-mw-like' + (liked ? ' on' : '') + '" data-act="like">' + (liked ? '❤️' : '🤍') + ' <span class="n">' + (liked ? 1 : 0) + '</span></button>'
      +     '<button type="button" class="cm-mw-like" data-act="focus">💬 留言</button>'
      +   '</div>'
      +   '<div class="cm-mw-clist">' + cmtHtml + '</div>'
      +   '<div class="cm-mw-cinput"><input type="text" placeholder="寫下留言..." data-cinput><button type="button" data-act="comment">送出</button></div>'
      + '</div>';
  }

  function wirePostActions() {
    document.querySelectorAll('#cmMwList .cm-mw-post').forEach(function (card) {
      var pid = card.getAttribute('data-post');
      card.querySelectorAll('[data-act]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var act = btn.getAttribute('data-act');
          if (act === 'like') {
            var v = toggleLike(pid);
            btn.classList.toggle('on', v);
            btn.textContent = '';
            btn.innerHTML = (v ? '❤️' : '🤍') + ' <span class="n">' + (v ? 1 : 0) + '</span>';
          } else if (act === 'focus') {
            var inp = card.querySelector('[data-cinput]'); if (inp) { inp.focus(); }
          } else if (act === 'comment') {
            var inp2 = card.querySelector('[data-cinput]');
            var val = inp2 ? inp2.value.trim() : '';
            if (!val) { return; }
            var me = getProfile() || {}; var who = (me && me.nickname) || '我';
            addComment(pid, who, val);
            if (inp2) { inp2.value = ''; }
            refreshPostComments(card, pid);
          }
        });
      });
    });
  }
  function refreshPostComments(card, pid) {
    var cl = card.querySelector('.cm-mw-clist'); if (!cl) { return; }
    cl.innerHTML = getComments(pid).map(function (c) { return '<div class="cm-mw-cm"><b>' + esc(c.who) + '</b>：' + esc(c.text) + '</div>'; }).join('');
  }

  function renderMomentsWall() {
    var screen = document.getElementById('screenPosts'); if (!screen) { return; }
    screen.innerHTML = buildWallHTML();
    wireCompose();
    loadWallPosts();
  }
  function installSwitchHook() {
    if (typeof window.switchSection !== 'function' || window.switchSection.__cmMwWrapped) { return; }
    var _sw = window.switchSection;
    var w = function (sec) {
      var r = _sw.apply(this, arguments);
      if (sec === 'posts') { try { renderMomentsWall(); } catch (e) { console.warn('[moments_wall]', e && e.message); } }
      return r;
    };
    w.__cmMwWrapped = true;
    window.switchSection = w;
  }

  /* ---------------- 啟動 ---------------- */
  function boot() {
    injectStyles();
    installAlertHook();
    installChatHooks();
    installChatListHook();
    installSwitchHook();
    /* 若載入時已在動態分頁，補渲染 */
    try {
      var posts = document.getElementById('screenPosts');
      if (posts && !posts.classList.contains('hidden')) { renderMomentsWall(); }
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

/* ==========================================================================
   聊天室頂級毛玻璃美學升級（暖橘粉微光版）— v20261206_1（數發部長）
   ① 暖橘粉漸層己方氣泡／深色毛玻璃對方氣泡＋單行自然舒展寬度（消除短句折行）
   ② 頂部：在線微光綠點 ＋「同屬生活圈層」共鳴徽章
   ③ 輸入框上方：同圈層破冰話題靈感膠囊列（可橫向滑動）
   ④ 底部：懸浮圓角毛玻璃膠囊輸入列＋圓形暖橘粉漸層送出鈕（iOS 16px 防縮放）
   鐵律：嚴禁修改 index.html 主結構 → 一律以高權重 CSS ＋ DOM 注入實作。
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- 同圈層破冰話題庫 ---------- */
  var ICE = {
    NIGHT_OWL: ['☕ 最近熬夜的提神神物？', '🍜 凌晨兩點還開的口袋宵夜？', '🎧 深夜單曲循環哪首歌？', '🌙 你幾點才真正斷電？'],
    BAR_DINING: ['🍸 最推的一杯調酒是？', '🌃 下班後最常去哪間店放空？', '🎶 有沒有必點的下酒菜？'],
    TECH_DEV: ['💻 最近在寫什麼有趣的專案？', '☕ 咖啡還是能量飲料派？', '🐞 遇過最難解的 bug 是什麼？'],
    MED_SHIFT: ['🏥 今天班表還好嗎？', '😴 輪班後最想做的事？', '🍱 值夜班都吃什麼補能量？'],
    FOODIE_EXPLORE: ['🍜 最近發現的寶藏小店？', '🍰 甜點還是鹹食派？', '🗺️ 口袋名單願意分享一家嗎？'],
    OUTDOOR_CAMP: ['🏕️ 最近一次露營去哪？', '⛰️ 最想挑戰的山是哪座？', '🔥 露營必帶的一樣東西？'],
    FITNESS_GYM: ['🏋️ 一週練幾天？', '🥗 增肌還減脂中？', '🏃 最愛的運動是什麼？'],
    DESIGN_ART: ['🎨 最近在創作什麼？', '🖼️ 有沒有很推的展覽？', '✨ 靈感通常從哪來？'],
    CREATOR_MEDIA: ['🎬 最近在拍什麼內容？', '📸 都用什麼器材？', '🔥 哪支作品你自己最滿意？'],
    ACG_CORE: ['🎮 最近在玩哪款遊戲？', '📺 這季最推的番？', '🕹️ 主機派還是 PC 派？']
  };
  var ICE_GENERIC = ['嗨！看到你也在同個圈層，最近過得如何？', '你週末通常都怎麼充電？', '最近有追什麼劇或影集嗎？', '最近有什麼讓你開心的小事？'];

  function iceFor(code) {
    var list = ICE[code] || [];
    if (list.length < 3) { list = list.concat(ICE_GENERIC); }
    return list.slice(0, 4);
  }

  /* ---------- ① + ④ 高權重 CSS ---------- */
  function injectChatCss() {
    if (document.getElementById('cmChatGlowStyle')) { return; }
    var css = ''
      /* ① 己方（右側）：暖橘粉微光漸層 */
      + '#screenChatRoom .chat-body .bubble.mine,#screenChatRoom .bubble.mine{'
      + 'background:linear-gradient(135deg,#ff7a59 0%,#ff5887 100%) !important;color:#ffffff !important;'
      + 'box-shadow:0 4px 15px rgba(255,107,107,.28) !important;border:none !important;'
      + 'border-radius:18px 18px 4px 18px !important;}'
      /* ① 對方（左側）：深色半透明毛玻璃 */
      + '#screenChatRoom .chat-body .bubble.them,#screenChatRoom .bubble.them{'
      + 'background:rgba(30,41,59,.88) !important;border:1px solid rgba(255,255,255,.1) !important;'
      + 'color:#f8fafc !important;border-radius:18px 18px 18px 4px !important;'
      + '-webkit-backdrop-filter:blur(10px) !important;backdrop-filter:blur(10px) !important;}'
      /* ① 氣泡與外層 flex 子容器強制舒展（短句 100% 單行）
         注意：必須用 #screenChatRoom ID 前綴，否則會被 moments_wall_v2.js 原有的
         `.chat-body .bubble-row .bubble{max-width:78% !important}`（特異度更高）蓋掉而折行。 */
      + '#screenChatRoom .chat-body .bubble-row{max-width:100% !important;}'
      + '#screenChatRoom .chat-body .bubble-row>div{display:flex !important;flex-direction:column !important;'
      + 'width:auto !important;max-width:78% !important;min-width:0 !important;}'
      + '#screenChatRoom .chat-body .bubble-row.mine>div{align-items:flex-end !important;margin-left:auto !important;}'
      + '#screenChatRoom .chat-body .bubble-row:not(.mine)>div{align-items:flex-start !important;}'
      + '#screenChatRoom .chat-body .bubble{width:auto !important;max-width:100% !important;min-width:48px !important;'
      + 'white-space:pre-wrap !important;word-break:break-word !important;overflow-wrap:anywhere !important;'
      + 'line-height:1.55 !important;padding:10px 15px !important;display:inline-block !important;}'
      + '#screenChatRoom .chat-body .bubble-row.mine{justify-content:flex-end !important;}'
      + '#screenChatRoom .chat-body .bubble-time{font-size:11px !important;color:rgba(248,250,252,.5) !important;'
      + 'margin:4px 4px 0 0 !important;align-self:flex-end !important;}'
      /* ② 在線微光綠點 */
      + '#screenChatRoom .chat-head .avatar-wrap{position:relative;display:inline-flex;align-items:center;}'
      + '#screenChatRoom .chat-head .cm-online-dot{position:absolute;right:0;bottom:2px;width:11px;height:11px;border-radius:50%;pointer-events:none;'
      + 'background:#34d399;border:2px solid #0b0f19;box-shadow:0 0 8px rgba(52,211,153,.9);'
      + 'animation:cmPulse 1.8s ease-in-out infinite;}'
      + '@keyframes cmPulse{0%,100%{opacity:1;transform:scale(1);}50%{opacity:.55;transform:scale(.82);}}'
      /* ② 同屬圈層徽章 */
      + '#screenChatRoom .chat-head .nm-wrap{display:flex;flex-direction:column;gap:4px;min-width:0;}'
      + '#screenChatRoom .chat-head .cm-circle-pill{display:inline-block;font-size:11px;line-height:1.4;padding:3px 10px;'
      + 'border-radius:999px;color:#ffd7c9 !important;border:1px solid rgba(255,122,89,.45) !important;'
      + 'background:linear-gradient(135deg,rgba(255,122,89,.22),rgba(255,88,135,.18)) !important;'
      + 'box-shadow:0 0 10px rgba(255,122,89,.25);white-space:nowrap;max-width:58vw;'
      + 'overflow:hidden;text-overflow:ellipsis;}'
      /* ③ 破冰話題膠囊列 */
      + '.cm-ice-row{display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;'
      + 'padding:8px 12px 6px;scrollbar-width:none;}'
      + '.cm-ice-row::-webkit-scrollbar{display:none;}'
      + '.cm-ice{flex:0 0 auto;font-size:12.5px;padding:7px 13px;border-radius:999px;cursor:pointer;'
      + 'color:#ffe4d6;border:1px solid rgba(255,122,89,.35);background:rgba(30,41,59,.75);'
      + '-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);white-space:nowrap;'
      + 'transition:transform .15s ease,background .2s ease;}'
      + '.cm-ice:hover,.cm-ice:active{transform:translateY(-1px);'
      + 'background:linear-gradient(135deg,rgba(255,122,89,.35),rgba(255,88,135,.3));}'
      /* ④ 懸浮圓角毛玻璃膠囊輸入列 */
      + '#screenChatRoom .chat-input-row{display:flex;align-items:center;gap:8px;'
      + 'margin:6px 12px max(12px,env(safe-area-inset-bottom)) !important;'
      + 'padding:6px 6px 6px 16px !important;border-radius:999px !important;'
      + 'background:rgba(15,23,42,.9) !important;border:1px solid rgba(255,122,89,.35) !important;'
      + '-webkit-backdrop-filter:blur(14px) !important;backdrop-filter:blur(14px) !important;'
      + 'box-shadow:0 8px 26px rgba(0,0,0,.35) !important;}'
      + '#screenChatRoom .chat-input-row .input{flex:1;min-width:0;background:transparent !important;border:none !important;'
      + 'color:#f8fafc !important;outline:none !important;font-size:16px !important;padding:8px 0 !important;}'
      + '#screenChatRoom .chat-input-row .send-btn{flex:0 0 auto;width:40px;height:40px;padding:0 !important;'
      + 'border-radius:50% !important;border:none !important;color:#fff !important;font-size:17px !important;'
      + 'line-height:1;cursor:pointer;background:linear-gradient(135deg,#ff7a59 0%,#ff5887 100%) !important;'
      + 'box-shadow:0 4px 14px rgba(255,107,107,.45) !important;}'
      + '@supports (-webkit-touch-callout:none){#screenChatRoom .chat-input-row .input{font-size:16px !important;}}'
      /* ★ 修 C：iOS 安全區域 —— iPhone 全螢幕 PWA（apple-mobile-web-app-status-bar-style=black-translucent
         ＋ viewport-fit=cover）時，網頁內容會延伸到狀態欄/瀏海底下；聊天室為 position:fixed;inset:0
         從 y=0 起算，導致 .chat-head（← 返回／頭像／暱稱／看相簿）被狀態欄蓋掉。
         以 env(safe-area-inset-top) 補上內距，讓整條標題列落在安全區域內。 */
      + '#screenChatRoom .chat-head{padding-top:calc(10px + env(safe-area-inset-top, 0px)) !important;}'
      /* ★ 修 A：聊天室滿版寬 —— .chatroom 的 `inset:0`(right:0) 被 `left:50%` 覆寫，
         導致 <430px 手機上寬度只剩 100%-50% = 半個螢幕。改 right:auto + width:100% 後，
         搭配原 left:50%/translateX(-50%) 會精準置中且滿版（431~860px 平板亦一併修正）。 */
      + '#screenChatRoom{right:auto !important;width:min(100%, 430px) !important;max-width:430px !important;'
      + 'z-index:10000 !important;}'   /* 修 B：高於 .topbar 的 9999 → 聊天室標題列/返回鍵浮現 */
      + '@media (max-width:430px){#screenChatRoom{right:auto !important;width:100% !important;max-width:430px !important;}}';
    var st = document.createElement('style');
    st.id = 'cmChatGlowStyle';
    st.textContent = css;
    document.head.appendChild(st);
  }

  /* ---------- 取得目前對話對象的 profile ---------- */
  function partnerProfile() {
    try {
      if (typeof roomPartnerId !== 'undefined' && roomPartnerId && typeof matchedProfiles !== 'undefined') {
        return matchedProfiles[roomPartnerId] || null;
      }
    } catch (e) {}
    return null;
  }

  /* ---------- ② 頂部裝飾（綠點 ＋ 同屬圈層徽章） ---------- */
  function decorateHeader() {
    var av = document.getElementById('roomAvatar');
    var nm = document.getElementById('roomName');
    if (!av || !nm) { return; }

    /* 頭像包一層 + 綠點 */
    if (!av.parentElement || !av.parentElement.classList.contains('avatar-wrap')) {
      var wrap = document.createElement('span');
      wrap.className = 'avatar-wrap';
      av.parentNode.insertBefore(wrap, av);
      wrap.appendChild(av);
      var dot = document.createElement('span');
      dot.className = 'cm-online-dot';
      dot.title = '在線中';
      wrap.appendChild(dot);
    }

    /* 暱稱包一層 + 同屬圈層徽章 */
    if (!nm.parentElement || !nm.parentElement.classList.contains('nm-wrap')) {
      var nw = document.createElement('div');
      nw.className = 'nm-wrap';
      nm.parentNode.insertBefore(nw, nm);
      nw.appendChild(nm);
      var pill = document.createElement('span');
      pill.className = 'cm-circle-pill';
      pill.id = 'cmCirclePill';
      nw.appendChild(pill);
    }

    /* ★ 名字 / 頭像 /「🌙 同屬」圈層徽章 一律交由唯一真相函式 setRoomPartner() 一次寫入，
       並由其內部的 roomPartnerId 身分守衛擋掉任何 stale／跨房資料。 */
    var cur = null;
    try { cur = (typeof roomPartnerId !== 'undefined') ? roomPartnerId : null; } catch (e) {}
    if (cur != null) {
      var prof = null;
      try { prof = (typeof window.__cmRoomPartnerProfile === 'function') ? window.__cmRoomPartnerProfile(cur) : null; } catch (e) {}
      if (!prof) { prof = partnerProfile(); }
      if (prof) {
        try { if (typeof window.__cmSetRoomPartner === 'function') { window.__cmSetRoomPartner(prof, cur); } } catch (e) {}
      }
    }

    /* 送出鈕改為圓形 ➤ */
    var sb = document.querySelector('#screenChatRoom .send-btn');
    if (sb && sb.textContent.trim() !== '➤') {
      sb.textContent = '➤';
      sb.setAttribute('aria-label', '送出訊息');
    }
  }

  /* ---------- ③ 破冰話題膠囊列 ---------- */
  function decorateIceRow() {
    var room = document.getElementById('screenChatRoom');
    var inputRow = room && room.querySelector('.chat-input-row');
    if (!room || !inputRow) { return; }
    return;

    var prof = partnerProfile() || {};
    var code = prof.home_circle || null;
    var topics = iceFor(code);

    var row = document.getElementById('cmIceRow');
    if (!row) {
      row = document.createElement('div');
      row.id = 'cmIceRow';
      row.className = 'cm-ice-row';
      inputRow.parentNode.insertBefore(row, inputRow);
    }
    var sig = topics.join('|');
    if (row.dataset.sig !== sig) {
      row.dataset.sig = sig;
      row.innerHTML = topics.map(function (t) {
        return '<button type="button" class="cm-ice" data-t="' + t.replace(/"/g, '&quot;') + '">' + t + '</button>';
      }).join('');
      row.onclick = function (ev) {
        var b = ev.target.closest ? ev.target.closest('.cm-ice') : null;
        if (!b) { return; }
        var inp = document.getElementById('chatInput');
        if (!inp) { return; }
        inp.value = b.getAttribute('data-t') || b.textContent || '';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.focus();
        try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {}
      };
    }
  }

  var __cmDecorating = false;
  function decorate() {
    if (__cmDecorating) { return; }          /* 防重入：避免 observer 迴圈 */
    __cmDecorating = true;
    try { decorateHeader(); } catch (e) {}
    try { decorateIceRow(); } catch (e) {}
    __cmDecorating = false;
  }

  /* ---------- 掛勾：開啟聊天室後自動裝飾 ＋ DOM 變動補裝飾 ---------- */
  function installHooks() {
    if (typeof window.openChatRoom === 'function' && !window.openChatRoom.__cmGlowHooked) {
      var _open = window.openChatRoom;
      var wrapped = async function () {
        var r = await _open.apply(this, arguments);
        decorate();
        setTimeout(decorate, 350);   /* 等 loadMessages 渲染完 */
        return r;
      };
      wrapped.__cmGlowHooked = true;
      window.openChatRoom = wrapped;
    }

    var room = document.getElementById('screenChatRoom');
    if (room && !room.__cmGlowObserver) {
      room.__cmGlowObserver = new MutationObserver(function () {
        if (!room.classList.contains('hidden')) { decorate(); }
      });
      /* 僅監看 #screenChatRoom 的 class（hidden 切換）。
         切勿監看 childList —— decorate() 自身的 DOM 寫入會再次觸發 observer，
         形成無限迴圈並卡死主執行緒（實測會讓整頁 hang）。 */
      room.__cmGlowObserver.observe(room, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function boot() {
    injectChatCss();
    installHooks();
    decorate();
    /* 保險：外掛較晚載入時，補掛一次 */
    setTimeout(function () { injectChatCss(); installHooks(); decorate(); }, 800);
    setTimeout(function () { installHooks(); decorate(); }, 2200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

/* ==========================================================================
   聊天室「極簡置中日期分隔標記」— v20261206_6（數發部長）
   規則：以 Asia/Taipei 的 YYYY-MM-DD 分組，每日僅在「該日首則氣泡上方」插入一次置中膠囊：
        今天／昨天／M月D日（跨年顯示 YYYY年M月D日）；氣泡本身不顯示細碎 HH:MM。
   鐵律：嚴禁修改 index.html 主結構 → 以包裝 loadMessages ＋ DOM 注入實作。
   ========================================================================== */
(function () {
  'use strict';

  function sb() { try { return sbClient; } catch (e) { return window.sbClient || null; } }

  var TPE = 'Asia/Taipei';

  /* 轉為用戶當地時區的 YYYY-MM-DD */
  function keyOf(d) {
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || TPE;
      return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (e) {
      var t = new Date(d.getTime() + 8 * 3600 * 1000);   /* UTC+8 後備 */
      var mm = String(t.getUTCMonth() + 1); if (mm.length < 2) { mm = '0' + mm; }
      var dd = String(t.getUTCDate()); if (dd.length < 2) { dd = '0' + dd; }
      return t.getUTCFullYear() + '-' + mm + '-' + dd;
    }
  }

  function labelOf(key) {
    var now = new Date();
    var todayKey = keyOf(now);
    var yestKey = keyOf(new Date(now.getTime() - 86400000));
    if (key === todayKey) { return '今天'; }
    if (key === yestKey) { return '昨天'; }
    var p = String(key).split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    return (y === +todayKey.split('-')[0]) ? (m + '月' + d + '日') : (y + '年' + m + '月' + d + '日');
  }

  function injectCss() {
    if (document.getElementById('cmDateSepStyle')) { return; }
    var st = document.createElement('style');
    st.id = 'cmDateSepStyle';
    st.textContent = '#screenChatRoom .cm-date-sep{display:block;width:fit-content;margin:12px auto;'
      + 'font-size:11px;line-height:1.4;color:rgba(255,255,255,.5);background:rgba(255,255,255,.06);'
      + 'padding:3px 12px;border-radius:999px;text-align:center;user-select:none;white-space:nowrap;}';
    document.head.appendChild(st);
  }

  async function decorateDates() {
    var box = document.getElementById('chatMessages');
    if (!box) { return; }
    var mid = (typeof activeMatchId !== 'undefined') ? activeMatchId : null;
    if (!mid) { return; }
    var c = sb();
    if (!c) { return; }

    var res = null;
    try {
      res = await c.from('private_messages').select('created_at').eq('match_id', mid).order('created_at', { ascending: true });
    } catch (e) { return; }
    var rows = res && res.data;
    if (!Array.isArray(rows) || !rows.length) { return; }

    /* 重繪保險：先清掉舊標記 */
    Array.prototype.forEach.call(box.querySelectorAll('.cm-date-sep'), function (n) { n.remove(); });

    var bubbles = box.querySelectorAll('.bubble-row');
    if (bubbles.length !== rows.length) {
      console.info('[moments_wall] date-sep 略過：訊息數不符 rows=' + rows.length + ' bubbles=' + bubbles.length);
      return;
    }

    var last = null;
    for (var i = 0; i < bubbles.length; i++) {
      var dt = new Date(rows[i] && rows[i].created_at);
      if (isNaN(dt.getTime())) { continue; }
      var k = keyOf(dt);
      if (k === last) { continue; }          /* 同一天只插一次 */
      last = k;
      var sep = document.createElement('div');
      sep.className = 'cm-date-sep';
      sep.textContent = labelOf(k);
      bubbles[i].parentNode.insertBefore(sep, bubbles[i]);
    }
  }

  function install() {
    if (typeof window.loadMessages === 'function' && !window.loadMessages.__cmDateSep) {
      var _lm = window.loadMessages;
      var w = async function () {
        var r = await _lm.apply(this, arguments);
        try { await decorateDates(); } catch (e) {}
        return r;
      };
      w.__cmDateSep = true;
      window.loadMessages = w;
    }
  }

  function boot() {
    injectCss();
    install();
    setTimeout(function () { install(); }, 800);
    setTimeout(function () { install(); }, 2200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
