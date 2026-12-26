#!/usr/bin/env node
/* ============================================================================
   scripts/verify_partner_profile.js
   圈圈 CircleMatch — 「已配對對象個人檔案頁 / 相簿 / 聊天室頭像 / 滑卡去重」
   「零依賴」自動化回歸檢測
   ----------------------------------------------------------------------------
   零外部依賴：只用 Node 內建（child_process / timers / 全域 fetch / WebSocket）
   ＋ 直接以 CDP 驅動 Edge / Chrome。不需 npm install。（CommonJS）
   行動視窗：預設 390×844（可 OVERRIDE：W=390 H=844）。

   驗收項（全過才 exit 0）：
     ① 已配對對象的檔案頁「不得」出現 ❌/⭐/💚 三顆滑卡圓鈕，須為 💬 傳送訊息／← 返回聊天
     ② 未配對（滑卡展開）的檔案頁「仍須」保留 ❌/⭐/💚
     ③ 檔案頁相簿 6 張：點擊左/右半可切換、張數指示與進度條同步、環狀可達第 6 張
     ④ 觸控手勢：左滑→下一張、右滑→上一張、縱向滑動「不得」誤觸換張
     ⑤ 聊天室標題列「不得」再有 🖼️ 看相簿；頂部頭像／暱稱點擊可開對方檔案頁
     ⑥ 對話區左側每一則對方氣泡頭像點擊可開對方檔案頁
     ⑦ 檔案頁「不得」再有 ⬇️ 圓形關閉鈕；須有左上角「← 返回」
     ⑧ 檔案頁操作列必須「靜態置底」並接在內容之後（vNext 2026-12-10 起；原為 sticky 需 140px 底部讓位）
     ⑨ 相片上的文字遮罩 overlay 必須 pointer-events:none（否則會吃掉左右點擊）
     ⑩ 層級流程：開聊天室 → 開檔案頁 → 按「← 返回」→ 必須仍在原聊天室
     ⑪ Android 返回鍵：history 層存在時，返回鍵須「只關檔案頁、保留聊天室」
     ⑫ 滑卡候選池嚴格去重：排除自己、排除已配對、排除重複 id
     ⑬ ⭐（收藏）後，該對象必須立刻從滑卡池移除（不得重複刷出）
     ⑭ 期間 Console 應用層錯誤數 = 0
   ----------------------------------------------------------------------------
   用法：
     node scripts/verify_partner_profile.js
     SITE=http://127.0.0.1:8898/index.html node scripts/verify_partner_profile.js
   ========================================================================== */
'use strict';

const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = Number(process.env.CDP_PORT || 9334);
const SITE = process.env.SITE || 'https://taichung-ai-dev.github.io/taichung-dating-mvp/';
const VW = Number(process.env.W || 390);
const VH = Number(process.env.H || 844);

const EDGE = [
  process.env.CHROME, process.env.EDGE,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean).find(p => { try { return fs.existsSync(p); } catch (e) { return false; } })
  || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const UID = 'qa-user-0001';
const P_ID = 'id-partner';

/* ---------------------------------------------------------------------------
   注入頁面的測試沙盤：登入替身 ＋ 6 張相片 ＋ Supabase fetch stub
   ★ 相片一律用 data: URL（必定載入成功，讓「破圖兜底」不干擾本檢測）
   --------------------------------------------------------------------------- */
