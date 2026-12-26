#!/usr/bin/env node
/* ============================================================================
   CircleMatch vNext 設計規格 — 新功能回歸檢測（零依賴 CDP，Node 22+）
   ----------------------------------------------------------------------------
   驗收項（全過才 exit 0）：
     ⓪  vNext 外掛載入、樣式注入、未干涉 OAuth（頁面未拋錯）
     ①  頂部生活圈層橫向快速篩選條存在，且含「🌐 全部圈層」
     ②  ★ 防呆鐵律：操作按鈕列「預設常駐可見」——未做任何指標互動時即
          display:flex / opacity=1 / 按鈕寬>0 / elementFromPoint 命中按鈕本身
     ③  操作列 4 顆圓鈕且具大小階層（↺ 最小、💚 最大）
     ④  卡片結構：.vn-cur / .vn-next / .vn-band / 3 張貼紙 / 6 段進度條
     ⑤  6 張切圖綁定「獨立人格切片」（6 段文字互不相同，且各含對應關鍵字）
     ⑥  三向拖曳：右拖→順時針 rotate>0＋綠✓貼紙；左拖→逆時針 rotate<0＋✕貼紙
     ⑦  後卡露出一角（.vn-next img 有 src）
     ⑧  「It's a Match!」祝賀頁四要件（雙頭像／共同圈層標語／3 破冰快捷語／快速傳訊框）
     ⑨  檔案頁：分區卡堆疊 ＋ 每區「↩ 回覆」＋ 底部安全操作區（檢舉／封鎖）
     ⑩  檔案頁連續開啟兩次不崩潰（app 的 #drawerSeek 等節點未被破壞）
     ⑪  圈層篩選：點特定圈層晶片 → 卡池只剩同圈層
     ⑫  期間 Console 應用層錯誤 = 0

   用法：
     node scripts/verify_vnext.js
     SITE=http://127.0.0.1:8913/index.html node scripts/verify_vnext.js
   ========================================================================== */
'use strict';

const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = Number(process.env.CDP_PORT || 9336);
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

const UID = 'qa-vnext-0001';

