/* ==========================================================================
   moments_wall_v2.js  —  階段四：聊天室頭像修正 + 清除見面邀請 + 配對解鎖動態牆
   v20261205_1   （數發部長）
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
  var partner = { id: null, name: '', avatar: '' };

  function removeMeetButtons() {
    try {
      document.querySelectorAll('#screenChatRoom .chat-head button, #screenChatRoom .chat-head .hbtn').forEach(function (b) {
        var t = b.textContent || '';
        if (t.indexOf('見面') !== -1) { b.remove(); }
      });
    } catch (e) {}
  }
  function applyPartnerToRoom() {
    try {
      var a = document.getElementById('roomAvatar');
      if (a && partner.id && partner.avatar) { a.onerror = null; a.src = partner.avatar; }
      var n = document.getElementById('roomName');
      if (n && partner.name && partner.name !== '圈友') { n.textContent = partner.name; }
    } catch (e) {}
  }
  async function loadPartner(id) {
    partner = { id: id, name: '', avatar: '' };
    var mp = profileOf(id);
    if (mp) { partner.name = mp.nickname || ''; partner.avatar = avatarOf(mp); }
    var sb = getSb();
    if (sb) {
      try {
        var r = await sb.from('users_profile').select('nickname, avatar_url, photo_gallery').eq('id', id).single();
        if (r && r.data) {
          partner.name = r.data.nickname || partner.name || '配對對象';
          partner.avatar = avatarOf(r.data);
        }
      } catch (e) { console.warn('[moments_wall] partner fetch', e && e.message); }
    }
    if (!partner.name) { partner.name = partner.name || '配對對象'; }
    applyPartnerToRoom();
  }

  /* 包裝 openChatRoom / loadMessages */
  function installChatHooks() {
    if (typeof window.openChatRoom === 'function' && !window.openChatRoom.__cmMwWrapped) {
      var _open = window.openChatRoom;
      var w = async function (id, name) {
        var r = await _open.apply(this, arguments);
        try {
          removeMeetButtons();
          if (name) { partner = { id: id, name: name, avatar: '' }; }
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
          document.querySelectorAll('#chatMessages .bubble-row:not(.mine) img').forEach(function (im) {
            if (partner.avatar) { im.onerror = null; im.src = partner.avatar; }
          });
          removeMeetButtons();
          applyPartnerToRoom();
        } catch (e) {}
        return r;
      };
      w2.__cmMwWrapped = true;
      window.loadMessages = w2;
    }
    /* 保險：聊天室開啟時持續確保（避免其他流程重建 DOM） */
    setInterval(function () {
      try {
        var room = document.getElementById('screenChatRoom');
        if (room && !room.classList.contains('hidden')) {
          removeMeetButtons();
          if (partner.id) { applyPartnerToRoom(); }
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
    var input = document.getElementById('cmMwInput');
    var text = input ? input.value.trim() : '';
    if (!text && !pendingImage) { toast('請輸入內容或選擇照片'); return; }
    var ct = text;
    if (pendingImage) { ct = (text ? text + '\n' : '📷 分享了照片\n') + IMG_MARK + pendingImage; }
    var payload = { author_id: uid, circle_code: (getProfile() && getProfile().home_circle) || '', content_text: ct };
    var res = await sb.from('moments_posts').insert(payload);
    if (res && res.error) { toast('發布失敗：' + res.error.message); return; }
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
    var res = await sb.from('moments_posts').select('*, users_profile(nickname, avatar_url)').in('author_id', allow).order('created_at', { ascending: false }).limit(40);
    var posts = (res && res.data) || [];
    var mayaId = findMayaId();
    var mayaHasPost = mayaId && posts.some(function (p) {
      return p.author_id === mayaId || (p.users_profile && /maya/i.test(p.users_profile.nickname || ''));
    });
    var demoHtml = (mayaId && !mayaHasPost) ? renderDemoMayaPost(mayaId) : '';
    if (!posts.length && !demoHtml) { listEl.innerHTML = '<div class="cm-mw-post" style="text-align:center;color:#9ca3af;">尚無動態，發布第一則貼文與配對好友分享吧！</div>'; return; }
    listEl.innerHTML = demoHtml + posts.map(renderPost).join('');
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

  /* ==========================================================================
     4) Maya 🌙 自動擬真雙向對話 + 示範貼文（僅暱稱含 Maya 的測試對象）
     ========================================================================== */
  var NIGHT_IMG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">'
    + '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070b1f"/><stop offset="0.55" stop-color="#141a3d"/><stop offset="1" stop-color="#2a1e3d"/></linearGradient>'
    + '<radialGradient id="m" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fdf3d3"/><stop offset="1" stop-color="#f6e3a1"/></radialGradient></defs>'
    + '<rect width="640" height="360" fill="url(#s)"/>'
    + '<circle cx="505" cy="82" r="40" fill="url(#m)" opacity="0.5"/>'
    + '<circle cx="505" cy="82" r="30" fill="url(#m)"/>'
    + '<circle cx="492" cy="74" r="26" fill="#141a3d" opacity="0.92"/>'
    + '<g fill="#ffffff" opacity="0.75"><circle cx="80" cy="60" r="1.6"/><circle cx="180" cy="40" r="1.2"/><circle cx="260" cy="90" r="1.4"/><circle cx="360" cy="55" r="1.2"/><circle cx="580" cy="120" r="1.4"/><circle cx="140" cy="120" r="1.1"/><circle cx="430" cy="45" r="1.3"/><circle cx="600" cy="50" r="1.1"/></g>'
    + '<g fill="#0a0f26"><rect x="30" y="205" width="62" height="155"/><rect x="102" y="165" width="72" height="195"/><rect x="184" y="228" width="56" height="132"/>'
    + '<rect x="250" y="140" width="84" height="220"/><rect x="344" y="200" width="60" height="160"/><rect x="414" y="176" width="78" height="184"/>'
    + '<rect x="502" y="236" width="60" height="124"/><rect x="572" y="196" width="52" height="164"/></g>'
    + '<g fill="#ffd98a" opacity="0.9"><rect x="116" y="185" width="9" height="9"/><rect x="140" y="185" width="9" height="9"/><rect x="116" y="215" width="9" height="9"/><rect x="140" y="245" width="9" height="9"/>'
    + '<rect x="266" y="165" width="9" height="9"/><rect x="292" y="165" width="9" height="9"/><rect x="266" y="205" width="9" height="9"/><rect x="312" y="235" width="9" height="9"/><rect x="292" y="275" width="9" height="9"/>'
    + '<rect x="430" y="196" width="9" height="9"/><rect x="456" y="226" width="9" height="9"/><rect x="430" y="256" width="9" height="9"/>'
    + '<rect x="586" y="216" width="9" height="9"/><rect x="586" y="246" width="9" height="9"/><rect x="44" y="225" width="9" height="9"/><rect x="44" y="255" width="9" height="9"/></g>'
    + '</svg>'
  );

  function findMayaId() {
    try {
      var mp = (typeof matchedProfiles !== 'undefined' && matchedProfiles) ? matchedProfiles : (window.matchedProfiles || {});
      for (var k in mp) { if (mp[k] && /maya/i.test(mp[k].nickname || '')) { return k; } }
    } catch (e) {}
    if (partner && partner.id && /maya/i.test(partner.name || '')) { return partner.id; }
    return null;
  }
  function isMayaPartner() {
    if (partner && partner.id && /maya/i.test(partner.name || '')) { return true; }
    try { if (typeof roomPartnerName !== 'undefined' && /maya/i.test(roomPartnerName || '')) { return true; } } catch (e) {}
    var p = profileOf(partner.id);
    if (p && /maya/i.test(p.nickname || '')) { return true; }
    return false;
  }

  function renderDemoMayaPost(mayaId) {
    var u = profileOf(mayaId) || (partner && partner.id === mayaId ? { nickname: partner.name, avatar_url: partner.avatar } : {}) || {};
    if (!u.nickname) { u.nickname = 'Maya 🌙'; }
    var pid = 'demo-maya-1';
    var text = '🌙 深夜兩點的台中，還醒著的人都有故事。剛結束大夜班的路上，總覺得這樣的夜色特別適合沉澱。'
             + '如果你也還沒睡，來說聲嗨吧，或分享一下你今晚在忙什麼 ☕';
    var liked = isLiked(pid); var cmts = getComments(pid);
    var cmtHtml = cmts.map(function (c) { return '<div class="cm-mw-cm"><b>' + esc(c.who) + '</b>：' + esc(c.text) + '</div>'; }).join('');
    return ''
      + '<div class="cm-mw-post" data-post="' + pid + '">'
      +   '<div class="cm-mw-post-h"><img class="cm-mw-av" src="' + esc(avatarOf(u)) + '" alt="">'
      +     '<b>' + esc(u.nickname) + '</b><span class="t">深夜微光・今晚</span></div>'
      +   '<div class="cm-mw-body">' + esc(text) + '</div>'
      +   '<img class="cm-mw-img" src="' + esc(NIGHT_IMG) + '" alt="深夜微光夜景">'
      +   '<div class="cm-mw-bar">'
      +     '<button type="button" class="cm-mw-like' + (liked ? ' on' : '') + '" data-act="like">' + (liked ? '❤️' : '🤍') + ' <span class="n">' + (liked ? 1 : 0) + '</span></button>'
      +     '<button type="button" class="cm-mw-like" data-act="focus">💬 留言</button>'
      +   '</div>'
      +   '<div class="cm-mw-clist">' + cmtHtml + '</div>'
      +   '<div class="cm-mw-cinput"><input type="text" placeholder="寫下留言..." data-cinput><button type="button" data-act="comment">送出</button></div>'
      + '</div>';
  }

  /* Maya 一般對話隨機回覆庫（6 組），以 lastReplyIdx 確保連續不跳針重複 */
  var MAY_GENERIC = [
    '哈哈深夜同好最懂這種感覺 ☕ 我也是越晚越有靈感～你平常這個時間都在做些什麼呢？',
    '突然覺得深夜能遇到同頻的人特別難得 🌙 你都靠什麼提神呀？手沖咖啡還是音樂？',
    '我也是！白天想不到的事，半夜反而特別清楚 ✨ 你今天過得還好嗎？',
    '大夜班的節奏真的很特別，安靜的時候反而最有溫度 🌌 你喜歡這種作息嗎？',
    '看到你的回覆，覺得今晚不那麼寂寞了 🌙 你平常放假都怎麼安排呢？',
    '深夜聊天的感覺就是比較真誠 ✨ 你是本來就晚睡，還是工作比較晚收攤呀？'
  ];
  var lastReplyIdx = -1;
  function pickGeneric() {
    if (MAY_GENERIC.length === 1) { lastReplyIdx = 0; return MAY_GENERIC[0]; }
    var i;
    do { i = Math.floor(Math.random() * MAY_GENERIC.length); } while (i === lastReplyIdx);
    lastReplyIdx = i;
    return MAY_GENERIC[i];
  }

  function mayaReply(text) {
    var t = (text || '').toLowerCase();
    if (/機器人|真人|是真人|bot|robot|機器/.test(t)) {
      return '哈哈被你發現我在值大夜班啦 🌙 雖然是測試陪聊模式，但深夜微光圈層的溫暖是真的喔！你平時大概幾點睡？';
    }
    if (/收得到|在嗎|在不在|聽得到|有人嗎|訊號/.test(t)) {
      return '收得到！訊號滿格 ✨ 剛泡好一杯熱茶，你今晚也還沒睡嗎？';
    }
    if (/音樂|music|suno|歌|曲風|耳機/.test(t)) {
      return '我超愛深夜戴耳機聽療癒系音樂！對了，你喜歡哪種曲風？下次也可以發在圈圈動態分享～';
    }
    if (/台中|宵夜|吃|美食|晚餐|餓|咖啡/.test(t)) {
      return '深夜肚子餓真的最考驗意志力 😂 台中凌晨還開著的暖胃小店真的超珍貴！';
    }
    if (/maya|你是|是不是|名字/.test(t)) {
      return '嗨！對呀我是 Maya 🌙 剛剛看到我們都在深夜微光圈層，好巧！你平時也常這麼晚睡嗎？';
    }
    return pickGeneric();
  }

  var mayaTimer = null;
  function scheduleMayaReply(userText) {
    if (mayaTimer) { clearTimeout(mayaTimer); }
    mayaTimer = setTimeout(async function () {
      try {
        var sb = getSb();
        var mid = (typeof activeMatchId !== 'undefined') ? activeMatchId : null;
        var mayaId = (partner && partner.id) || findMayaId();
        if (!sb || !mid || !mayaId) { return; }
        var reply = mayaReply(userText);
        var res = await sb.from('private_messages').insert({ match_id: mid, sender_id: mayaId, content: reply });
        if (res && res.error) { console.warn('[moments_wall] Maya auto-reply 寫入失敗（RLS？）:', res.error.message); return; }
        if (typeof window.loadMessages === 'function') { await window.loadMessages(); }
      } catch (e) { console.warn('[moments_wall] maya reply ex', e && e.message); }
    }, 1500);
  }

  function installMayaAutoReply() {
    if (typeof window.sendMessage !== 'function' || window.sendMessage.__cmMayaWrapped) { return; }
    var _send = window.sendMessage;
    var w = async function () {
      var inEl = document.getElementById('chatInput');
      var before = inEl ? inEl.value.trim() : '';
      var r = await _send.apply(this, arguments);
      try {
        var after = inEl ? inEl.value.trim() : '';
        var sent = !!before && after === '';   /* 原函式成功送出後會清空輸入框 */
        if (sent && isMayaPartner()) { scheduleMayaReply(before); }
      } catch (e) {}
      return r;
    };
    w.__cmMayaWrapped = true;
    window.sendMessage = w;
  }

  /* ---------------- 啟動 ---------------- */
  function boot() {
    injectStyles();
    installAlertHook();
    installChatHooks();
    installChatListHook();
    installSwitchHook();
    installMayaAutoReply();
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
      + '#screenChatRoom .chat-head .cm-online-dot{position:absolute;right:0;bottom:2px;width:11px;height:11px;border-radius:50%;'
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
      + '#screenChatRoom{right:auto !important;width:100% !important;'
      + 'z-index:10000 !important;}'   /* 修 B：高於 .topbar 的 9999 → 聊天室標題列/返回鍵浮現 */
      + '@media (max-width:430px){#screenChatRoom{right:auto !important;width:100% !important;}}';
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

    var p = document.getElementById('cmCirclePill');
    if (p) {
      var prof = partnerProfile() || {};
      var code = prof.home_circle || null;
      var name = code;
      try {
        if (typeof ALL_CIRCLES !== 'undefined') {
          var c = ALL_CIRCLES.find(function (x) { return x.code === code; });
          if (c) { name = c.name; }
        }
      } catch (e) {}
      var _txt = '🌙 同屬：' + (name || '生活圈層');
      if (p.textContent !== _txt) { p.textContent = _txt; }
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

  /* 轉為台灣時區的 YYYY-MM-DD */
  function keyOf(d) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: TPE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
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