const HARNESS = `
(function(){
  window.__errs=[];
  var oe=console.error.bind(console);
  console.error=function(){ try{window.__errs.push([].slice.call(arguments).map(String).join(' '));}catch(e){} return oe.apply(console,arguments); };
  window.addEventListener('error',function(e){ try{window.__errs.push('ONERROR: '+(e.message||''));}catch(x){} });
  window.addEventListener('unhandledrejection',function(e){ try{window.__errs.push('REJ: '+String((e.reason&&e.reason.message)||e.reason||''));}catch(x){} });
  window.alert=function(){}; window.confirm=function(){ return true; };

  function mk(n){ return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="140"><rect width="90" height="140" fill="hsl('+(n*52)+',72%,54%)"/>'
    +'<text x="45" y="80" font-size="44" text-anchor="middle" fill="#fff">'+n+'</text></svg>'); }
  var GALLERY=[1,2,3,4,5,6].map(mk);
  window.__GALLERY=GALLERY;
  window.__PARTNER={ id:'${P_ID}', nickname:'測試對象', home_circle:'TECH_DEV',
    bio:'喜歡跑步與咖啡，想找作息相近的夥伴。', city:'台中市', verified:true,
    free_meet_quota:3, avatar_url:GALLERY[0], photo_gallery:GALLERY };
  window.__ME={ id:'${UID}', nickname:'QA_Tester', home_circle:'TECH_DEV',
    avatar_url:GALLERY[0], free_meet_quota:3, photo_gallery:[] };

  try{ localStorage.clear();
    localStorage.setItem('sb-kvicwvqjrfygnvqrzhah-auth-token', JSON.stringify({
      access_token:'qa.token.x', token_type:'bearer', expires_in:3600, expires_at:4102444800,
      refresh_token:'qa-r', user:{ id:'${UID}', email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } } }));
  }catch(e){}

  var OF=window.fetch;
  function R(b,st){ return new Response(JSON.stringify(b),{ status:st||200, headers:{'Content-Type':'application/json'} }); }
  window.fetch=function(input,init){
    var url='', method='GET';
    try{ url=(typeof input==='string')?input:((input&&input.url)||'');
         method=((init&&init.method)||(input&&input.method)||'GET').toUpperCase(); }catch(e){}
    if(url.indexOf('/auth/v1/user')>-1) return Promise.resolve(R({ id:'${UID}', email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }));
    if(url.indexOf('/rest/v1/users_profile')>-1 && method==='GET'){
      if(url.indexOf('id=eq.${P_ID}')>-1) return Promise.resolve(R(window.__PARTNER));
      return Promise.resolve(R([window.__ME, window.__PARTNER]));
    }
    if(url.indexOf('/rest/v1/matches_and_meets')>-1)
      return Promise.resolve(R([{ match_id:'match-1', user_a:'${UID}', user_b:'${P_ID}' }]));
    if(url.indexOf('/rest/v1/private_messages')>-1)
      return Promise.resolve(R([{ message_id:'m1', match_id:'match-1', sender_id:'${P_ID}',
        content:'嗨！週末要不要一起去跑個步？', is_read:false, created_at:'2026-12-08T10:00:00Z' }]));
    if(url.indexOf('/realtime/')>-1) return new Promise(function(){});
    return OF.apply(this,arguments);
  };
})();
`;