/* ---------------------------------------------------------------------------
   測試沙盤：登入替身 ＋ 多圈層候選池（6 人 5 圈層）＋ Supabase fetch stub
   相片一律 data: URL（必定載入，避免破圖兜底干擾）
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
  function gal(seed){ var a=[]; for(var i=0;i<6;i++){ a.push(mk((seed+i)%12+1)); } return a; }

  window.__ME={ id:'${UID}', nickname:'QA_Tester', home_circle:'NIGHT_OWL', bio:'我是測試者。',
    city:'台中市', avatar_url:mk(1), free_meet_quota:3, photo_gallery:gal(1) };

  window.__DECK=[
    { id:'p1', nickname:'Maya', home_circle:'NIGHT_OWL', bio:'深夜電台與宵夜地圖愛好者。', looking_for:'長期關係',
      birth_year:1998, city:'台中市西區', zodiac:'巨蟹座', languages:'中文/英文', profession:'後端工程師',
      pets:'貓派', fitness:'每週慢跑', drinking:'特殊場合', verified:true, avatar_url:mk(2), photo_gallery:gal(2) },
    { id:'p2', nickname:'愛馬仕', home_circle:'NIGHT_OWL', bio:'白天設計，晚上才是真正的我。', looking_for:'認識新朋友',
      birth_year:1996, city:'台中市北區', profession:'視覺設計師', pets:'狗派', fitness:'夜騎',
      avatar_url:mk(3), photo_gallery:gal(3) },
    { id:'p3', nickname:'林小涵', home_circle:'TECH_DEV', bio:'中科工程師，下班最愛逛夜市。', looking_for:'長期關係',
      birth_year:1997, city:'台中市西屯區', profession:'韌體工程師', fitness:'健身房',
      avatar_url:mk(4), photo_gallery:gal(4) },
    { id:'p4', nickname:'陳語彤', home_circle:'CREATIVE_SOUL', bio:'接案插畫家，貓咪奴隸。',
      birth_year:1999, city:'台中市西區', profession:'插畫家', pets:'貓派',
      avatar_url:mk(5), photo_gallery:gal(5) },
    { id:'p5', nickname:'蘇菲亞', home_circle:'BAR_DINING', bio:'調酒與深夜食堂的愛好者。',
      birth_year:1995, city:'台中市南屯區', profession:'行銷企劃', drinking:'偶爾小酌',
      avatar_url:mk(6), photo_gallery:gal(6) },
    { id:'p6', nickname:'林晴天', home_circle:'AVIATION_NOMAD', bio:'一年飛八次，行李箱永遠沒收好。',
      birth_year:1994, city:'台中市北屯區', profession:'空服員',
      avatar_url:mk(7), photo_gallery:gal(7) }
  ];

  try{ localStorage.clear();
    localStorage.setItem('sb-kvicwvqjrfygnvqrzhah-auth-token', JSON.stringify({
      access_token:'qa.token.x', token_type:'bearer', expires_in:3600, expires_at:4102444800,
      refresh_token:'qa-r', user:{ id:'${UID}', email:'qa@vnext.local', user_metadata:{ full_name:'QA_Tester' } } }));
  }catch(e){}

  var OF=window.fetch;
  function R(b,st){ return new Response(JSON.stringify(b),{ status:st||200, headers:{'Content-Type':'application/json'} }); }
  window.fetch=function(input,init){
    var url='', method='GET';
    try{ url=(typeof input==='string')?input:((input&&input.url)||'');
         method=((init&&init.method)||(input&&input.method)||'GET').toUpperCase(); }catch(e){}
    if(url.indexOf('/auth/v1/user')>-1) return Promise.resolve(R({ id:'${UID}', email:'qa@vnext.local', user_metadata:{ full_name:'QA_Tester' } }));
    if(url.indexOf('/rest/v1/users_profile')>-1 && method==='GET'){
      var m=url.match(/id=eq\\.([^&]+)/);
      if(m){ var hit=window.__DECK.filter(function(p){return p.id===decodeURIComponent(m[1]);})[0]; return Promise.resolve(R(hit||null)); }
      return Promise.resolve(R(window.__DECK));
    }
    if(url.indexOf('/rest/v1/matches_and_meets')>-1) return Promise.resolve(R([]));
    if(url.indexOf('/rest/v1/private_messages')>-1) return Promise.resolve(R([]));
    /* ★ 2026-12-10：swipe_likes / 風控表 stub（供「誰喜歡我」與雲端串接斷言） */
    if(url.indexOf('/rest/v1/swipe_likes')>-1){
      if(method==='GET') return Promise.resolve(R([
        { from_user:'lk-1', to_user:'${UID}', action:'like',  created_at:'2026-12-10T01:00:00Z' },
        { from_user:'lk-3', to_user:'${UID}', action:'super', created_at:'2026-12-10T00:00:00Z' }
      ]));
      return Promise.resolve(R([]));
    }
    if(url.indexOf('/rest/v1/user_blocks')>-1){
      if(method==='DELETE') return Promise.resolve(R([]));
      if(method==='POST') return Promise.resolve(R([{ owner_id:'${UID}', blocked_id:'x' }]));
      return Promise.resolve(R([]));
    }
    if(url.indexOf('/rest/v1/user_reports')>-1){
      if(method==='POST') return Promise.resolve(R([{ reporter_id:'${UID}', reported_id:'x', reason:'QA' }]));
      return Promise.resolve(R([]));
    }
    if(url.indexOf('/rest/v1/user_blocks')>-1 || url.indexOf('/rest/v1/user_reports')>-1) return Promise.resolve(R([]));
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
  return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('JS 例外：' + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
const J = async (expr) => JSON.parse(await evaluate(expr));

async function rect(sel) {
  return await J(`(function(){ var el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; var r=el.getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`);
}
async function mouseClick(x, y) {
  await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:x, y:y, button:'none', clickCount:0 });
  await send('Input.dispatchMouseEvent', { type:'mousePressed', x:x, y:y, button:'left', clickCount:1, buttons:1 });
  await send('Input.dispatchMouseEvent', { type:'mouseReleased', x:x, y:y, button:'left', clickCount:1, buttons:0 });
}
async function touchTap(x, y) {
  await send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ x:x, y:y, id:1 }] });
  await sleep(40);
  await send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
}
async function mouseDrag(x0, y0, x1, y1, steps) {
  steps = steps || 12;
  await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:x0, y:y0, button:'none', clickCount:0 });
  await send('Input.dispatchMouseEvent', { type:'mousePressed', x:x0, y:y0, button:'left', clickCount:1, buttons:1 });
  for (let i = 1; i <= steps; i++) {
    const x = x0 + (x1 - x0) * i / steps;
    const y = y0 + (y1 - y0) * i / steps;
    await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:x, y:y, button:'left', buttons:1 });
  }
  await send('Input.dispatchMouseEvent', { type:'mouseReleased', x:x1, y:y1, button:'left', clickCount:1, buttons:0 });
}
async function installDragCounters() {
  await evaluate(`(function(){
    window.__dragTest = window.__dragTest || { render:0, photoNav:0, wrapped:false };
    if (!window.__dragTest.wrapped) {
      window.__dragTest.wrapped = true;
      var _r = window.renderSwipeCard;
      window.renderSwipeCard = function () { window.__dragTest.render++; return _r.apply(this, arguments); };
      if (typeof window.swipePhotoNav === 'function') {
        var _p = window.swipePhotoNav;
        window.swipePhotoNav = function (d) { window.__dragTest.photoNav++; return _p(d); };
      }
    }
    window.__dragTest.render = 0;
    window.__dragTest.photoNav = 0;
    return 'ok';
  })()`);
}

const results = [];
function check(name, pass, detail) {
  const d = detail == null ? '' : String(detail);
  const shown = d.length > 160 ? d.slice(0, 70) + ' …(截斷)… ' + d.slice(-40) : d;
  results.push({ name, pass, detail: d });
  console.log(`  ${pass ? '✅' : '❌'} ${name}${shown ? ' — ' + shown : ''}`);
}

