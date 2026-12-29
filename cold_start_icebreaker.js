/* ============================================================================
   cold_start_icebreaker.js — v20261229_2
   CircleMatch / Dating_MVP 獨立水密隔艙外掛

   範圍：
     ① 冷啟動空狀態：#vnEmptyGuidance 動態重建、同城/跨城備援、清 f.circle 漏洞
     ② 配對即自由開聊：包裝 openChatRoom / sendMessage，不再以 pending/greeting 阻斷
     ③ 圈層破冰任務卡：CIRCLE_ICEBREAKERS（全 36 圈 × 3 句）＋ 輸入框上方膠囊

   鐵律：
     - 不修改 Auth / OAuth / index.html 既有核心函式邏輯；只包裝外部入口。
     - 配對後直接開聊與自由發送；chat_opt_ins 僅保留舊狀態資料，不再阻斷 UI。
     - 若 chat_opt_ins / RPC 尚未建立（42P01 / PGRST205 / PGRST202），自動降級為舊模式，不阻斷使用。
     - 破冰膠囊只填入 input + focus，不自動送出；可換一組或關閉。
============================================================================ */
(function () {
  'use strict';

  if (window.__cmColdStartLoaded) return;
  window.__cmColdStartLoaded = true;

  var VERSION = '20261229_2';
  var LS_FILTERS = 'cm_vn_filters';
  var LABEL_WAIT = '💌 等待對方點頭';
  var LABEL_INVITE = '💌 新的破冰邀請';
  var FALLBACK_ICEBREAKERS = [
    '最近一次讓你眼睛一亮的事是什麼？',
    '如果今天沒有工作，你想去哪裡？',
    '你現在的作息儀式是什麼？'
  ];

  /* 全 36 圈 × 3 句；key 與 index.html ALL_CIRCLES 一致 */
  var CIRCLE_ICEBREAKERS = {
    "FOOD_COFFEE": [
      "你週一到五的固定咖啡是？可以推薦一間只喝不逗的小店嗎？",
      "如果想找一間安靜坐兩小時的咖啡店，你會選哪種氛圍？",
      "咖啡要什麼醇厚，什麼酸爽？你是哪一種？",
    ],
    "FOOD_DESERT": [
      "甜點與咖啡的搭配，你最常點什麼組合？",
      "最近一次吃到讓你開心的甜點是什麼？",
      "如果只剩一張甜點券，你選蛋糕、布丁還是塔子？",
    ],
    "FOOD_ALLEY": [
      "巷弄小店裡，哪一道菜最讓你記憶深刻？",
      "晚餐想吃湯、炒菜還是麵食？你今天的狀態是哪一種？",
      "在小店吃，通常會點兩個品嘗比較還是主菜夠飽？",
    ],
    "FOOD_VEGAN": [
      "吃素之後，最常跑的餐廳是什麼類型？",
      "你日常的植物蛋白主力是什麼？",
      "想找一家既好吃又方便的素食店，你看重什麼？",
    ],
    "SPORT_BADMINTON": [
      "你的打球風格是重砲、流還是防守反擊？",
      "加油打到輸都想再打，還是打完就想回家吃飽？",
      "羽球場一定要找固定搭檔，臨時加席也行？",
    ],
    "SPORT_TENNIS": [
      "你打網球是重視比賽，還是休閒散步？",
      "場地、球鞋還是球頭的話，你的優先順序是什麼？",
      "打完網球想接個飲料，還是直接回家補能量？",
    ],
    "SPORT_GYM": [
      "你的訓練日常是重肌肉、燃脂，還是保持習慣？",
      "健身房一定要計劃完，還是邊練邊想？",
      "練完以後的獎勵是蛋白粉、熱餐，還是洗臉房？",
    ],
    "SPORT_CLIMBING": [
      "你愛的是壁爐力量、岩場探險，還是攀岩室的趣味挑戰？",
      "爬完後最想做什麼？吃泡麵、休息，還是拍照？",
      "搭檔會意的是同樣愛爬，還是能耐心等你休息？",
    ],
    "MOVIE_DRAMA": [
      "最近一部讓你停屍起身的電影或劇是？",
      "你看故事偏好緊張懸念、溫馨日常，還是輕鬆喜劇？",
      "看完想立刻聊劇情，還是先泡個熱水壓放平？",
    ],
    "INDIE_MUSIC": [
      "你最近在聽哪個樂團或歌曲？可以推薦一首嗎？",
      "現場演唱會、音樂節，還是家裡輕鬆聆聽？",
      "你聽音樂時會邊玩邊聽，還是需要專注？",
    ],
    "ACG_GAMING": [
      "最近玩的遊戲是需要策略、輕鬆休閒，還是敘事？",
      "你是手機遊戲玩家，還是主機/電玩桌遊派？",
      "想和對方一起玩的合作遊戲是什麼？",
    ],
    "PODCAST_TALK": [
      "你最近聽的 podcast 話題是什麼？",
      "通勤或睡前想聽輕鬆節目，還是深度長節目？",
      "如果你主播一個節目，想談什麼？",
    ],
    "TECH_NOMAD": [
      "你的遠端工作/旅遊日常是什麼樣子？",
      "想去哪個城市工作一周？為什麼？",
      "網路、咖啡、住宿，你的工作時落點優先？",
    ],
    "SPORT_HIKING": [
      "你喜歡短步日遊，還是長距離登山？",
      "出發前必備的三樣東西是什麼？",
      "爬完後想吃高山餐，還是直接回都市放鬆？",
    ],
    "FAMILY_CAMPING": [
      "露營一定要帳篷，還是車房/露地休閒也行？",
      "你準備的招待食物是什麼？",
      "露營最重要的是景色、食物，還是與人相處的時光？",
    ],
    "TECH_GADGET": [
      "你最近換/買的科技產品是什麼？值得推薦嗎？",
      "你對新設備的興趣是體驗、評測，還是實用？",
      "如果只能保留一個裝置，你會選什麼？",
    ],
    "LIFE_BOARDGAME": [
      "你最喜歡的桌遊類型是策略、派對，還是敘事？",
      "線上桌遊還是市面桌遊更方便？",
      "想找人一起玩的熱門遊戲是？",
    ],
    "LIFE_MEETUP": [
      "你興趣揪團偏好戶外、餐飲，還是室內活動？",
      "一個人的聚會 vs 小團體，你更輕鬆？",
      "想組織一次什麼主題的同城聚會？",
    ],
    "LIFE_HANDMADE": [
      "你手作的作品是什麼？從哪開始的？",
      "你喜歡材料探索，還是經典配方反覆做？",
      "做完作品最開心的是完成感，還是能送人？",
    ],
    "LIFE_VOLUNTEER": [
      "你參與的志工/公益活動是什麼？",
      "你想用時間幫助的對象是誰？",
      "做公益時最有成就感的時刻是什麼？",
    ],
    "TECH_FREELANCE": [
      "你的工作類型與常見工作節奏？",
      "專案忙碌時，怎麼整理優先序？",
      "最近學了一個可以用在工作上的小技能？",
    ],
    "TECH_CAFE": [
      "你的充電地圖有哪些固定咖啡店/創空間？",
      "在咖啡店工作，環境最重要是安靜、電力，還是氛圍？",
      "想找一家能待一整天的角落，你看重什麼？",
    ],
    "TECH_AI": [
      "你最近用 AI 做過最有趣的事？",
      "你對 AI 工具的樂觀/疑慮是什麼？",
      "如果 AI 幫你做一件無聊的事，你會選哪？",
    ],
    "TECH_STARTUP": [
      "你的專案/公司階段是什麼？",
      "現在最耗你的資源是人、時間，還是決策？",
      "想和對方聊聊哪個創業/產品議題？",
    ],
    "CAMPUS_LIFE": [
      "你的校園/大專日常作息？",
      "最容易讓你忘記吃飯的時段是什麼？",
      "想找同樣在校園/制度裡的朋友，做些什麼？",
    ],
    "GRAD_RESEARCH": [
      "你的研究/專題方向是什麼？",
      "文獻/實驗/資料，最耗你的部分是哪一段？",
      "想找人一起盯圖表或改寫的浪漫？",
    ],
    "EXAM_STUDY": [
      "現在你的狀態是超頻、低電量，還是穩定輸出？",
      "拖到今晚才開始的狀態，怎麼撐到明天？",
      "考前一定要有的自我安慰/口號是什麼？",
    ],
    "CAREER_SHIFT": [
      "你想轉的領域是什麼？原因是什麼？",
      "現在最大的未知/阻力是什麼？",
      "你會先試做、補證照，還是先找人聊？",
    ],
    "PET_DAILY": [
      "你的毛孩今天怎麼樣？",
      "你是貪食主宰，還是自主飲食派？",
      "和毛孩相處，最讓你會心一笑的事？",
    ],
    "PET_MEDICAL": [
      "你家毛孩的常見照顧流程？",
      "體檢/疫苗/甲狀腺等，你有固定計畫嗎？",
      "想和懂毛孩健康的人聊聊，哪種議題？",
    ],
    "PET_PARK": [
      "你的毛孩最喜歡公園的什麼？",
      "散步路線、時間，固定還是隨心？",
      "看到其他毛孩，你的狗/貪心反應？",
    ],
    "PET_FRIENDLY": [
      "你希望毛孩在社交中是友善、穩定，還是能逗趣味？",
      "寄養/住家/分居，你的安排是什麼？",
      "想和同樣珍重毛孩的人聊聊？",
    ],
    "NIGHT_OWL": [
      "深夜還沒睡，最近有什麼讓你放鬆的小事？",
      "深夜便利店最想買的東西是什麼？",
      "最近看完/聽完讓你停屍起身的作品是？",
    ],
    "FOOD_NIGHT": [
      "深夜最想吃的東西是？",
      "你晚餐會撐到幾點？",
      "夜市/便當/自煮，你的夜晚選擇？",
    ],
    "SPORT_CYCLING": [
      "你騎的是通勤、夜騎，還是長距離？",
      "最愛的路線或地區？",
      "騎完的補給是飲料、餐，還是泡個澡？",
    ],
    "LIFE_PHOTO": [
      "你最喜歡拍什麼？人、景，還是日常細節？",
      "晚間街燈/霧/建物，你的構圖偏好？",
      "想和有同樣拍手感的人聊聊？",
    ],
  };

  var statusCache = new Map();
  var booted = false;
  var originalOpenChatRoom = null;
  var originalSendMessage = null;
  var originalRenderChatList = null;
  var degraded = false;
  var degradeReason = '';
  var iceBar = null;
  var iceBarDismissedFor = null;
  var uiBusy = false;
  var uiTimer = null;

  /* ---------------------------- 工具 ---------------------------- */

  function me() {
    try {
      if (typeof currentUser !== 'undefined') return currentUser || null;
    } catch (e) { /* ignore */ }
    return window.currentUser || null;
  }

  function profile() {
    try {
      if (typeof currentProfile !== 'undefined') return currentProfile || null;
    } catch (e) { /* ignore */ }
    return window.currentProfile || null;
  }

  function db() {
    try {
      if (typeof sbClient !== 'undefined') return sbClient || null;
    } catch (e) { /* ignore */ }
    return window.sbClient || null;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function circleName(code) {
    try {
      if (typeof circleLabel === 'function') return circleLabel(code);
    } catch (e) { /* ignore */ }
    return code || '圈友';
  }

  function firstPhoto(u) {
    try {
      if (typeof photosOf === 'function') {
        var a = photosOf(u);
        if (a && a[0]) return a[0];
      }
    } catch (e) { /* ignore */ }
    return (u && (u.avatar_url || '')) || '';
  }

  function warmAvatar(u) {
    try {
      var raw = String((u && (u.nickname || u.id)) || '友').trim();
      var ch = Array.from(raw)[0] || '友';
      var seed = String((u && u.id) || raw);
      var h = 0;
      for (var i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
      var c1 = ['#f97316', '#ec4899', '#0ea5e9', '#22c55e', '#a855f7'][h % 5];
      var c2 = ['#fb923c', '#f472b6', '#38bdf8', '#34d399', '#c084fc'][h % 5];
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="' + esc(raw) + '">'
        + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        + '<stop offset="0%" stop-color="' + c1 + '"/><stop offset="100%" stop-color="' + c2 + '"/>'
        + '</linearGradient></defs>'
        + '<rect width="120" height="120" rx="60" fill="url(#g)"/>'
        + '<text x="60" y="60" text-anchor="middle" dominant-baseline="central" '
        + 'font-family="Arial, Helvetica, sans-serif" font-size="52" font-weight="700" fill="#ffffff">'
        + esc(ch) + '</text></svg>';
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    } catch (e) {
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="60" fill="#f97316"/><text x="60" y="60" text-anchor="middle" dominant-baseline="central" font-size="52" fill="#fff">友</text></svg>'
      );
    }
  }

  function avatarOf(u) {
    try {
      if (typeof window !== 'undefined' && typeof window.avatarOf === 'function') return window.avatarOf(u);
    } catch (e) { /* ignore */ }
    return warmAvatar(u);
  }

  function isMissingDb(e) {
    if (!e) return false;
    var s = [e.code, e.message, e.details, e.hint].filter(Boolean).join(' ');
    return /42P01|PGRST205|chat_opt_ins.*(does not exist|could not find|not found)/i.test(s) ||
           /relation.*chat_opt_ins.*does not exist/i.test(s);
  }

  function isMissingRpc(e) {
    if (!e) return false;
    var s = [e.code, e.message, e.details, e.hint].filter(Boolean).join(' ');
    return /PGRST202|function.*request_chat_opt_in.*(does not exist|could not find|not found)|function.*respond_chat_opt_in.*(does not exist|could not find|not found)/i.test(s);
  }

  function missingAny(e) {
    return isMissingDb(e) || isMissingRpc(e);
  }

  function toast(msg, ms) {
    var t = document.getElementById('cmColdToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'cmColdToast';
      document.body.appendChild(t);
    }
    t.textContent = String(msg || '');
    t.classList.add('on');
    clearTimeout(toast._h);
    toast._h = setTimeout(function () { t.classList.remove('on'); }, ms || 2600);
  }

  function degrade(reason) {
    if (degraded) return;
    degraded = true;
    degradeReason = reason || 'chat_opt_ins unavailable';
    /* eslint-disable-next-line no-console */
    console.warn('[cold_start] 安全降級為舊模式：', degradeReason);
  }

  /* ---------------------------- 破冰庫 ---------------------------- */

  function crossIcebreakers(a, b) {
    var an = circleName(a);
    var bn = circleName(b);
    return [
      '「' + an + '」與「' + bn + '」的交集，最近讓你覺得生活很有趣的事是什麼？',
      '如果週末只能在「' + an + '」或「' + bn + '」選一邊，你選哪？為什麼？',
      '你最想和對方聊的「' + an + '／' + bn + '」話題是什麼？'
    ];
  }

  function pickIcebreakers(myCircle, theirCircle) {
    var a = myCircle ? String(myCircle).toUpperCase() : '';
    var b = theirCircle ? String(theirCircle).toUpperCase() : '';
    if (a && a === b) {
      var same = CIRCLE_ICEBREAKERS[a] || FALLBACK_ICEBREAKERS;
      return same.slice(0, 3);
    }
    if (a && b) return crossIcebreakers(a, b);
    var one = CIRCLE_ICEBREAKERS[a] || FALLBACK_ICEBREAKERS;
    return one.slice(0, 3);
  }

  /* ---------------------------- Supabase 封裝 ---------------------------- */

  function pairQuery(a, b) {
    return 'and(user_a.eq.' + a + ',user_b.eq.' + b + '),and(user_a.eq.' + b + ',user_b.eq.' + a + ')';
  }

  async function getMatchForPair(partnerId) {
    var c = db(), u = me();
    if (!c || !u || !partnerId) return null;
    var r = await c.from('matches_and_meets')
      .select('match_id,user_a,user_b')
      .or(pairQuery(u.id, partnerId))
      .limit(1);
    if (r && r.error) {
      if (isMissingDb(r.error)) return { missing: true, error: r.error };
      return { error: r.error };
    }
    return (r.data && r.data[0]) || null;
  }

  async function getOptInByMatch(matchId) {
    var c = db();
    if (!c || !matchId) return { missing: true, error: { message: 'missing client or match' } };
    var r = await c.from('chat_opt_ins').select('*').eq('match_id', matchId).maybeSingle();
    if (r && r.error) {
      if (isMissingDb(r.error)) return { missing: true, error: r.error };
      return { error: r.error };
    }
    return { row: r.data || null, matchId: matchId };
  }

  async function getOpenState(partnerId) {
    var u = me();
    if (!u || !partnerId) return { error: { message: 'not signed in' } };
    var m = await getMatchForPair(partnerId);
    if (!m) return { error: { message: 'match not found' } };
    if (m.missing) return m;
    if (m.error) return m;
    var st = await getOptInByMatch(m.match_id);
    if (st.missing) return st;
    if (st.error) return st;
    return { matchId: m.match_id, row: st.row, partnerId: partnerId };
  }

  async function requestOptIn(matchId, message) {
    var c = db();
    if (!c || !matchId) return { missing: true, error: { message: 'missing client or match' } };
    var r = await c.rpc('request_chat_opt_in', { p_match_id: matchId, p_message: message });
    if (r && r.error) {
      if (missingAny(r.error)) return { missing: true, error: r.error };
      return { error: r.error };
    }
    return { row: r.data };
  }

  async function respondOptIn(matchId, reply) {
    var c = db();
    if (!c || !matchId) return { missing: true, error: { message: 'missing client or match' } };
    var r = await c.rpc('respond_chat_opt_in', { p_match_id: matchId, p_reply: reply || '' });
    if (r && r.error) {
      if (missingAny(r.error)) return { missing: true, error: r.error };
      return { error: r.error };
    }
    return { row: r.data };
  }

  /* ----------------------------  Modal / UI ---------------------------- */

  function ensureCss() {
    if (document.getElementById('cmColdStartStyle')) return;
    var style = document.createElement('style');
    style.id = 'cmColdStartStyle';
    style.textContent = [
      '#cmColdToast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translate(-50%,16px);',
      '  z-index:100200;max-width:min(92vw,420px);padding:11px 16px;border-radius:999px;',
      '  background:rgba(15,18,26,.96);color:#f8fafc;border:1px solid rgba(255,255,255,.16);',
      '  box-shadow:0 12px 34px rgba(0,0,0,.55);font-size:.85rem;font-weight:800;text-align:center;',
      '  opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;}',
      '#cmColdToast.on{opacity:1;transform:translate(-50%,0);pointer-events:auto;}',
      '.cm-cold-modal{position:fixed;inset:0;z-index:100300;display:none;align-items:center;justify-content:center;padding:18px;pointer-events:none;',
      '  background:rgba(4,6,10,.74);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);}',
      '.cm-cold-modal.on{display:flex;pointer-events:auto;}',
      '.cm-cold-card{width:100%;max-width:420px;max-height:88vh;overflow:auto;border-radius:22px;padding:20px;',
      '  background:linear-gradient(160deg,#171a23,#0d1017);border:1px solid rgba(255,255,255,.14);',
      '  box-shadow:0 24px 80px rgba(0,0,0,.65);color:#e8edf5;}',
      '.cm-cold-card h3{margin:0 0 8px;font-size:1.18rem;font-weight:900;line-height:1.35;}',
      '.cm-cold-card p{margin:8px 0 0;font-size:.88rem;line-height:1.65;color:#c7d0dd;}',
      '.cm-cold-card .cm-cold-preview{margin:12px 0 0;padding:12px;border-radius:14px;background:rgba(255,255,255,.06);',
      '  border:1px solid rgba(255,255,255,.10);font-size:.9rem;line-height:1.6;white-space:pre-line;}',
      '.cm-cold-card input,.cm-cold-card textarea{width:100%;box-sizing:border-box;margin-top:12px;padding:12px 14px;border-radius:14px;',
      '  border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.25);color:#fff;font-size:.95rem;',
      '  font-family:inherit;outline:none;resize:vertical;}',
      '.cm-cold-card input:focus,.cm-cold-card textarea:focus{border-color:#f97316;box-shadow:0 0 0 3px rgba(249,115,22,.18);}',
      '.cm-cold-actions{display:flex;gap:10px;margin-top:16px;}',
      '.cm-cold-actions button{flex:1;padding:13px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.16);',
      '  background:rgba(255,255,255,.07);color:#e8edf5;font-weight:900;font-size:.9rem;cursor:pointer;font-family:inherit;}',
      '.cm-cold-actions .primary{background:linear-gradient(135deg,#f97316,#ec4899);border:none;color:#fff;',
      '  box-shadow:0 10px 26px rgba(249,115,22,.32);}',
      '.cm-cold-actions .ghost{background:transparent;}',
      '.cm-cold-empty{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;',
      '  padding:22px;text-align:center;background:linear-gradient(180deg,rgba(11,12,16,0) 0%,rgba(11,12,16,1) 100%);}',
      '.cm-cold-orbit{position:relative;width:142px;height:142px;margin:0 0 16px;display:flex;align-items:center;justify-content:center;}',
      '.cm-cold-orbit i{position:absolute;inset:0;border:2px solid rgba(249,115,22,.48);border-radius:50%;}',
      '.cm-cold-orbit i:nth-child(2){inset:19px;border-color:rgba(236,72,153,.46);}',
      '.cm-cold-orbit i:nth-child(3){inset:38px;border-color:rgba(56,189,248,.42);}',
      '.cm-cold-orbit i:nth-child(1){animation:cmColdPulse 2.4s ease-out infinite;}',
      '.cm-cold-orbit i:nth-child(2){animation:cmColdPulse 2.4s 0.45s ease-out infinite;}',
      '.cm-cold-orbit i:nth-child(3){animation:cmColdPulse 2.4s 0.9s ease-out infinite;}',
      '.cm-cold-orbit span{position:relative;z-index:2;font-size:2.6rem;filter:drop-shadow(0 8px 20px rgba(0,0,0,.5));}',
      '@keyframes cmColdPulse{0%{transform:scale(.72);opacity:0}35%{opacity:.9}100%{transform:scale(1.12);opacity:0}}',
      '.cm-cold-empty h3{margin:0 0 8px;font-size:1.18rem;font-weight:900;line-height:1.4;}',
      '.cm-cold-empty p{margin:0 0 16px;font-size:.86rem;line-height:1.65;color:#9ca3af;}',
      '.cm-cold-actions.col{display:flex;flex-direction:column;gap:9px;width:100%;max-width:310px;}',
      '.cm-cold-actions.col button{width:100%;}',
      '.cm-ice-bar{display:flex;align-items:center;gap:7px;max-width:100%;padding:0 0 8px;overflow:visible;scrollbar-width:none;-webkit-overflow-scrolling:touch;}',
      '.cm-ice-bar::-webkit-scrollbar{display:none;}',
      '.cm-ice-left{display:flex;align-items:center;gap:7px;flex:1 1 auto;min-width:0;overflow-x:auto;overscroll-behavior:contain;touch-action:pan-x;scrollbar-width:none;-webkit-overflow-scrolling:touch;}',
      '.cm-ice-left::-webkit-scrollbar{display:none;}',
      '.cm-ice-pill{flex:0 0 auto;border:1px solid rgba(249,115,22,.38);background:rgba(249,115,22,.10);',
      '  color:#fed7aa;border-radius:999px;padding:8px 12px;font-size:.74rem;font-weight:800;line-height:1.35;',
      '  cursor:pointer;font-family:inherit;white-space:nowrap;transition:background .15s,transform .15s;}',
      '.cm-ice-pill:hover{background:rgba(249,115,22,.20);}',
      '.cm-ice-pill:active{transform:scale(.96);}',
      '.cm-ice-refresh,.cm-ice-close{flex:0 0 auto;flex-shrink:0;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#e5e7eb;',
      '  border-radius:999px;padding:7px 10px;font-size:.68rem;font-weight:900;line-height:1.2;cursor:pointer;',
      '  font-family:inherit;white-space:nowrap;transition:background .15s;}',
      '.cm-ice-refresh:hover,.cm-ice-close:hover{background:rgba(255,255,255,.12);}',
      '.cm-pending-row{cursor:pointer;}',
      '.cm-pending-row .msg-name{color:#fdba74;}',
      '.cm-fallback-bar{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);',
      '  z-index:100250;display:flex;gap:8px;padding:8px;border-radius:999px;background:rgba(15,18,26,.97);',
      '  border:1px solid rgba(255,255,255,.16);box-shadow:0 14px 40px rgba(0,0,0,.6);}',
      '.cm-fallback-bar button{border:none;border-radius:999px;padding:10px 14px;background:rgba(255,255,255,.09);',
      '  color:#e8edf5;font-weight:900;font-size:.8rem;cursor:pointer;font-family:inherit;}',
      '.cm-fallback-bar button.primary{background:linear-gradient(135deg,#f97316,#ec4899);color:#fff;}'
    ].join('');
    document.head.appendChild(style);
  }

  function showModal(opts) {
    ensureCss();
    var host = document.getElementById('cmColdModal');
    if (!host) {
      host = document.createElement('div');
      host.id = 'cmColdModal';
      host.className = 'cm-cold-modal';
      document.body.appendChild(host);
    }
    var isPending = opts.kind === 'pending';
    var title = isPending ? (opts.row.initiator_id === me().id ? '💌 已發出，等待對方點頭' : '💌 新的破冰邀請') : '開聊前先破冰';
    var body = '';
    if (!isPending) {
      body = '<p>這是新配對。先送出一則破冰邀請，對方點頭或回覆後，才解鎖自由雙向對話。</p>'
        + '<textarea id="cmColdInput" rows="3" maxlength="1000" placeholder="寫一句自然的破冰話…"></textarea>'
        + '<div class="cm-cold-actions"><button type="button" data-action="close" class="ghost">稍後</button>'
        + '<button type="button" data-action="send" class="primary">送出破冰邀請</button></div>';
    } else {
      var isMe = opts.row.initiator_id === me().id;
      body = '<div class="cm-cold-preview">' + esc(opts.row.first_message || '') + '</div>';
      if (isMe) {
        body += '<p>等對方點頭或回覆後，聊天室才會解鎖。你可以先返回列表等待。</p>'
          + '<div class="cm-cold-actions"><button type="button" data-action="close" class="primary">返回</button></div>';
      } else {
        body += '<textarea id="cmColdReply" rows="3" maxlength="1000" placeholder="選填：想對方的回覆（可留空）"></textarea>'
          + '<div class="cm-cold-actions"><button type="button" data-action="close" class="ghost">稍後</button>'
          + '<button type="button" data-action="accept" class="primary">點頭開聊</button>'
          + '<button type="button" data-action="accept-reply" class="primary">回覆後點頭</button></div>';
      }
    }
    host.innerHTML = '<div class="cm-cold-modal-back"></div>'
      + '<div class="cm-cold-card" role="dialog" aria-modal="true">'
      + '<h3>' + esc(title) + '</h3>' + body + '</div>';
    host.dataset.matchId = opts.matchId || (opts.row && opts.row.match_id) || '';
    host.dataset.kind = opts.kind || 'greeting';
    host.__cmColdOpt = opts;
    host.classList.add('on');

    host.onclick = function (e) {
      if (e.target === host || e.target.classList.contains('cm-cold-modal-back')) { closeModal(); return; }
      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      if (action === 'close') { closeModal(); return; }
      if (action === 'send') { submitGreeting(); return; }
      if (action === 'accept') { doAccept(''); return; }
      if (action === 'accept-reply') { doAccept((document.getElementById('cmColdReply') || {}).value || ''); return; }
    };
  }

  function closeModal() {
    var host = document.getElementById('cmColdModal');
    if (host) host.classList.remove('on');
  }

  function currentPartnerName(partnerId) {
    var p = partnerId && matchedProfiles ? matchedProfiles[partnerId] : null;
    if (p && p.nickname) return p.nickname;
    return '配對對象';
  }

  function showGreeting(matchId, partnerId, partnerName) {
    if (!matchId) { toast('找不到這組配對，請先回滑卡'); return; }
    showModal({ kind: 'greeting', matchId: matchId, partnerId: partnerId, partnerName: partnerName || currentPartnerName(partnerId) });
  }

  function showPending(row, partnerId, partnerName) {
    if (!row || !row.match_id) return;
    showModal({ kind: 'pending', row: row, partnerId: partnerId, partnerName: partnerName || currentPartnerName(partnerId) });
  }

  async function submitGreeting() {
    var input = document.getElementById('cmColdInput');
    var text = input ? input.value.trim() : '';
    if (!text) { toast('先寫一句破冰話吧'); if (input) input.focus(); return; }
    var host = document.getElementById('cmColdModal');
    var opts = host && host.__cmColdOpt;
    var matchId = opts && (opts.matchId || (opts.row && opts.row.match_id));
    if (!matchId) { toast('資料載入異常，請再試'); return; }
    var r = await requestOptIn(matchId, text);
    if (r.missing) { degrade(r.error && r.error.message); closeModal(); return; }
    if (r.error) { toast('送出邀請失敗：' + (r.error.message || '請稍後再試')); return; }
    closeModal();
    if (r.row) showPending(r.row, null, null);
    try { await renderChatList(); } catch (e) {}
  }

  async function doAccept(reply) {
    var host = document.getElementById('cmColdModal');
    var opts = host && host.__cmColdOpt;
    var matchId = opts && (opts.matchId || (opts.row && opts.row.match_id));
    if (!matchId) { toast('資料載入異常，請再試'); return; }
    var r = await respondOptIn(matchId, reply);
    if (r.missing) { degrade(r.error && r.error.message); closeModal(); return; }
    if (r.error) { toast('點頭失敗：' + (r.error.message || '請稍後再試')); return; }
    closeModal();
    try { await renderChatList(); } catch (e) {}
    if (originalOpenChatRoom && r.row) {
      var partnerId = r.row.initiator_id === me().id ? r.row.user_b : r.row.user_a;
      try { await originalOpenChatRoom(partnerId); } catch (e) {}
    }
  }

  /* ---------------------------- 冷啟動 / 備援 ---------------------------- */

  /* 冷啟動/備援也使用同一套 cm_vn_filters：18–35、40km、gender/expand 規則。 */
  var CM_DEFAULTS = { ageMin:18, ageMax:35, expandAge:false, maxDistKm:40, expandDist:false, lookingFor:'all' };
  var CM_CITIES = {
    '台北':[25.0330,121.5654], '新北':[25.0045,121.5360], '桃園':[24.9934,121.3009],
    '新竹':[24.8063,120.9716], '苗栗':[24.5590,120.8340], '台中':[24.1477,120.6736],
    '彰化':[24.0708,120.5286], '南投':[23.8700,120.8717], '雲林':[23.7800,120.4130],
    '嘉義':[23.4790,120.9630], '台南':[22.9900,120.2260], '高雄':[22.6273,120.3014],
    '屏東':[22.6719,120.4750], '宜蘭':[24.7494,121.7517], '花蓮':[23.9844,121.6015],
    '台東':[22.7587,120.3937], '澎湖':[23.5717,119.5700], '金門':[24.4167,118.3167],
    '連江':[26.1530,119.9150]
  };
  function cmNum(v, d) { if (v === undefined || v === null || v === '') return d; var n = Number(v); return isFinite(n) ? n : d; }
  function cmBool(v, d) { if (v === true || v === 1 || v === '1' || v === 'true') return true; if (v === false || v === 0 || v === '0' || v === 'false' || v === '') return false; return d; }
  function cmNorm(f) {
    f = f || {};
    var o = { ageMin:cmNum(f.ageMin,CM_DEFAULTS.ageMin), ageMax:cmNum(f.ageMax,CM_DEFAULTS.ageMax), expandAge:cmBool(f.expandAge,CM_DEFAULTS.expandAge), maxDistKm:cmNum(f.maxDistKm,CM_DEFAULTS.maxDistKm), expandDist:cmBool(f.expandDist,CM_DEFAULTS.expandDist), lookingFor:(f.lookingFor==='female'||f.lookingFor==='male')?f.lookingFor:'all' };
    if (o.ageMin > o.ageMax) { var t=o.ageMin; o.ageMin=o.ageMax; o.ageMax=t; }
    return o;
  }
  function cmGet() {
    var raw=null, f={}; try { raw=localStorage.getItem(LS_FILTERS); if(raw) f=JSON.parse(raw)||{}; } catch(e){}
    if(!f||typeof f!=='object') f={};
    if (f.ageMin===undefined && f.ageMax===undefined) { var lm=parseInt(localStorage.getItem('hubAgeMin'),10), lx=parseInt(localStorage.getItem('hubAgeMax'),10); if(isFinite(lm)) f.ageMin=lm; if(isFinite(lx)) f.ageMax=lx; }
    if (f.maxDistKm===undefined) { var ld=parseInt(localStorage.getItem('hubMaxDist'),10); if(isFinite(ld)) f.maxDistKm=ld; }
    if (f.expandAge===undefined) { var le=localStorage.getItem('hubAutoExpandAge'); if(le==='true'||le==='1') f.expandAge=true; }
    if (f.expandDist===undefined) { var ld2=localStorage.getItem('hubAutoExpandDist'); if(ld2==='true'||ld2==='1') f.expandDist=true; }
    if (f.lookingFor===undefined) { var llf=localStorage.getItem('hubLookingFor'); if(llf) f.lookingFor=llf; }
    return cmNorm(f);
  }
  function cmSet(f) { var n=cmNorm(Object.assign({},cmGet(),f||{})); try { localStorage.setItem(LS_FILTERS,JSON.stringify(n)); } catch(e){} return n; }
  function cmAge(u) { if(!u) return null; if(u.age!==undefined && u.age!==null && u.age!=='') return Number(u.age); if(u.birth_year!==undefined && u.birth_year!==null && u.birth_year!=='') return new Date().getFullYear()-Number(u.birth_year); return null; }
  function cmCenter(name) { var s=String(name||'').trim(); if(!s) return null; var ks=Object.keys(CM_CITIES); for(var i=0;i<ks.length;i++) if(s.indexOf(ks[i])!==-1) return CM_CITIES[ks[i]]; return null; }
  function cmHav(a,b) { var R=6371, rad=function(d){return d*Math.PI/180;}, dLat=rad(b[0]-a[0]), dLon=rad(b[1]-a[1]), lat1=rad(a[0]), lat2=rad(b[0]); var h=Math.sin(dLat/2)*Math.sin(dLat/2)+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)*Math.sin(dLon/2); return 2*R*Math.asin(Math.min(1,Math.sqrt(h))); }
  function cmDist(a,b) { var x=cmCenter(a), y=cmCenter(b); return x&&y ? cmHav(x,y) : null; }
  function cmApply(list, f, userCity) {
    var r=cmNorm(f||{}), from=userCity || (profile() && profile().city) || '';
    var inR=[], exp=[];
    (list||[]).forEach(function(u){ if(!u||!u.id) return; var age=cmAge(u), ageOk=(age===null)||(age>=r.ageMin&&age<=r.ageMax), genderOk=(r.lookingFor==='all'||!u.gender||u.gender===r.lookingFor), d=cmDist(from,u.city), distOk=(d===null)||(d<=r.maxDistKm);
      if(genderOk&&ageOk&&distOk){inR.push(u);return;} var ageBad=(age!==null)&&!(age>=r.ageMin&&age<=r.ageMax), distBad=(d!==null)&&(d>r.maxDistKm); var okAge=ageOk||(r.expandAge&&ageBad), okDist=distOk||(r.expandDist&&distBad); if(genderOk&&okAge&&okDist) exp.push(u); });
    /* inRange 尚有時不得提前混入範圍外；僅當 inRange 全部排完且 expand 開啟才接尾。 */
    return (inR.length === 0 && (r.expandAge || r.expandDist)) ? inR.concat(exp) : inR;
  }

  function getFilters() {
    return cmGet();
  }

  function setFilters(f) {
    return cmSet(f);
  }

  function isDeckEmpty() {
    try {
      if (typeof swipeDeck === 'undefined') return false;
      if (!swipeDeck || !swipeDeck.length) return true;
      if (typeof swipeIndex !== 'undefined' && swipeIndex >= swipeDeck.length) return true;
      return false;
    } catch (e) { return false; }
  }

  function activeCircleFromUI() {
    try {
      var el = document.querySelector('#vnFilter .vn-chip.on');
      return el ? el.getAttribute('data-c') : null;
    } catch (e) { return null; }
  }

  function clickChip(code) {
    try {
      var el = document.querySelector('#vnFilter .vn-chip[data-c="' + code + '"]');
      if (el) { el.click(); return true; }
    } catch (e) { /* ignore */ }
    return false;
  }

  function reloadAllCircles() {
    /* 只重算卡池/回全圈層；不得清空 cm_vn_filters 的 age/distance/lookingFor。 */
    activeCircle = 'ALL';
    var p = (typeof window.loadSwipeDeck === 'function') ? window.loadSwipeDeck() : Promise.resolve();
    Promise.resolve(p).then(function () { clickChip('ALL'); });
  }

  function setFallbackDeck(list, mode) {
    var clean = [];
    var seen = {};
    (list || []).forEach(function (u) {
      if (!u || !u.id || seen[u.id]) return;
      seen[u.id] = 1;
      clean.push(u);
    });
    if (typeof swipeDeck !== 'undefined') swipeDeck = clean;
    else window.swipeDeck = clean;
    if (typeof swipeIndex !== 'undefined') swipeIndex = 0;
    if (typeof carouselIndex !== 'undefined') carouselIndex = 0;
    try {
      var bar = document.getElementById('vnFilter');
      if (bar) bar.style.display = 'none';
    } catch (e) { /* ignore */ }
    if (typeof renderSwipeCard === 'function') renderSwipeCard();
    showFallbackBar(mode);
    toast(mode === 'sameCity' ? '已切換到同城相近備援' : '已切換到跨城同頻備援');
  }

  function showFallbackBar(mode) {
    var bar = document.getElementById('cmFallbackBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'cmFallbackBar';
      bar.className = 'cm-fallback-bar';
      document.body.appendChild(bar);
    }
    if (isDeckEmpty()) { bar.style.display = 'none'; return; }
    bar.innerHTML = '<button type="button" data-fallback="back">↩ 回到通常池</button>'
      + '<button type="button" class="primary" data-fallback="reload">↻ 重新整理推薦名單</button>';
    bar.style.display = 'flex';
    bar.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('[data-fallback]') : null;
      if (!b) return;
      if (b.getAttribute('data-fallback') === 'back') {
        try { var f = document.getElementById('vnFilter'); if (f) f.style.display = ''; } catch (err) {}
        var p = (typeof window.loadSwipeDeck === 'function') ? window.loadSwipeDeck() : Promise.resolve();
        Promise.resolve(p).then(function () { clickChip('ALL'); });
        bar.style.display = 'none';
      } else if (b.getAttribute('data-fallback') === 'reload') {
        var p2 = (typeof window.loadSwipeDeck === 'function') ? window.loadSwipeDeck() : Promise.resolve();
        Promise.resolve(p2).then(function () { clickChip('ALL'); });
        bar.style.display = 'none';
      }
    };
  }

  async function getExcludedIds() {
    var ids = new Set();
    var u = me();
    if (!u) return ids;
    ids.add(u.id);
    try {
      if (typeof matchedIds !== 'undefined') matchedIds.forEach(function (id) { if (id) ids.add(id); });
    } catch (e) { /* ignore */ }
    var c = db();
    if (!c) return ids;
    try {
      var m = await c.from('matches_and_meets').select('user_a,user_b')
        .or('user_a.eq.' + u.id + ',user_b.eq.' + u.id).limit(300);
      (m.data || []).forEach(function (r) {
        if (r.user_a) ids.add(r.user_a);
        if (r.user_b) ids.add(r.user_b);
      });
    } catch (e) { /* ignore */ }
    try {
      var b = await c.from('user_blocks').select('blocked_id').eq('owner_id', u.id).limit(300);
      (b.data || []).forEach(function (r) { if (r.blocked_id) ids.add(r.blocked_id); });
    } catch (e) { /* ignore */ }
    return ids;
  }

  async function loadFallback(mode) {
    var u = me(), p = profile();
    if (!u || !p) { toast('請先登入'); return; }
    var circle = p.home_circle || '';
    var city = p.city || '';
    if (mode === 'sameCity' && !city) { toast('尚未填寫 city，無法同城備援'); return; }
    if (mode === 'crossCity' && !circle) { toast('尚未填寫圈層，無法跨城備援'); return; }
    var c = db();
    if (!c) return;
    var q = c.from('users_profile').select('*').neq('id', u.id).limit(1000);
    if (mode === 'sameCity') q = q.eq('city', city).neq('home_circle', circle);
    else q = q.eq('home_circle', circle);
    var r = await q;
    if (r && r.error) {
      if (isMissingDb(r.error)) { degrade(r.error.message); return; }
      toast('備援查詢失敗：' + (r.error.message || '請稍後再試'));
      return;
    }
    var excluded = await getExcludedIds();
    var filtered = (r.data || []).filter(function (x) { return x && x.id && !excluded.has(x.id); });
    filtered = cmApply(filtered, getFilters(), city);
    setFallbackDeck(filtered, mode);
  }

  function openEmptySettings() {
      if (typeof window.openSettingsHub === 'function') { window.openSettingsHub('edit'); return; }
      toast('請先到個人資料設定，填寫所在城市與生活圈層');
    }

    function emptyHintHtml(city, circle) {
      if (!city || !circle) {
        return '<button type="button" class="cm-empty-hint-btn" data-cold="settings">💡 還沒設定生活圈或城市嗎？點此設定，推薦會更懂你</button>';
      }
      var label = (typeof window.circleLabel === 'function') ? window.circleLabel(circle) : circle;
      return '<div class="cm-empty-status">☀️ 目前生活圈：' + esc(label) + ' · 城市：' + esc(city) + '</div>';
    }

    function paintEmptyGuidance() {
      if (!isDeckEmpty()) {
        var g0 = document.getElementById('vnEmptyGuidance');
        if (g0) g0.remove();
        var c0 = document.getElementById('vnEmptyCard');
        if (c0 && c0.parentNode) c0.parentNode.removeChild(c0);
        return;
      }
      var box = document.getElementById('swipeCard');
      if (!box) return;
      var active = activeCircleFromUI() || 'ALL';
          var f = getFilters();
          var p = profile() || {};
          var circle = f.circle || p.home_circle || (active && active !== 'ALL' ? active : '');
          var city = f.city || p.city || '';
          var sig = active + '|' + circle + '|' + city;
      var card = document.getElementById('vnEmptyCard');
      if (card && card.dataset.cmSig === sig) {
        var row0 = document.querySelector('#screenSwipe .act-row');
        if (row0) row0.classList.add('hidden');
        var bar0 = document.getElementById('cmFallbackBar');
        if (bar0) bar0.style.display = 'none';
        return;
      }
      var oldG = document.getElementById('vnEmptyGuidance');
      if (oldG) oldG.remove();
      var oldCard = document.getElementById('vnEmptyCard');
      if (oldCard) oldCard.remove();
      var row = document.querySelector('#screenSwipe .act-row');
      if (row) row.classList.add('hidden');
      var bar = document.getElementById('cmFallbackBar');
      if (bar) bar.style.display = 'none';
      card = document.createElement('div');
      card.id = 'vnEmptyCard';
      card.className = 'cm-empty-card';
      card.dataset.cmEmpty = '1';
      card.dataset.cmSig = sig;
      card.innerHTML = '<div class="cm-empty-orbit" aria-hidden="true"><i></i><i></i><i></i><span>🧭</span></div>'
        + '<div class="cm-empty-copy">'
        + '<h3>✨ 暫時滑完這一輪的同頻夥伴了</h3>'
        + '<p>別擔心，我們幫你從「同城相近氣質」到「全台同頻生活圈」繼續尋找有緣人</p>'
        + '</div>'
        + '<div class="cm-empty-actions">'
        + '<button type="button" class="cm-empty-btn cm-empty-primary" data-cold="all">🌐 探索全部生活圈</button>'
        + '<button type="button" class="cm-empty-btn cm-empty-soft" data-cold="sameCity">🏙️ 看看同城市的其他生活圈</button>'
        + '<button type="button" class="cm-empty-btn cm-empty-soft" data-cold="crossCity">🧭 尋找其他城市的同頻夥伴</button>'
        + '<button type="button" class="cm-empty-link" data-cold="reload">🔄 重新整理推薦名單</button>'
              + '</div>'
              + '<div class="cm-empty-hint">' + emptyHintHtml(city, circle) + '</div>';
      box.innerHTML = '';
      box.appendChild(card);
      var btns = card.querySelectorAll('[data-cold]');
      Array.prototype.forEach.call(btns, function (b) {
        b.onclick = function () {
          var a = b.getAttribute('data-cold');
          if (a === 'all' || a === 'reload') reloadAllCircles();
          else if (a === 'sameCity') {
            if (!city) { toast('先設定你的所在城市，就能探索同城夥伴'); openEmptySettings(); return; }
            loadFallback('sameCity');
          } else if (a === 'crossCity') {
            if (!circle) { toast('先選擇你的生活圈層，就能尋找其他城市的同頻夥伴'); openEmptySettings(); return; }
            loadFallback('crossCity');
          } else if (a === 'settings') openEmptySettings();
        };
      });
    }

  function observeUI() {
    if (!window.MutationObserver) return;
    var mo = new MutationObserver(function () {
      if (uiBusy) return;
      uiBusy = true;
      clearTimeout(uiTimer);
      uiTimer = setTimeout(function () {
        uiBusy = false;
        try { paintEmptyGuidance(); } catch (e) {}
        try { refreshIceBar(); } catch (e) {}
      }, 120);
    });
    try {
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    } catch (e) { /* ignore */ }
  }

  /* ---------------------------- 破冰膠囊 ---------------------------- */

  function detectMatchPartner() {
    try {
      var modal = document.getElementById('cmVnMatch');
      if (!modal || !modal.classList.contains('on')) return null;
      var img = modal.querySelector('.vn-avs img:last-child');
      var alt = img ? (img.getAttribute('alt') || '') : '';
      var src = img ? img.getAttribute('src') : '';
      var keys = [];
      try { keys = Object.keys(matchedProfiles || {}); } catch (e) { keys = []; }
      for (var i = 0; i < keys.length; i++) {
        var p = matchedProfiles[keys[i]];
        if (!p) continue;
        if (alt && p.nickname === alt) return keys[i];
        if (src && firstPhoto(p) === src) return keys[i];
      }
      return null;
    } catch (e) { return null; }
  }

  function refreshIceBar() {
    /* ★ 20261229_2：徹底停用聊天室橫向破冰條；先移除既有 #cmIceBar，再立即 return。 */
    try {
      var oldBar = document.getElementById('cmIceBar');
      if (oldBar) oldBar.remove();
      return;
    } catch (e) {}
    try {
      var chatInput = document.getElementById('chatInput');
      var chatRoom = document.getElementById('screenChatRoom');
      var matchInput = document.getElementById('vnMatchInput');
      var matchModal = document.getElementById('cmVnMatch');
      var target = null, partnerId = null;
      if (chatInput && chatRoom && !chatRoom.classList.contains('hidden')) {
        target = chatInput;
        partnerId = (typeof roomPartnerId !== 'undefined') ? roomPartnerId : null;
      } else if (matchInput && matchModal && matchModal.classList.contains('on')) {
        target = matchInput;
        partnerId = detectMatchPartner();
      }
      if (!target) {
        if (iceBar) { iceBar.remove(); iceBar = null; }
        return;
      }
      if (iceBarDismissedFor && iceBarDismissedFor !== partnerId) iceBarDismissedFor = null;
      if (iceBarDismissedFor === partnerId) return;
      if (iceBar && iceBar.dataset.cmDismissedFor === partnerId) return;
      if (!iceBar) {
        iceBar = document.createElement('div');
        iceBar.id = 'cmIceBar';
        iceBar.className = 'cm-ice-bar';
        document.body.appendChild(iceBar);
      }
      var host = target.closest ? (target.closest('.chat-input-row') || target.closest('.vn-m-row')) : null;
      var p = partnerId && matchedProfiles ? matchedProfiles[partnerId] : null;
      var arr = pickIcebreakers(profile() && profile().home_circle, p && p.home_circle);
      var shuffle = parseInt(iceBar.dataset.cmShuffle || '0', 10) || 0;
      if (shuffle > 0 && arr.length > 1) {
        for (var si = arr.length - 1; si > 0; si--) {
          var sj = Math.floor(Math.random() * (si + 1));
          var tmp = arr[si]; arr[si] = arr[sj]; arr[sj] = tmp;
        }
      }
      var barHost = host ? host.parentNode : document.body;
      var iceSig = (partnerId || '') + '|' + (p && p.home_circle || '') + '|' + arr.join('|') + '|shuffle:' + shuffle;
      if (iceBar.dataset.cmSig === iceSig && iceBar.parentNode === barHost) return;
      if (iceBar.parentNode !== barHost) barHost.insertBefore(iceBar, host || null);
      iceBar.innerHTML = '<div class="cm-ice-left">' + arr.slice(0, 3).map(function (t, i) {
        return '<button type="button" class="cm-ice-pill" data-ice="' + i + '">' + esc(t) + '</button>';
      }).join('') + '</div>'
        + '<button type="button" class="cm-ice-refresh" data-ice-action="shuffle" title="換一組靈感">✨ 換一組</button>'
        + '<button type="button" class="cm-ice-close" data-ice-action="close" title="關閉靈感">✕</button>';
      iceBar.dataset.cmSig = iceSig;
      Array.prototype.forEach.call(iceBar.querySelectorAll('.cm-ice-pill'), function (b) {
        b.onclick = function () {
          target.value = arr[Number(b.getAttribute('data-ice'))] || '';
          try { target.focus(); } catch (e) { /* ignore */ }
          /* 不自動送出 */
        };
      });
      var shuffleBtn = iceBar.querySelector('[data-ice-action="shuffle"]');
      if (shuffleBtn) shuffleBtn.onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        iceBar.dataset.cmShuffle = String(shuffle + 1);
        refreshIceBar();
      };
      var closeBtn = iceBar.querySelector('[data-ice-action="close"]');
      if (closeBtn) closeBtn.onclick = function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        iceBarDismissedFor = partnerId;
        iceBar.remove();
        iceBar = null;
      };
    } catch (e) { /* ignore */ }
  }

  /* ---------------------------- 聊天列表 pending ---------------------------- */

  async function decoratePendingRows() {
    /* 2026-12-27：停用 pending 輔助列。
       不再查 chat_opt_ins、不再在 #messagesList 上方插入 .cm-pending-row、
       也不刪除 #newMatchesRow 的真實新配對卡。舊 DOM 只做一次清理。 */
    try {
      var old = document.getElementById('cmPendingRows');
      if (old) old.remove();
    } catch (e) { /* ignore */ }
    return;
  }

  /* ---------------------------- 包裝核心入口 ---------------------------- */

  function wrapOpenChatRoom() {
    if (typeof window.openChatRoom !== 'function') return false;
    if (window.__cmColdOpenWrapped) return true;
    window.__cmColdOpenWrapped = true;
    originalOpenChatRoom = window.openChatRoom;
    window.openChatRoom = async function (id, name) {
      try {
        var u = me();
        if (!u || !id) return originalOpenChatRoom.apply(this, arguments);
        /* 2026-12-27：配對後一律直接開聊。
           只要 openChatRoom 能取得 match（matchedIds / matches_and_meets），
           pending 與未點頭狀態都不再彈窗或阻斷；original 會補插/使用 match。 */
        var st = await getOpenState(id);
        if (st.missing) {
          degrade(st.error && st.error.message);
          return originalOpenChatRoom.apply(this, arguments);
        }
        if (st.error) console.warn('[cold_start] open state error，仍直接開聊:', st.error.message);
        return originalOpenChatRoom.apply(this, arguments);
      } catch (e) {
        if (missingAny(e)) { degrade(e && e.message); return originalOpenChatRoom.apply(this, arguments); }
        console.warn('[cold_start] openChatRoom fallback:', e && e.message);
        try { return originalOpenChatRoom.apply(this, arguments); } catch (e2) { /* ignore */ }
      }
    };
    return true;
  }

  function wrapSendMessage() {
    if (typeof window.sendMessage !== 'function') return false;
    if (window.__cmColdSendWrapped) return true;
    window.__cmColdSendWrapped = true;
    originalSendMessage = window.sendMessage;
    window.sendMessage = async function () {
      try {
        var u = me();
        var mid = (typeof activeMatchId !== 'undefined') ? activeMatchId : null;
        if (!u || !mid) return originalSendMessage.apply(this, arguments);
        /* 2026-12-27：配對後自由發送；不再查 chat_opt_ins、不再以 pending/greeting 阻斷。 */
        return originalSendMessage.apply(this, arguments);
      } catch (e) {
        if (missingAny(e)) { degrade(e && e.message); return originalSendMessage.apply(this, arguments); }
        console.warn('[cold_start] sendMessage fallback:', e && e.message);
        try { return originalSendMessage.apply(this, arguments); } catch (e2) { /* ignore */ }
      }
    };
    return true;
  }

  function wrapRenderChatList() {
    if (typeof window.renderChatList !== 'function') return false;
    if (window.__cmColdListWrapped) return true;
    window.__cmColdListWrapped = true;
    originalRenderChatList = window.renderChatList;
    window.renderChatList = async function () {
      var r = await originalRenderChatList.apply(this, arguments);
      try { await decoratePendingRows(); } catch (e) { /* ignore */ }
      return r;
    };
    return true;
  }

  /* ---------------------------- 啟動 ---------------------------- */

  function boot() {
    if (booted) return;
    if (typeof document === 'undefined' || !document.body) return;
    booted = true;
    ensureCss();
    wrapOpenChatRoom();
    wrapSendMessage();
    wrapRenderChatList();
    observeUI();
    setTimeout(paintEmptyGuidance, 250);
    setTimeout(refreshIceBar, 350);
    /* 供本機 verifier 使用，不影響一般用途 */
    window.__cmColdStartTest = {
      version: VERSION,
      CIRCLE_ICEBREAKERS: CIRCLE_ICEBREAKERS,
      pickIcebreakers: pickIcebreakers,
      crossIcebreakers: crossIcebreakers,
      requestOptIn: requestOptIn,
      respondOptIn: respondOptIn,
      getOpenState: getOpenState,
      getOptInByMatch: getOptInByMatch,
      getMatchForPair: getMatchForPair,
      isMissingDb: isMissingDb,
      isMissingRpc: isMissingRpc,
      paintEmptyGuidance: paintEmptyGuidance,
      loadFallback: loadFallback,
      refreshIceBar: refreshIceBar,
      decoratePendingRows: decoratePendingRows,
      isDegraded: function () { return degraded; },
      degradeReason: function () { return degradeReason; }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