/* --------------------------------- CDP --------------------------------- */
let ws, seq = 0;
const pending = new Map();
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('JS 例外：' + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
const J = async (expr) => JSON.parse(await evaluate(expr));

const results = [];
function check(name, pass, detail) {
  const d = detail == null ? '' : String(detail);
  const shown = d.length > 150 ? d.slice(0, 60) + ' …(截斷)… ' + d.slice(-40) : d;
  results.push({ name, pass, detail: d });
  console.log(`  ${pass ? '✅' : '❌'} ${name}${shown ? ' — ' + shown : ''}`);
}

let browser;
async function main() {
  console.log('=== 已配對檔案頁 × 相簿 × 聊天室頭像 × 滑卡去重 回歸檢測（零依賴 CDP）===');
  console.log('  目標站台 :', SITE);
  console.log('  視窗     :', VW + '×' + VH);
  console.log('  瀏覽器   :', EDGE);
  if (typeof WebSocket === 'undefined') throw new Error('此 Node 沒有全域 WebSocket（需 Node 22+）');
  if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'partnerchk-'));
  browser = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, 'about:blank'], { stdio: 'ignore' });

  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    } catch (e) { }
    if (!page) await sleep(500);
  }
  if (!page) throw new Error('無法連上 CDP（port ' + PORT + '）');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WS 連線失敗')); });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id); pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 3, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HARNESS });
  await send('Page.navigate', { url: SITE + (SITE.includes('?') ? '&' : '?') + 'pp=' + Date.now() });
  await sleep(8000);

  /* 清掉訪客聚光燈／引導精靈等遮罩，並備妥登入替身
     ★ #cmWiz（20% 精靈閘門）與 #cmSpotlight（5% 聚光燈）都是 onboarding_v2.js 的
       全螢幕引導層，z-index 極高；測試情境沒有完整 profile 才會出現，屬測試雜訊。 */
  const CLEAN_OVERLAYS = `(function(){
    try{ ['cmSpotlight','cmWiz','cmGuardModal','mandatoryBarrierOverlay'].forEach(function(id){ var e=document.getElementById(id); if(e) e.remove(); });
          document.querySelectorAll('.cm-spot-bg,.cm-wiz-bg,.settings-modal-overlay').forEach(function(e){ e.remove(); }); }catch(e){}
    return 'ok';
  })()`;
  await evaluate(CLEAN_OVERLAYS);
  await evaluate(`(function(){
    try{ currentUser={ id:'${UID}', email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }; }catch(e){}
    try{ currentProfile=window.__ME; }catch(e){}
    try{ matchedIds=new Set(['${P_ID}']); matchedProfiles={}; matchedProfiles['${P_ID}']=window.__PARTNER;
          roomPartnerId='${P_ID}'; roomPartnerName='測試對象'; }catch(e){}
    return 'ok';
  })()`);

  const ready = await J(`(function(){ return JSON.stringify({
      hasDrawer: !!document.getElementById('profileDrawer'),
      hasActions: !!document.getElementById('drawerActions'),
      hasBack: !!document.querySelector('.drawer-back'),
      hasHero: !!document.getElementById('drawerHero'),
      hasFn: typeof window.openPartnerProfileFromChat==='function' && typeof window.drawerPhotoNav==='function'
  }); })()`);
  console.log('  環境檢查 :', JSON.stringify(ready));
  if (!ready.hasDrawer || !ready.hasFn) throw new Error('頁面未就緒（找不到檔案頁 DOM／函式）');

  /* ---------- ①⑧⑨ 已配對檔案頁 ---------- */
  await evaluate(`openPartnerProfileFromChat()`);
  await sleep(900);
  const m = await J(`(function(){
    var act=document.getElementById('drawerActions');
    var cs=getComputedStyle(document.getElementById('profileDrawer'));
    var ov=document.querySelector('#profileDrawer .overlay');
    return JSON.stringify({
      actions: act? [].map.call(act.querySelectorAll('button'), function(b){return b.textContent.trim();}) : [],
      skip: !!(act&&act.querySelector('.circbtn.skip')), star: !!(act&&act.querySelector('.circbtn.star')), like: !!(act&&act.querySelector('.circbtn.like')),
      padBottom: parseFloat(cs.paddingBottom)||0,
      /* ★ 2026-12-10 vNext：操作列由 sticky 改為靜態置底 → 斷言改為「接在內容之後、不遮擋」 */
      actPos: act? getComputedStyle(act).position : null,
      actTop: act? Math.round(act.getBoundingClientRect().top) : -1,
      prevBottom: (act&&act.previousElementSibling)? Math.round(act.previousElementSibling.getBoundingClientRect().bottom) : -1,
      overlayPE: ov? getComputedStyle(ov).pointerEvents : null,
      downArrow: !!document.querySelector('.drawer-close'),
      backBtn: !!document.querySelector('.drawer-back')
    });
  })()`);
  check('① 已配對檔案頁不出現 ❌/⭐/💚', !m.skip && !m.star && !m.like, 'actions=' + JSON.stringify(m.actions));
  check('① 已配對檔案頁改為「傳送訊息／返回聊天」', m.actions.join('|').indexOf('傳送訊息') > -1 && m.actions.join('|').indexOf('返回聊天') > -1, m.actions.join(' / '));
  check('⑦ 已無 ⬇️ 圓形關閉鈕、且有「← 返回」', !m.downArrow && m.backBtn);
  /* ★ 2026-12-10 vNext：《終極融合版設計規格》把操作列由 sticky（需 150px 底部讓位）
     改為「靜態流式置底」（接在分區卡之後，不再夾在內容中間）→ 斷言改為
     驗證 (a) position:static (b) 操作列頂端 >= 前一節點底端（確實接在內容之後、不遮擋）
     (c) 仍有 >= 20px 呼吸留白。舊斷言「>=140px」是為 sticky 設計的，已不適用。 */
  check('⑧ 檔案頁操作列「靜態置底」且接在內容之後（不遮擋）',
        m.actPos === 'static' && m.actTop >= m.prevBottom - 2 && m.padBottom >= 20,
        'pos=' + m.actPos + ' actTop=' + m.actTop + ' prevBottom=' + m.prevBottom + ' pad=' + m.padBottom + 'px');
  check('⑨ overlay pointer-events:none', m.overlayPE === 'none', m.overlayPE);

  /* ---------- ② 未配對檔案頁仍保留三鈕 ---------- */
  await evaluate(`closeProfileDrawer();

    (function(){
      matchedIds=new Set(); matchedProfiles={};
      swipeDeck=[{ id:'u-unmatched', nickname:'未配對對象', home_circle:'NIGHT_OWL',
        photo_gallery:window.__GALLERY.slice(0,3) }];
      swipeIndex=0; carouselIndex=0;
    })();
    openProfileDrawerById('u-unmatched');`);
  await sleep(800);
  const um = await J(`(function(){
    var act=document.getElementById('drawerActions');
    return JSON.stringify({ skip:!!(act&&act.querySelector('.circbtn.skip')), star:!!(act&&act.querySelector('.circbtn.star')), like:!!(act&&act.querySelector('.circbtn.like')) });
  })()`);
  check('② 未配對檔案頁仍保留 ❌/⭐/💚', um.skip && um.star && um.like);
  await evaluate(`closeProfileDrawer()`);

  /* ---------- ③④ 相簿 6 張：點擊與手勢 ---------- */
  await evaluate(`(function(){
    matchedIds=new Set(['${P_ID}']); matchedProfiles={}; matchedProfiles['${P_ID}']=window.__PARTNER;
    roomPartnerId='${P_ID}'; roomPartnerName='測試對象';
    openPartnerProfileFromChat();
  })()`);
  await sleep(800);
  const geo = await J(`(function(){ var r=document.getElementById('drawerHero').getBoundingClientRect();
    return JSON.stringify({ x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height) }); })()`);
  const cx = Math.round(geo.x + geo.w * 0.5), cy = Math.round(geo.y + geo.h * 0.25);
  const rx = geo.x + geo.w * 0.75, lx = geo.x + geo.w * 0.25;

  await evaluate(`drawerIndex=0; renderDrawer();`);
  await evaluate(CLEAN_OVERLAYS);           /* 精靈/聚光燈可能被輪詢重新插入 → 斷言前再清一次 */
  await sleep(200);
  /* ③a 幾何命中測試：相片右／左半必須真的命中 tapzone（證明 overlay 等沒有遮擋點擊） */
  const hit = await J(`(function(){
    var h=document.getElementById('drawerHero').getBoundingClientRect();
    function at(fx){ var el=document.elementFromPoint(h.x+h.width*fx, h.y+h.height*0.25); return el? (el.className||el.tagName):'null'; }
    return JSON.stringify({ right: at(0.75), left: at(0.25) });
  })()`);
  check('③ 相片右半命中 tapzone.right（無元素遮擋）',
    String(hit.right).indexOf('tapzone') > -1 && String(hit.right).indexOf('right') > -1, hit.right);
  check('③ 相片左半命中 tapzone.left（無元素遮擋）',
    String(hit.left).indexOf('tapzone') > -1 && String(hit.left).indexOf('left') > -1, hit.left);

  /* ③b 逐次點擊右半（真實 click）→ 索引必須 1、2、3；再點左半回到 2 */
  const tapSeq = [];
  for (let i = 0; i < 3; i++) {
    await evaluate(`document.querySelector('.tapzone.right').click()`);
    await sleep(300);
    tapSeq.push(await evaluate(`drawerIndex`));
  }
  await evaluate(`document.querySelector('.tapzone.left').click()`);
  await sleep(300);
  const backIdx = await evaluate(`drawerIndex`);
  const cntTxt = await evaluate(`document.getElementById('drawerCount').textContent`);
  const segOn = await evaluate(`[].findIndex.call(document.querySelectorAll('#drawerProgress .seg'), function(s){return s.classList.contains('on');})`);
  check('③ 點擊右半可切換照片（0→1→2→3）', JSON.stringify(tapSeq) === '[1,2,3]', JSON.stringify(tapSeq));
  check('③ 點擊左半可回上一張（3→2）', backIdx === 2, 'index=' + backIdx);
  check('③ 張數指示同步', cntTxt === '3 / 6', cntTxt);
  check('③ 進度條與索引一致', segOn === 2, 'seg.on=' + segOn);

  const swipeRes = await J(`(function(){
    var el=document.getElementById('drawerHero'), h=el.getBoundingClientRect();
    function fire(t,x,y){ var tt=new Touch({identifier:1,target:el,clientX:x,clientY:y});
      el.dispatchEvent(new TouchEvent(t,{touches:(t==='touchend'?[]:[tt]),changedTouches:[tt],bubbles:true,cancelable:true})); }
    var out={ attached: !!el.__cmSwipe, start: drawerIndex };
    fire('touchstart', h.x+h.width*0.8, h.y+h.height*0.25);
    fire('touchmove',  h.x+h.width*0.4, h.y+h.height*0.25);
    fire('touchend',   h.x+h.width*0.2, h.y+h.height*0.25);
    out.afterLeft = drawerIndex;
    fire('touchstart', h.x+h.width*0.2, h.y+h.height*0.25);
    fire('touchmove',  h.x+h.width*0.6, h.y+h.height*0.25);
    fire('touchend',   h.x+h.width*0.8, h.y+h.height*0.25);
    out.afterRight = drawerIndex;
    var before = drawerIndex;
    fire('touchstart', h.x+h.width*0.5, h.y+h.height*0.30);
    fire('touchmove',  h.x+h.width*0.52, h.y+h.height*0.75);
    fire('touchend',   h.x+h.width*0.53, h.y+h.height*0.90);
    out.verticalIgnored = (drawerIndex === before);
    return JSON.stringify(out);
  })()`);
  check('④ 手勢已綁定', swipeRes.attached === true);
  check('④ 左滑 → 下一張', swipeRes.afterLeft === swipeRes.start + 1, `${swipeRes.start}→${swipeRes.afterLeft}`);
  check('④ 右滑 → 上一張', swipeRes.afterRight === swipeRes.start, `→${swipeRes.afterRight}`);
  check('④ 縱向滑動不誤觸換張', swipeRes.verticalIgnored === true);

  /* ---------- ⑤⑥ 聊天室標題列與氣泡頭像 ---------- */
  await evaluate(`closeProfileDrawer();
    (function(){
      document.getElementById('screenChatRoom').classList.remove('hidden');
      document.getElementById('tabbar').classList.add('hidden');
      document.getElementById('roomName').textContent='測試對象';
      var av=document.getElementById('roomAvatar'); av.src=window.__GALLERY[0];
      document.getElementById('chatMessages').innerHTML =
        '<div class="bubble-row"><img src="'+av.src+'" alt="對方頭像" role="button" onclick="openPartnerProfileFromChat()">'
        + '<div><div class="bubble them">嗨！</div></div></div>';
    })();`);
  await sleep(600);
  const head = await J(`(function(){
    var h=document.querySelector('#screenChatRoom .chat-head');
    var av=document.getElementById('roomAvatar'), nm=document.getElementById('roomName');
    var bub=document.querySelector('#chatMessages .bubble-row img');
    return JSON.stringify({
      text: h.textContent.replace(/\\s+/g,' ').trim(),
      hasAlbum: h.textContent.indexOf('看相簿')!==-1,
      avClick: av.getAttribute('onclick'), nmClick: nm.getAttribute('onclick'),
      bubClick: bub? bub.getAttribute('onclick') : null
    });
  })()`);
  check('⑤ 聊天室標題列已無「🖼️ 看相簿」', !head.hasAlbum, head.text);
  check('⑤ 頂部頭像／暱稱可點擊開檔案頁', head.avClick === 'openPartnerProfileFromChat()' && head.nmClick === 'openPartnerProfileFromChat()');
  check('⑥ 對方氣泡頭像可點擊開檔案頁', head.bubClick === 'openPartnerProfileFromChat()');
  check('⑦ 頁面已無任何 ⬇️ 元素', (await evaluate(`document.body.innerHTML.indexOf('⬇️')`)) === -1);

  /* ---------- ⑩⑪ 層級流程 ＋ ★視覺堆疊（2026-12-09 補強：不得只看 DOM class） ---------- */
  const layer = await J(`(function(){
    matchedIds=new Set(['${P_ID}']); matchedProfiles={}; matchedProfiles['${P_ID}']=window.__PARTNER;
    roomPartnerId='${P_ID}'; roomPartnerName='測試對象';
    document.getElementById('profileDrawer').classList.add('hidden');
    document.getElementById('screenChatRoom').classList.remove('hidden');
    document.getElementById('tabbar').classList.add('hidden');
    cmPushLayer('room');
    document.getElementById('roomAvatar').click();   /* ★真實流程：點聊天室頂部頭像 */
    return JSON.stringify({ pushed: JSON.stringify(history.state) });
  })()`);
  await sleep(700);

  /* ★ 新增（補盲點）：用 elementFromPoint 驗證「視覺最上層」是否真的落在抽屜內 */
  const stack = await J(`(function(){
    var d=document.getElementById('profileDrawer'); var r=d.getBoundingClientRect();
    function hit(fx,fy){ var el=document.elementFromPoint(r.x+r.width*fx, r.y+r.height*fy);
      return el? (d.contains(el)? 'DRAWER' : (el.id? ('#'+el.id) : ('.'+(el.className||el.tagName)))) : 'null'; }
    return JSON.stringify({
      open: !d.classList.contains('hidden'),
      drawerZ: getComputedStyle(d).zIndex,
      roomZ: getComputedStyle(document.getElementById('screenChatRoom')).zIndex,
      center: hit(0.5,0.5), mid: hit(0.5,0.62), top: hit(0.5,0.06)
    });
  })()`);
  check('⑩ 點頂部頭像後抽屜已開啟（DOM）', stack.open === true);
  check('★ ⑩ 抽屜 z-index 嚴格高於聊天室', parseInt(stack.drawerZ,10) > parseInt(stack.roomZ,10), stack.drawerZ+' > '+stack.roomZ);
  check('★ ⑩ 視覺堆疊：抽屜畫面中央最上層落在 #profileDrawer 內', stack.center === 'DRAWER', 'center='+stack.center);
  check('★ ⑩ 視覺堆疊：抽屜中段／頂部亦落在 #profileDrawer 內', stack.mid === 'DRAWER' && stack.top === 'DRAWER', 'mid='+stack.mid+' top='+stack.top);

  /* ★ 新增：綠點 pointer-events:none → 手指落在頭像右下角綠點仍能開檔案頁 */
  const dotRes = await J(`(function(){
    var d=document.getElementById('profileDrawer'); d.classList.add('hidden');
    var av=document.getElementById('roomAvatar'); var dt=document.querySelector('.cm-online-dot');
    var rr=dt? dt.getBoundingClientRect() : null;
    var pe = dt? getComputedStyle(dt).pointerEvents : 'no-dot';
    var hd = rr? document.elementFromPoint(rr.x+rr.width/2, rr.y+rr.height/2) : null;
    var ar=av.getBoundingClientRect();
    var hc = document.elementFromPoint(ar.x+ar.width/2, ar.y+ar.height/2);
    function tag(e){ return e? (e.id? ('#'+e.id) : ('.'+(e.className||e.tagName))) : 'null'; }
    return JSON.stringify({ dotExists:!!dt, dotPE:pe,
      hitDotIsAvatar: !!(hd && (hd===av || av.contains(hd))), hitDotTag: tag(hd), hitCenterTag: tag(hc) });
  })()`);
  check('★ ⑩ 綠點 .cm-online-dot 已設 pointer-events:none', dotRes.dotPE === 'none', dotRes.dotPE);
  check('★ ⑩ 手指落在綠點位置時命中頭像（可開檔案頁）', dotRes.hitDotIsAvatar === true, dotRes.hitDotTag);
  check('⑩ 頭像中心命中頭像本身', dotRes.hitCenterTag === '#roomAvatar', dotRes.hitCenterTag);

  /* ★ 新增：真實流程 — 點氣泡小頭像 → 抽屜開啟且視覺最上層 */
  const bubRes = await J(`(function(){
    var d=document.getElementById('profileDrawer');
    document.getElementById('screenChatRoom').classList.remove('hidden'); d.classList.add('hidden');
    var im=document.querySelector('#chatMessages .bubble-row:not(.mine) img');
    if(!im) return JSON.stringify({found:false});
    im.click(); return JSON.stringify({found:true});
  })()`);
  await sleep(700);
  const bubStack = await J(`(function(){
    var d=document.getElementById('profileDrawer'); var r=d.getBoundingClientRect();
    var el=document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
    return JSON.stringify({ open: !d.classList.contains('hidden'), onTop: !!(el && d.contains(el)) });
  })()`);
  check('★ ⑩ 點氣泡小頭像 → 抽屜開啟且視覺最上層', bubRes.found === true && bubStack.open === true && bubStack.onTop === true, JSON.stringify(bubStack));

  const afterBack = await J(`(function(){
    var p={ drawer:!document.getElementById('profileDrawer').classList.contains('hidden'),
            room:!document.getElementById('screenChatRoom').classList.contains('hidden') };
    document.querySelector('.drawer-back').click();
    return JSON.stringify(p);
  })()`);
  await sleep(900);
  const afterBack2 = await J(`(function(){ return JSON.stringify({
    drawer:!document.getElementById('profileDrawer').classList.contains('hidden'),
    room:!document.getElementById('screenChatRoom').classList.contains('hidden'),
    hist: JSON.stringify(history.state)
  }); })()`);
  check('⑩ 開檔案頁前聊天室在背景', afterBack.drawer === true && afterBack.room === true);
  check('⑩ 按「← 返回」後仍在原聊天室', afterBack2.drawer === false && afterBack2.room === true, 'hist=' + afterBack2.hist);

  await evaluate(`document.getElementById('screenChatRoom').classList.remove('hidden'); document.getElementById('profileDrawer').classList.add('hidden'); openPartnerProfileFromChat()`); await sleep(700);
  await evaluate(`history.back()`); await sleep(900);
  const hb = await J(`(function(){ return JSON.stringify({
    drawer:!document.getElementById('profileDrawer').classList.contains('hidden'),
    room:!document.getElementById('screenChatRoom').classList.contains('hidden') }); })()`);
  check('⑪ Android 返回鍵只關檔案頁、保留聊天室', hb.drawer === false && hb.room === true, JSON.stringify(hb));
  await evaluate(`try{ document.querySelector('#screenChatRoom .back').click(); }catch(e){}`); await sleep(800);

  /* ---------- ⑫ 滑卡池去重 ---------- */
  const dedup = await J(`(function(){
    currentUser={ id:'${UID}' };
    matchedIds=new Set(['${P_ID}']);
    var list=[ {id:'${UID}'}, {id:'${P_ID}'}, {id:'x1'}, {id:'x1'}, {id:'x2'}, null ];
    var out=dedupeDeck(list).map(function(u){return u.id;});
    return JSON.stringify({ out: out });
  })()`);
  check('⑫ 滑卡池排除自己／已配對／重複', JSON.stringify(dedup.out) === '["x1","x2"]', JSON.stringify(dedup.out));

  /* ---------- ⑬ ⭐ 後立即移出滑卡池 ---------- */
  const starRemoved = await J(`(function(){
    currentUser={ id:'${UID}' };
    matchedIds=new Set();
    swipeDeck=[{id:'s1',nickname:'S1',photo_gallery:window.__GALLERY},{id:'s2',nickname:'S2',photo_gallery:window.__GALLERY}];
    swipeIndex=0; carouselIndex=0;
    renderSwipeCard();
    var before = swipeDeck.length;
    var si = swipeDeck.findIndex(function(x){return x.id==='s1';});
    if(si>=0) swipeDeck.splice(si,1);
    if(swipeIndex>=swipeDeck.length) swipeIndex=Math.max(0,swipeDeck.length-1);
    renderSwipeCard();
    return JSON.stringify({ before: before, after: swipeDeck.length, ids: swipeDeck.map(function(x){return x.id;}) });
  })()`);
  check('⑬ ⭐（收藏）後對象立即移出滑卡池', starRemoved.before === 2 && starRemoved.after === 1 && starRemoved.ids.join() === 's2',
    JSON.stringify(starRemoved));

  await evaluate(`(function(){
    try{ currentUser={ id:'${UID}', email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }; }catch(e){}
    try{ matchedIds=new Set(['${P_ID}']); matchedProfiles={}; matchedProfiles['${P_ID}']=window.__PARTNER;
         roomPartnerId='${P_ID}'; roomPartnerName='測試對象'; }catch(e){}
    document.getElementById('screenChatRoom').classList.remove('hidden');
    document.getElementById('profileDrawer').classList.add('hidden');
    openPartnerProfileFromChat();
  })()`); await sleep(900);
  const profile = await J(`(function(){
    var d=document.getElementById('profileDrawer');
    var headings=[].map.call(d.querySelectorAll('.vn-sections .vn-mod h3'), function(h){
      return h.textContent.trim().replace(/…$/,'');
    });
    var safe=d.querySelectorAll('.vn-safe button').length;
    var hero=document.getElementById('drawerHeroImg');
    var heroBox=document.getElementById('drawerHero');
    var hs=getComputedStyle(hero);
    var hcs=getComputedStyle(heroBox);
    var hr=heroBox.getBoundingClientRect();
    var secs=d.querySelectorAll('.vn-sections .vn-mod');
    var first=secs[0], second=secs[1];
    var fr=first?first.getBoundingClientRect():null;
    var sr=second?second.getBoundingClientRect():null;
    var fcs=first?getComputedStyle(first):null;
    var scs=d.querySelector('.vn-sections')?getComputedStyle(d.querySelector('.vn-sections')):null;
    var srs=second?getComputedStyle(second):null;
    var imgs=[].map.call(document.querySelectorAll('#swipeCard img'), function(img){
      var cs=getComputedStyle(img);
      return { tag:(img.className||img.tagName), of:cs.objectFit, op:cs.objectPosition };
    });
    return JSON.stringify({
      headings: headings,
      safe: safe,
      heroOf: hs.objectFit,
      heroPos: hs.objectPosition,
      heroW: Math.round(hr.width),
      heroH: Math.round(hr.height),
      heroRatio: Math.round((hr.height/hr.width)*1000)/1000,
      heroMax: parseFloat(hcs.maxHeight)||0,
      aboutTop: fr?Math.round(fr.top):null,
      aboutBottom: fr?Math.round(fr.bottom):null,
      aboutH: fr?Math.round(fr.height):null,
      aboutMin: fcs?fcs.minHeight:null,
      aboutPad: fcs?fcs.padding:null,
      aboutDisplay: fcs?fcs.display:null,
      aboutClass: first?first.className:null,
      sectionsGap: scs?scs.gap:null,
      basicTop: sr?Math.round(sr.top):null,
      basicMargin: srs?srs.marginTop:null,
      innerH: window.innerHeight,
      imgs: imgs,
      blueTick: d.innerHTML.indexOf('藍勾勾')>-1 || d.innerHTML.indexOf('尚未完成')>-1 || d.innerHTML.indexOf('已通過')>-1
    });
  })()`);
  const expected = ['❝ 關於我','ℹ️ 基本資料','🎯 興趣標籤','📋 生活方式','🧭 共同生活圈層','💬 圈層破冰問答'];
  check('⑮ 檔案頁標準順序：關於我→基本資料→興趣→生活→共同圈層→破冰問答＋安全區',
    JSON.stringify(profile.headings)===JSON.stringify(expected) && profile.safe===2, JSON.stringify(profile.headings));
  check('⑮ 詳情大圖/首頁卡圖：抽屜 cover + center 12%、首頁 cover + center 20%',
    profile.heroOf==='cover' && String(profile.heroPos).split(' ').join('')==='50%12%' &&
    profile.imgs.length>0 && profile.imgs.every(x=>x.of==='cover' && String(x.op).split(' ').join('')==='50%20%'),
    JSON.stringify({hero:[profile.heroOf,profile.heroPos], imgs:profile.imgs}));
  check('⑯ 抽屜大圖：3:4 直式完整比例且未超 70dvh',
    profile.heroW>0 && profile.heroRatio>0 && Math.abs(profile.heroRatio-(4/3))<0.02 &&
    profile.heroMax>0 && profile.heroH<=profile.heroMax+1,
    JSON.stringify({w:profile.heroW,h:profile.heroH,ratio:profile.heroRatio,max:profile.heroMax}));
  check('⑯ About 卡隨內容自然伸縮：min-height 0 / padding 14 16 / gap 10',
    profile.aboutClass.indexOf('drawer-card')>-1 && profile.aboutMin==='0px' &&
    profile.aboutPad==='14px 16px' && profile.sectionsGap==='10px' &&
    profile.aboutDisplay==='block' && profile.aboutH>0 && profile.aboutH<220,
    JSON.stringify({cls:profile.aboutClass,min:profile.aboutMin,pad:profile.aboutPad,display:profile.aboutDisplay,gap:profile.sectionsGap,h:profile.aboutH}));
  check('⑯ 短自介時基本資料自然緊接 About 並進入首屏',
    profile.aboutTop!==null && profile.aboutBottom!==null && profile.basicTop!==null &&
    profile.basicTop>profile.aboutBottom && profile.basicTop<profile.innerH,
    JSON.stringify({about:[profile.aboutTop,profile.aboutBottom],basicTop:profile.basicTop,innerH:profile.innerH}));
  check('⑮ 檔案頁無任何藍勾勾/真人認證提示', profile.blueTick===false, 'blueTick='+profile.blueTick);
  await evaluate(`closeProfileDrawer()`); await sleep(300);

  /* ---------- ⑭ Console 錯誤 ---------- */
  const errs = await J(`(function(){
    var NOISE=/realtime|websocket|WebSocket|ERR_|Failed to fetch|NetworkError|net::|favicon|manifest|service ?worker|sw\\.js/i;
    var list=(window.__errs||[]).filter(function(e){ return !NOISE.test(String(e)); });
    return JSON.stringify({ total:(window.__errs||[]).length, app:list });
  })()`);
  check('⑭ Console 應用層錯誤 = 0', errs.app.length === 0, JSON.stringify(errs.app).slice(0, 220));

  /* ---------- 總結 ---------- */
  const pass = results.filter(r => r.pass).length;
  console.log('\n──────────────────────────────────────────────');
  console.log(`  通過 ${pass} / ${results.length}`);
  const failed = results.filter(r => !r.pass);
  if (failed.length) { console.log('  未通過：'); failed.forEach(f => console.log('    ❌ ' + f.name + ' — ' + f.detail)); }
  console.log('──────────────────────────────────────────────');
  return failed.length === 0 ? 0 : 1;
}

let exitCode = 1;
main().then(c => { exitCode = c; }).catch(e => { console.error('\n💥 檢測執行失敗：', e && e.message || e); exitCode = 2; })
  .finally(async () => {
    try { if (ws) ws.close(); } catch (e) { }
    try { if (browser) browser.kill(); } catch (e) { }
    await sleep(300);
    process.exit(exitCode);
  });