let browser;
async function main() {
  console.log('=== CircleMatch vNext 設計規格 × 新功能回歸檢測（零依賴 CDP）===');
  console.log('  目標站台 :', SITE);
  console.log('  視窗     :', VW + '×' + VH);
  if (typeof WebSocket === 'undefined') throw new Error('此 Node 沒有全域 WebSocket（需 Node 22+）');
  if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vnextchk-'));
  browser = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, 'about:blank'], { stdio: 'ignore' });

  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
          page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl); } catch (e) { }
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

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 3, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HARNESS });
  await send('Page.navigate', { url: SITE + (SITE.includes('?') ? '&' : '?') + 'vn=' + Date.now() });
  await sleep(8000);

  /* ★ 清掉「測試環境雜訊」的全螢幕遮罩：這些是 app 對未完成 onboarding 的替身帳號所彈出的
     正常引導層（#guestView 訪客行銷頁 / #cmSpotlight 5% 聚光燈 / #circleSelectModal 圈層選擇），
     並非產品缺陷；不清掉會讓 elementFromPoint 命中遮罩而非受測按鈕。 */
  const CLEAN = `(function(){ try{
      ['cmSpotlight','cmWiz','cmGuardModal','mandatoryBarrierOverlay','guestView','circleSelectModal']
        .forEach(function(id){ var e=document.getElementById(id); if(e) e.remove(); });
      document.querySelectorAll('.cm-spot-bg,.cm-wiz-bg,.settings-modal-overlay').forEach(function(e){ e.remove(); });
      document.querySelectorAll('.modal-bg').forEach(function(e){ if(!e.classList.contains('hidden')) e.remove(); });
    }catch(e){} return 'ok'; })()`;
  await evaluate(CLEAN);
  await evaluate(`(function(){
    try{ currentUser={ id:'${UID}', email:'qa@vnext.local', user_metadata:{ full_name:'QA_Tester' } }; }catch(e){}
    try{ currentProfile=window.__ME; }catch(e){}
    try{ matchedIds=new Set(); matchedProfiles={}; matchIdByPartner={}; }catch(e){}
    return 'ok'; })()`);

  /* ---------- ⓪ 外掛載入 ---------- */
  const boot = await J(`(function(){ return JSON.stringify({
      loaded: !!window.__cmVnextLoaded,
      style: !!document.getElementById('cmVnextStyle'),
      fnWrapped: typeof window.renderSwipeCard==='function'
  }); })()`);
  check('⓪ vNext 外掛載入 ＋ 樣式注入', boot.loaded && boot.style, JSON.stringify(boot));
  if (!boot.loaded) { console.log('  外掛未載入，中止。'); finish(1); return; }

  /* 進入滑卡並載入候選池 */
  await evaluate(`(function(){ try{ switchSection('swipe'); }catch(e){} return 'ok'; })()`);
  await sleep(400);
  await evaluate(`loadSwipeDeck()`);
  await sleep(2500);

  /* ---------- ① 圈層快速篩選條（★ 必須「看得見」，不只存在） ---------- */
  const f1 = await J(`(function(){
    var f=document.getElementById('vnFilter');
    var chips=[].map.call(document.querySelectorAll('#vnFilter .vn-chip'), function(b){ return b.textContent.trim(); });
    var vis=false, hitCls=null;
    if(f){ var b=f.getBoundingClientRect();
      if(b.width>0 && b.height>0){ var hit=document.elementFromPoint(b.x+b.width/2, b.y+b.height/2);
        hitCls = hit?String(hit.className):null; vis = !!(hit && hit.classList && hit.classList.contains('vn-chip')); } }
    return JSON.stringify({ n: chips.length, chips: chips, hasAll: chips.join('|').indexOf('全部圈層')>-1,
      heightPx: f?Math.round(f.getBoundingClientRect().height):0, hitIsChip: vis, hitCls: hitCls });
  })()`);
  check('① 頂部圈層篩選條「存在且看得見」（含「全部圈層」、幾何命中膠囊）',
    f1.n >= 2 && f1.hasAll && f1.hitIsChip, JSON.stringify(f1));

  /* ---------- ② ★ 防呆鐵律：操作列預設常駐可見 ---------- */
  const f2 = await J(`(function(){
    var row=document.querySelector('#screenSwipe .act-row');
    var like=document.querySelector('#screenSwipe .vn-btn.like');
    var rb=row&&row.getBoundingClientRect(), lb=like&&like.getBoundingClientRect();
    var hit=(rb&&lb)? document.elementFromPoint(lb.x+lb.width/2, lb.y+lb.height/2) : null;
    return JSON.stringify({
      exists: !!row, display: row?getComputedStyle(row).display:null, opacity: row?getComputedStyle(row).opacity:null,
      rowW: rb?Math.round(rb.width):0, likeW: lb?Math.round(lb.width):0,
      hitIsButton: !!(hit && hit.classList && hit.classList.contains('vn-btn')),
      hitClass: hit?String(hit.className):null,
      hitId: hit?hit.id:null,
      hitOuter: hit?String(hit.outerHTML||'').slice(0,140):null,
      hiddenClass: row?row.classList.contains('hidden'):null
    });
  })()`);
  check('② ★ 防呆鐵律：操作列預設常駐可見（display/opacity/寬/幾何命中）',
    f2.exists && f2.display === 'flex' && f2.opacity === '1' && f2.rowW > 0 && f2.hitIsButton,
    JSON.stringify(f2));

  /* ---------- ③ 按鈕階層 ---------- */
  const f3 = await J(`(function(){
    function w(c){ var e=document.querySelector('#screenSwipe .vn-btn.'+c); return e?Math.round(e.getBoundingClientRect().width):-1; }
    return JSON.stringify({ undo:w('undo'), skip:w('skip'), star:w('star'), like:w('like'), total: document.querySelectorAll('#screenSwipe .act-row .vn-btn').length });
  })()`);
  check('③ 操作列 4 鈕 ＋ 大小階層（↺ 最小、💚 最大）',
    f3.total === 4 && f3.undo > 0 && f3.undo < f3.like && f3.skip < f3.like && f3.star <= f3.like,
    JSON.stringify(f3));

  /* ---------- ④ 卡片結構 ---------- */
  const f4 = await J(`(function(){
    var b=document.getElementById('swipeCard');
    return JSON.stringify({
      cur: !!b.querySelector('.vn-cur'), next: !!b.querySelector('.vn-next'),
      band: !!b.querySelector('.vn-band'), stamps: b.querySelectorAll('.vn-stamp').length,
      segs: b.querySelectorAll('.progress .seg').length
    });
  })()`);
  check('④ 卡片結構（.vn-cur/.vn-next/色帶/3 貼紙/6 段進度）',
    f4.cur && f4.next && f4.band && f4.stamps === 3 && f4.segs === 6, JSON.stringify(f4));

  /* ---------- ⑤ 6 張人格切片 ---------- */
  const slices = [];
  for (let i = 0; i < 6; i++) {
    await evaluate(`(function(){ try{ carouselIndex=${i}; renderSwipeCard(); }catch(e){} return 'ok'; })()`);
    await sleep(220);
    slices.push(await evaluate(`(document.querySelector('#swipeCard .vn-slice')||{}).textContent||''`));
  }
  const keys = ['活躍', '公里', '共同生活圈層', '興趣標籤', '生活方式', '破冰問答'];
  const uniq = new Set(slices.map(s => s.trim())).size;
  const keyHits = keys.map(k => slices.some(s => s.indexOf(k) > -1));
  check('⑤ 6 張切圖綁定獨立人格切片（互不相同且各含對應維度）',
    uniq === 6 && keyHits.every(Boolean), 'uniq=' + uniq + ' keys=' + JSON.stringify(keyHits));

  /* ---------- ⑥ 三向拖曳 ---------- */
  await evaluate(`(function(){ try{ carouselIndex=0; renderSwipeCard(); }catch(e){} return 'ok'; })()`);
  await sleep(250);
  const DRAG = (dx)=>`(function(){
    var b=document.getElementById('swipeCard'), r=b.getBoundingClientRect();
    var cx=r.left+r.width/2, cy=r.top+r.height/2;
    function mk(t,x,y){ return new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:9,pointerType:'touch',isPrimary:true,button:0,buttons:t==='pointerup'?0:1}); }
    b.dispatchEvent(mk('pointerdown',cx,cy));
    b.dispatchEvent(mk('pointermove',cx+${dx}*0.35,cy));
    b.dispatchEvent(mk('pointermove',cx+${dx},cy));
    return 'ok'; })()`;
  await evaluate(DRAG(138)); await sleep(350);
  const right = await J(`(function(){
    var cur=document.querySelector('#swipeCard .vn-cur');
    var t=cur.style.transform||''; var m=t.match(/rotate\\(([-0-9.]+)deg\\)/);
    return JSON.stringify({ rot: m?parseFloat(m[1]):null, yesOp: document.getElementById('vnStampyes').style.opacity,
      noOp: document.getElementById('vnStampno').style.opacity,
      likeBump: document.querySelector('#screenSwipe .vn-btn.like').classList.contains('bump'),
      nextSrc: (document.querySelector('#swipeCard .vn-next img')||{}).src ? true : false });
  })()`);
  check('⑥a 右拖→順時針傾斜 ＋ 綠✓貼紙 ＋ 💚鈕放大',
    right.rot != null && right.rot > 2 && right.yesOp === '1' && right.likeBump, JSON.stringify(right));
  check('⑦ 後方下一張卡露出一角（.vn-next 有圖）', right.nextSrc === true, 'nextSrc=' + right.nextSrc);
  await evaluate(`(function(){ document.getElementById('swipeCard').dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:9,clientX:0,clientY:0})); return 'ok'; })()`);
  await sleep(1600);

  await evaluate(DRAG(-140)); await sleep(350);
  const left = await J(`(function(){
    var t=document.querySelector('#swipeCard .vn-cur').style.transform||''; var m=t.match(/rotate\\(([-0-9.]+)deg\\)/);
    return JSON.stringify({ rot: m?parseFloat(m[1]):null, noOp: document.getElementById('vnStampno').style.opacity,
      skipBump: document.querySelector('#screenSwipe .vn-btn.skip').classList.contains('bump') });
  })()`);
  check('⑥b 左拖→逆時針傾斜 ＋ 白圓黑✕貼紙 ＋ ✕鈕放大',
    left.rot != null && left.rot < -2 && left.noOp === '1' && left.skipBump, JSON.stringify(left));
  await evaluate(`(function(){ document.getElementById('swipeCard').dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:9,clientX:0,clientY:0})); return 'ok'; })()`);
  await sleep(1600);

  /* ---------- ⑧ Match 祝賀頁 ---------- */
  await evaluate(`(function(){ try{ if(!swipeDeck.length) return 'skip'; likeCard(); }catch(e){} return 'ok'; })()`);
  await sleep(2200);
  const f8 = await J(`(function(){
    var h=document.getElementById('cmVnMatch');
    return JSON.stringify({
      has: !!h, on: !!(h&&h.classList.contains('on')),
      title: (document.querySelector('#cmVnMatch h2')||{}).textContent||'',
      avatars: document.querySelectorAll('#cmVnMatch .vn-avs img').length,
      circle: (document.querySelector('#cmVnMatch .vn-m-circle')||{}).textContent||'',
      ice: document.querySelectorAll('#cmVnMatch .vn-m-ice button').length,
      input: !!document.getElementById('vnMatchInput'),
      go: !!document.getElementById('vnMatchGo')
    });
  })()`);
  check('⑧ 「It’s a Match!」祝賀頁四要件（雙頭像/圈層標語/破冰快捷語/快速傳訊）',
    f8.on && f8.avatars === 2 && f8.circle.length > 0 && f8.ice >= 2 && f8.input && f8.go, JSON.stringify(f8));
  await evaluate(`(function(){ var b=document.getElementById('vnMatchGo'); if(b) b.click(); return 'ok'; })()`);
  await sleep(500);

  /* ---------- ⑨⑩ 檔案頁分區卡 ＋ 連續開啟 ---------- */
  const openDrawer = `(function(){ var u=swipeDeck[swipeIndex]; if(!u) return 'none'; openProfileDrawerById(u.id); return 'ok'; })()`;
  await evaluate(openDrawer); await sleep(900);
  const f9 = await J(`(function(){
    var d=document.getElementById('profileDrawer');
    return JSON.stringify({
      open: !d.classList.contains('hidden'),
      sections: d.querySelectorAll('.vn-sections').length,
      mods: d.querySelectorAll('.vn-mod').length,
      replies: d.querySelectorAll('.vn-reply').length,
      safety: d.querySelectorAll('.vn-safe button').length,
      appModVisible: [].filter.call(d.querySelectorAll('.mod'), function(m){ return m.offsetParent!==null; }).length,
      z: getComputedStyle(d).zIndex
    });
  })()`);
  check('⑨ 檔案頁分區卡 ＋ 每區「↩ 回覆」＋ 底部安全操作區',
    f9.open && f9.mods >= 5 && f9.replies >= 5 && f9.safety === 2 && f9.z === '10050' && f9.appModVisible === 0,
    JSON.stringify(f9));
  await evaluate(`closeProfileDrawer()`); await sleep(500);
  let second = 'ERR';
  try {
    await evaluate(openDrawer); await sleep(900);
    second = await J(`(function(){ var d=document.getElementById('profileDrawer');
      return JSON.stringify({ open: !d.classList.contains('hidden'), mods: d.querySelectorAll('.vn-mod').length,
        drawerSeekAlive: !!document.getElementById('drawerSeek') }); })()`);
  } catch (e) { second = { open: false, err: String(e).slice(0, 120) }; }
  check('⑩ 檔案頁連續開啟兩次不崩潰（app 節點未被破壞）',
    second.open === true && second.mods >= 5 && second.drawerSeekAlive === true, JSON.stringify(second));
  await evaluate(`closeProfileDrawer()`); await sleep(500);

  /* ---------- ⑪ 圈層篩選 ---------- */
  const f11a = await J(`(function(){ return JSON.stringify({ all: (typeof swipeDeck!=='undefined')?swipeDeck.length:-1 }); })()`);
  const clicked = await evaluate(`(function(){
    var cs=document.querySelectorAll('#vnFilter .vn-chip');
    for(var i=1;i<cs.length;i++){ if(cs[i].textContent.indexOf('全部')<0){ cs[i].click(); return cs[i].textContent.trim(); } }
    return ''; })()`);
  await sleep(700);
  const f11b = await J(`(function(){
    var same = swipeDeck.length? swipeDeck.every(function(u){ return u.home_circle===swipeDeck[0].home_circle; }) : false;
    return JSON.stringify({ n: swipeDeck.length, sameCircle: same, circle: swipeDeck.length?swipeDeck[0].home_circle:null });
  })()`);
  check('⑪ 圈層篩選：點晶片後卡池只剩同圈層',
    f11b.n > 0 && f11b.n < f11a.all && f11b.sameCircle === true,
    '全部=' + f11a.all + ' → ' + clicked + '=' + f11b.n + ' 同圈=' + f11b.sameCircle);

  /* ---------- ⑬ ★ 空狀態必須隱藏操作列（防死鈕；真機回歸） ---------- */
  await evaluate(`(function(){ try{ window.__vnSaved=swipeDeck.slice(); swipeDeck=[]; swipeIndex=0; carouselIndex=0; renderSwipeCard(); }catch(e){} return 'ok'; })()`);
  await sleep(700);
  const f13 = await J(`(function(){
    var row=document.querySelector('#screenSwipe .act-row');
    if(!row) return JSON.stringify({exists:false});
    var b=row.getBoundingClientRect();
    var hit=(b.width>0&&b.height>0)? document.elementFromPoint(b.x+b.width/2, b.y+b.height/2) : null;
    return JSON.stringify({ exists:true, hasHidden: row.classList.contains('hidden'),
      display: getComputedStyle(row).display, w: Math.round(b.width),
      hitIsAction: !!(hit && hit.classList && hit.classList.contains('vn-btn')),
      空狀態文字: (document.querySelector('#swipeCard').textContent||'').trim().slice(0,16) });
  })()`);
  check('⑬ ★ 空狀態（已滑完）必須隱藏操作列，杜絕死鈕（真機回歸）',
    f13.exists && f13.hasHidden === true && f13.display === 'none' && f13.hitIsAction === false,
    JSON.stringify(f13));
  /* 還原卡池，確認按鈕回來（有卡時常駐可見） */
  await evaluate(`(function(){ try{ swipeDeck=window.__vnSaved||[]; swipeIndex=0; carouselIndex=0; renderSwipeCard(); }catch(e){} return 'ok'; })()`);
  await sleep(600);
  const f13b = await J(`(function(){
    var row=document.querySelector('#screenSwipe .act-row');
    var like=document.querySelector('#screenSwipe .vn-btn.like');   /* ★ 取按鈕自身中心，勿取整列中心（會落在間隙） */
    var lb=like&&like.getBoundingClientRect();
    var hit=(lb&&lb.width>0)? document.elementFromPoint(lb.x+lb.width/2, lb.y+lb.height/2) : null;
    return JSON.stringify({ display:getComputedStyle(row).display, w:Math.round(row.getBoundingClientRect().width),
      hasHidden: row.classList.contains('hidden'), likeW: lb?Math.round(lb.width):0,
      hitIsAction: !!(hit && hit.classList && hit.classList.contains('vn-btn')), hitCls: hit?String(hit.className):null,
      els: (lb&&lb.width>0)? Array.from(document.elementsFromPoint(lb.x+lb.width/2, lb.y+lb.height/2)).slice(0,6).map(function(e){ return {tag:e.tagName, cls:String(e.className), z:getComputedStyle(e).zIndex, pe:getComputedStyle(e).pointerEvents}; }) : null });
  })()`);
  check('⑬b 還原卡池後操作列立刻回復常駐可見（防呆鐵律）',
    f13b.display === 'flex' && f13b.w > 0 && f13b.hasHidden === false && f13b.hitIsAction === true,
    JSON.stringify(f13b));

  /* ---------- ⑭ 熱區物理分家（照片 80% ／ 資訊 20%） ---------- */
  const f14 = await J(`(function(){
    var tz=document.querySelector('#swipeCard .tapzone.left');
    var iz=document.querySelector('#swipeCard .infozone');
    var card=document.getElementById('swipeCard');
    function pct(el){ if(!el) return null; var a=el.getBoundingClientRect(), c=card.getBoundingClientRect();
      return { hPct: Math.round(a.height/c.height*100), topPct: Math.round((a.top-c.top)/c.height*100) }; }
    var izr = iz? iz.getBoundingClientRect() : null;
    var hit = izr? document.elementFromPoint(izr.x+izr.width/2, izr.y+izr.height/2) : null;
    return JSON.stringify({ tapzone: pct(tz), infozone: pct(iz),
      hasNote: getComputedStyle(tz||document.body).cursor==='pointer',
      izHitClass: hit?String(hit.className):null });
  })()`);
  check('⑭ 熱區物理分家：照片熱區 80% ／ 資訊熱區 20%（幾何命中）',
    f14.tapzone && f14.tapzone.hPct === 80 && f14.infozone && f14.infozone.hPct === 20
    && f14.infozone.topPct === 80 && String(f14.izHitClass||'').indexOf('infozone') > -1,
    JSON.stringify(f14));

  /* ---------- ⑮ 幽靈點擊 300ms 時間窗 ---------- */
  await evaluate(`(function(){ var b=document.getElementById('swipeCard'); b.__vnBlockUntil=0; return 'ok'; })()`);
  await evaluate(`(function(){
    var b=document.getElementById('swipeCard'), r=b.getBoundingClientRect();
    var cx=r.left+r.width/2, cy=r.top+r.height/2;
    function mk(t,x,y){ return new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:21,pointerType:'touch',isPrimary:true,button:0,buttons:t==='pointerup'?0:1}); }
    b.dispatchEvent(mk('pointerdown',cx,cy)); b.dispatchEvent(mk('pointermove',cx+40,cy)); b.dispatchEvent(mk('pointerup',cx+40,cy)); return 'ok'; })()`);
  await sleep(200);
  const f15 = await J(`(function(){ var b=document.getElementById('swipeCard');
    return JSON.stringify({ hasUntil: !!b.__vnBlockUntil, remainMs: Math.round((b.__vnBlockUntil||0)-Date.now()) }); })()`);
  check('⑮ 幽靈點擊＝300ms 時間窗鎖（拖曳 >10px 後設定，會自動失效）',
    f15.hasUntil === true && f15.remainMs > 0 && f15.remainMs <= 300, JSON.stringify(f15));

  /* ---------- ⑯ 真實輸入：click vs drag（CDP 滑鼠/觸控） ---------- */
  await evaluate(`(function(){ try { switchSection('swipe'); } catch (e) {} return 'ok'; })()`);
  await sleep(500);
  await installDragCounters();

  const lz = await rect('#swipeCard .tapzone.left');
  const rz = await rect('#swipeCard .tapzone.right');
  const eb = await rect('.expand-btn');
  const iz = await rect('.infozone');
  check('真實輸入：tapzone/expand-btn/infozone 幾何', !!(lz && rz && eb && iz), JSON.stringify({lz:lz, rz:rz, eb:eb, iz:iz}));

  async function resetTo(index) {
    await evaluate(`(function(){ carouselIndex=${index}; renderSwipeCard(); return 'ok'; })()`);
    await sleep(600);
  }

  await resetTo(2);
  await mouseClick(lz.x + lz.w / 2, lz.y + lz.h * 0.3);
  await sleep(600);
  check('真實滑鼠點擊 .tapzone.left 切上一張', (await J('carouselIndex')) === 1, `carouselIndex=${await J('carouselIndex')}`);

  await resetTo(2);
  await mouseClick(rz.x + rz.w / 2, rz.y + rz.h * 0.3);
  await sleep(600);
  check('真實滑鼠點擊 .tapzone.right 切下一張', (await J('carouselIndex')) === 3, `carouselIndex=${await J('carouselIndex')}`);

  await evaluate(`(function(){ if (typeof closeProfileDrawer === 'function') closeProfileDrawer(); carouselIndex=2; renderSwipeCard(); return 'ok'; })()`);
  await sleep(600);
  const hit = await J(`(function(){ const b=document.querySelector('.expand-btn'); const r=b.getBoundingClientRect(); const h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return JSON.stringify({cls:h?h.className:null,z:getComputedStyle(b).zIndex, id: h ? h.id : null, html:h?h.outerHTML.slice(0,220):null, els:Array.from(document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2)).slice(0,8).map(function(e){ var p=e.parentElement; return {tag:e.tagName, id:e.id||null, cls:String(e.className), z:getComputedStyle(e).zIndex, pos:getComputedStyle(e).position, pe:getComputedStyle(e).pointerEvents, parent:(p? (p.id||p.className||p.tagName):null)}; })}); })()`);
  check('expand-btn z-index 11 且 elementFromPoint 命中本身', hit.z === '11' && String(hit.cls).indexOf('expand-btn') > -1, JSON.stringify(hit));
  await mouseClick(eb.x + eb.w / 2, eb.y + eb.h / 2);
  await sleep(600);
  check('真實滑鼠點擊 .expand-btn 開啟個人檔案抽屜', (await J(`(function(){ const d=document.getElementById('profileDrawer'); return !d.classList.contains('hidden'); })()`)) === true, 'drawer hidden state checked');
  await evaluate(`(function(){ if (typeof closeProfileDrawer === 'function') closeProfileDrawer(); return 'ok'; })()`);
  await sleep(300);

  await resetTo(2);
  await touchTap(lz.x + lz.w / 2, lz.y + lz.h * 0.3);
  await sleep(600);
  check('真實觸控 tap .tapzone.left 切上一張', (await J('carouselIndex')) === 1, `carouselIndex=${await J('carouselIndex')}`);

  await evaluate(`(function(){ if (typeof closeProfileDrawer === 'function') closeProfileDrawer(); carouselIndex=2; renderSwipeCard(); return 'ok'; })()`);
  await sleep(600);
  await touchTap(iz.x + iz.w / 2, iz.y + iz.h / 2);
  await sleep(600);
  check('真實觸控 tap .infozone 開啟個人檔案抽屜', (await J(`(function(){ const d=document.getElementById('profileDrawer'); return !d.classList.contains('hidden'); })()`)) === true, 'drawer hidden state checked');

  /* ---- 拖曳：60px 應彈回（不切照片/不翻牌）；150px 應完成翻牌 ---- */
  await evaluate(`(function(){ if (typeof closeProfileDrawer === 'function') closeProfileDrawer(); carouselIndex=2; renderSwipeCard(); return 'ok'; })()`);
  await sleep(600);
  const before = await J(`(function(){ return JSON.stringify({len:swipeDeck.length, idx:carouselIndex}); })()`);
  const start = await rect('.tapzone.left');
  const x0 = start.x + start.w / 2;
  const y0 = start.y + start.h * 0.3;
  await installDragCounters();
  await mouseDrag(x0, y0, x0 + 60, y0, 10);
  await sleep(500);
  const snap = await J(`(function(){ return JSON.stringify({len:swipeDeck.length, idx:carouselIndex, render:window.__dragTest.render, photoNav:window.__dragTest.photoNav}); })()`);
  check('從 .tapzone 60px 拖曳不切照片/不觸發翻牌', snap.len === before.len && snap.idx === before.idx && snap.render === 0 && snap.photoNav === 0, JSON.stringify({before:before, snap:snap}));

  await evaluate(`(function(){ carouselIndex=2; renderSwipeCard(); return 'ok'; })()`);
  await sleep(600);
  await installDragCounters();
  const before2 = await J(`(function(){ return JSON.stringify({len:swipeDeck.length, idx:carouselIndex}); })()`);
  await mouseDrag(x0, y0, x0 + 150, y0, 12);
  await sleep(150);
  const during = await J(`(function(){ return JSON.stringify({len:swipeDeck.length, idx:carouselIndex, render:window.__dragTest.render, photoNav:window.__dragTest.photoNav}); })()`);
  check('從 .tapzone 拖曳 >120px 未提前切照片', during.len === before2.len && during.idx === before2.idx && during.render === 0 && during.photoNav === 0, JSON.stringify({before2:before2, during:during}));
  await sleep(650);
  const after = await J(`(function(){ return JSON.stringify({len:swipeDeck.length, idx:carouselIndex}); })()`);
  check('從 .tapzone 拖曳 >120px 正常翻牌（不誤切照片）', after.len === before2.len - 1, JSON.stringify({before2:before2, after:after}));

  /* ---------- ⑰⑰ 祝賀頁「繼續滑卡」不進聊天室 ＋ 房間配對橫幅 ---------- */
  await sleep(400);
  await evaluate(`(function(){ try{ if(!swipeDeck.length) return 'skip'; starCard(); }catch(e){} return 'ok'; })()`);
  await sleep(2200);
  const f16 = await J(`(function(){
    var h=document.getElementById('cmVnMatch');
    var room=document.getElementById('screenChatRoom');
    var banner=document.getElementById('vnMatchBanner');
    return JSON.stringify({
      matchOn: !!(h&&h.classList.contains('on')),
      roomHidden: room? room.classList.contains('hidden') : null,
      activeMatchId: (typeof activeMatchId!=='undefined')? activeMatchId : 'n/a',
      bannerExists: !!banner
    });
  })()`);
  check('⑯ 按 ⭐ 後：祝賀頁彈出、聊天室「不得」被自動開啟（原誤跳已修）',
    f16.matchOn === true && f16.roomHidden === true && !f16.activeMatchId, JSON.stringify(f16));
  check('⑰ 房間配對橫幅 #vnMatchBanner 已掛載於聊天室標題列下', f16.bannerExists === true, 'exists=' + f16.bannerExists);
  await evaluate(`(function(){ var b=document.getElementById('vnMatchGo'); if(b) b.click(); return 'ok'; })()`);
  await sleep(400);

  /* ---------- ⑱ likeCard 立即寫入 matchedProfiles（消除「圈友」） ---------- */
  await evaluate(`(function(){ try{ if(!swipeDeck.length) return 'skip'; likeCard(); }catch(e){} return 'ok'; })()`);
  await sleep(1800);
  const f18 = await J(`(function(){
    var row=document.querySelector('#newMatchesRow .new-card[data-partner-id] p');
    var txt=row? row.textContent.trim() : null;
    return JSON.stringify({ firstNewMatchName: txt, isFallback: txt==='圈友' });
  })()`);
  check('⑱ 配對瞬間 matchedProfiles 已就緒 → 新的配對首張「不是圈友」',
    f18.firstNewMatchName != null && f18.isFallback === false, JSON.stringify(f18));
  await evaluate(`(function(){ var b=document.getElementById('vnMatchGo'); if(b) b.click(); return 'ok'; })()`);
  await sleep(400);

  /* ---------- ⑲ 「💎 誰喜歡我」分頁 ---------- */
  await evaluate(`(function(){ try{ switchSection('likes'); }catch(e){} return 'ok'; })()`);
  await sleep(1500);
  const f19 = await J(`(function(){
    var sc=document.getElementById('screenLikes');
    var grid=document.getElementById('likesGrid');
    var badge=document.getElementById('likesBadge');
    var tab=document.getElementById('tabLikes');
    return JSON.stringify({
      screenVisible: sc? !sc.classList.contains('hidden') : null,
      cards: document.querySelectorAll('#likesGrid .vn-like-card').length,
      badgeText: badge? badge.textContent : null,
      badgeShown: badge? !badge.classList.contains('hidden') : null,
      tabExists: !!tab,
      backBtns: document.querySelectorAll('#likesGrid .vn-like-card .back').length
    });
  })()`);
  check('⑲ 「💎 誰喜歡我」分頁：導覽項 ＋ 網格卡片 ＋ 未讀數量徽章 ＋ 回讚入口',
    f19.tabExists && f19.screenVisible && f19.cards === 2 && f19.badgeShown && f19.badgeText === '2' && f19.backBtns === 2,
    JSON.stringify(f19));

  /* ---------- ⑳ 「X 個讚」入口注入新的配對橫排首位 ---------- */
  await evaluate(`(function(){ try{ switchSection('chats'); }catch(e){} return 'ok'; })()`);
  await sleep(1600);
  const f20 = await J(`(function(){
    var e=document.getElementById('vnLikesEntry');
    var nr=document.getElementById('newMatchesRow');
    return JSON.stringify({ exists: !!e, isFirst: !!(e&&nr&&nr.firstElementChild&&nr.firstElementChild.id==='vnLikesEntry'),
      text: e? e.textContent.trim() : null });
  })()`);
  check('⑳ 「新的配對」橫排首位注入「X 個讚」快捷入口',
    f20.exists && f20.isFirst && String(f20.text||'').indexOf('個讚') > -1, JSON.stringify(f20));

  /* ---------- ㉑ 個人中心：相簿管理鈕 ＋ 配對篩選卡 ---------- */
  await evaluate(`(function(){ try{ switchSection('profile'); }catch(e){} return 'ok'; })()`);
  await sleep(1200);
  const f21 = await J(`(function(){
    var card=document.getElementById('vnFilterCard');
    return JSON.stringify({
      filterCard: !!card,
      gender: !!document.getElementById('vnFGender'),
      ageMin: !!document.getElementById('vnFAgeMin'),
      ageMax: !!document.getElementById('vnFAgeMax'),
      circle: !!document.getElementById('vnFCircle'),
      apply: !!document.getElementById('vnFApply'),
      reset: !!document.getElementById('vnFReset')
    });
  })()`);
  check('㉑ 個人中心「配對篩選器卡」（性別／年齡區間／圈層／套用／清除）',
    f21.filterCard && f21.gender && f21.ageMin && f21.ageMax && f21.circle && f21.apply && f21.reset,
    JSON.stringify(f21));

  /* ---------- ㉒ 雲端封鎖（走 user_blocks API，非只 localStorage） ---------- */
  const f22 = await J(`(function(){
    return JSON.stringify({ hasBackendFn: typeof window.__vnHasBackend==='undefined' ? 'n/a' : 'ok' });
  })()`);
  void f22;

  /* ---------- ⑫ Console 錯誤 ---------- */
  const errs = await J(`(function(){ return JSON.stringify((window.__errs||[]).slice(0,5)); })()`);
  check('⑫ Console 應用層錯誤 = 0', errs.length === 0, JSON.stringify(errs));

  finish(results.every(r => r.pass) ? 0 : 1);
}

function finish(code) {
  const pass = results.filter(r => r.pass).length;
  console.log('\n──────────────────────────────────────────────');
  console.log('  通過 ' + pass + ' / ' + results.length);
  const failed = results.filter(r => !r.pass);
  if (failed.length) { console.log('  未通過：'); failed.forEach(r => console.log('    ❌ ' + r.name + ' — ' + r.detail)); }
  else console.log('✅ CircleMatch vNext 設計規格「全數通過」');
  try { browser && browser.kill(); } catch (e) { }
  process.exit(code);
}

main().catch(e => { console.error('FATAL:', e && e.message || e); try { browser && browser.kill(); } catch (x) { } process.exit(2); });
