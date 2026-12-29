#!/usr/bin/env node
/* ============================================================================
   scripts/verify_chatroom_stability.js
   圈圈 CircleMatch — 聊天室穩定性 × 未讀紅點 × 已讀回執「零依賴」自動化回歸檢測
   ----------------------------------------------------------------------------
   零外部依賴：只用 Node 內建（child_process / timers / 全域 fetch / 全域 WebSocket）
   ＋ 直接以 CDP 驅動 Edge / Chrome。不需 npm install。
   （CommonJS 語法，故可直接 `node scripts/verify_chatroom_stability.js` 執行，
     不需要 package.json "type":"module"。）

   驗收 8 項（全過才 exit 0）：
     ① 開啟 A → 標題列 name / avatar src / 圈層徽章 100% 吻合 A
     ② 開啟 B → 三者全數切換且「不等於 A」
     ③ A→B→A→B 來回 3 輪（共 18 個欄位斷言）全部吻合
     ④ 開房連續觀察 5 秒：#roomAvatar.src 與 #roomName 變動次數「嚴格 = 0」
     ⑤ 房間內觸發 forceSync（__cmForceSyncNow）→ 不得被踢出聊天室、標題不得變
     ⑥ 期間 Console 錯誤數 = 0（排除 realtime / 網路噪音，並列出原始清單）
     ⑦ 【未讀紅點】存在對方未讀訊息 → 列表亮紅點；進房讀取並返回列表後紅點 100% 消失；
        且「最後一則是我自己發出的」房間永不亮紅點
     ⑧ 【已讀回執】自己發出的訊息 is_read === true → 顯示「已讀」；false → 顯示「已傳送 ✓」；
        對方讀取後由 1.5s 輪詢「平滑」更新，不觸發整頁重繪
     ⑨ 【單屏鎖定】390×844 從滑卡頁（screenSwipe 可見）開房後：
        document.documentElement.scrollHeight === innerHeight、scrollWidth === innerWidth、
        screenSwipe 已 hidden、screenChatRoom 可見

   用法：
     node scripts/verify_chatroom_stability.js                  # 測遠端線上站
     SITE=http://127.0.0.1:8899/index.html node scripts/verify_chatroom_stability.js
     EDGE="C:/.../msedge.exe" node scripts/verify_chatroom_stability.js
   環境需求：Node 22+（具全域 WebSocket）；本機已驗證可用。
   ========================================================================== */
'use strict';

const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = Number(process.env.CDP_PORT || 9333);
const SITE = process.env.SITE || 'https://taichung-ai-dev.github.io/taichung-dating-mvp/';

/* --------------------------- 瀏覽器自動偵測 --------------------------- */
const EDGE = [
  process.env.CHROME, process.env.EDGE,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean).find(p => { try { return fs.existsSync(p); } catch (e) { return false; } })
  || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

/* 免網路的唯一頭像（data: URL 必定載入成功，讓「破圖兜底」不干擾本檢測） */
function tinyAv(ch, color) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48">'
    + '<rect width="48" height="48" fill="' + color + '"/>'
    + '<text x="12" y="34" font-size="26" font-family="sans-serif" fill="#fff">' + ch + '</text></svg>');
}

const UID = 'qa-user-0001';
const A_ID = 'id-aimashi', B_ID = 'id-maya', C_ID = 'id-cheng';
const A = { id: A_ID, nickname: '愛瑪仕',  avatar_url: tinyAv('A', '#ff5887'), home_circle: 'BAR_DINING', free_meet_quota: 3, photo_gallery: [] };
const B = { id: B_ID, nickname: 'Maya 🌙', avatar_url: tinyAv('B', '#7c3aed'), home_circle: 'NIGHT_OWL',  free_meet_quota: 3, photo_gallery: [] };
const C = { id: C_ID, nickname: '陳小鎧',  avatar_url: tinyAv('C', '#10b981'), home_circle: 'FOODIE',     free_meet_quota: 3, photo_gallery: [] };
const ME_AVATAR = tinyAv('M', '#0ea5e9');
const A_PILL = 'BAR_DINING';
const B_PILL = '夜貓生活';

/* ------------------------- 注入頁面的測試沙盤 -------------------------
   ★ 關鍵：private_messages 的 stub 是「可變狀態」的 —— PATCH(update) 會就地改寫
     MSGS，因此後續的 GET 真的會看到 is_read 被翻成 true。這是本檢測能驗證
     「進房後紅點消失」與「已讀回執」的前提。                                    */
const HARNESS = `
(function(){
  window.__errs=[];
  var oe=console.error.bind(console);
  console.error=function(){ try{window.__errs.push([].slice.call(arguments).map(String).join(' '));}catch(e){} return oe.apply(console,arguments); };
  window.addEventListener('error',function(e){ try{window.__errs.push('ONERROR: '+(e.message||'')+' @'+(e.filename||''));}catch(x){} });
  window.addEventListener('unhandledrejection',function(e){ try{window.__errs.push('UNHANDLED_REJECTION: '+String((e.reason&&e.reason.message)||e.reason||''));}catch(x){} });
  window.alert=function(){}; window.confirm=function(){ return true; };

  var UID='${UID}', A_ID='${A_ID}', B_ID='${B_ID}', C_ID='${C_ID}';
  var P = {};
  P['${A_ID}'] = ${JSON.stringify(A)};
  P['${B_ID}'] = ${JSON.stringify(B)};
  P['${C_ID}'] = ${JSON.stringify(C)};
  var ME = { id:UID, nickname:'QA_Tester', avatar_url:'${ME_AVATAR}',
             home_circle:'TECH_DEV', free_meet_quota:3, photo_gallery:[], gender:'男', looking_for:'女生' };

  try{ localStorage.clear(); }catch(e){}
  try{
    localStorage.setItem('sb-kvicwvqjrfygnvqrzhah-auth-token', JSON.stringify({
      access_token:'qa.token.x', token_type:'bearer', expires_in:3600, expires_at:4102444800,
      refresh_token:'qa-r', user:{ id:UID, email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }
    }));
  }catch(e){}

  /* ---------- 可變訊息庫 ----------
     match-1 ↔ A：m1(對方,未讀) + m3(我,已讀)
     match-2 ↔ B：m2(對方,未讀) + m4(我,已讀) + m5(我,未讀)
     match-3 ↔ C：m6(我,未讀)  ← 最後一則是我發的，永不該亮紅點                      */
  var MSGS=[
    {message_id:'m1', match_id:'match-1', sender_id:A_ID, content:'嗨，這是測試訊息',   is_read:false, read_at:null,                    created_at:'2026-12-07T10:00:00Z'},
    {message_id:'m3', match_id:'match-1', sender_id:UID,  content:'我等等回你',         is_read:true,  read_at:'2026-12-07T11:00:00Z',  created_at:'2026-12-07T10:10:00Z'},
    {message_id:'m2', match_id:'match-2', sender_id:B_ID, content:'晚安，今天辛苦了',   is_read:false, read_at:null,                    created_at:'2026-12-07T10:05:00Z'},
    {message_id:'m4', match_id:'match-2', sender_id:UID,  content:'你也早點休息',       is_read:true,  read_at:'2026-12-07T11:05:00Z',  created_at:'2026-12-07T10:15:00Z'},
    {message_id:'m5', match_id:'match-2', sender_id:UID,  content:'明天見！',           is_read:false, read_at:null,                    created_at:'2026-12-07T10:20:00Z'},
    {message_id:'m6', match_id:'match-3', sender_id:UID,  content:'我先傳個訊息給你',   is_read:false, read_at:null,                    created_at:'2026-12-07T10:30:00Z'}
  ];

  function sv(v){ return (v===true?'true':(v===false?'false':(v==null?'':String(v)))); }
  function parseQ(url){
    var qs=url.indexOf('?')>=0?url.slice(url.indexOf('?')+1):'';
    var p=new URLSearchParams(qs);
    var out={filters:[],order:null,limit:null,select:p.get('select')||'*'};
    p.forEach(function(v,k){
      if(k==='select'||k==='limit'||k==='order'||k==='offset') return;
      var m=String(v).match(/^(eq|neq|gt|gte|lt|lte)\\./);
      if(m){ out.filters.push({col:k,op:m[1],val:String(v).slice(m[1].length+1)}); }
    });
    var o=p.get('order');
    if(o){ var om=o.match(/^([A-Za-z0-9_]+)\\.(asc|desc)$/); if(om) out.order={col:om[1],dir:om[2]}; }
    var l=p.get('limit'); if(l) out.limit=Number(l);
    return out;
  }
  function matchRows(rows,$){
    return rows.filter(function(r){
      return $.filters.every(function(f){
        var s=sv(r[f.col]);
        if(f.op==='eq')  return s===f.val;
        if(f.op==='neq') return s!==f.val;
        if(f.op==='gt')  return s> f.val;
        if(f.op==='gte') return s>=f.val;
        if(f.op==='lt')  return s< f.val;
        if(f.op==='lte') return s<=f.val;
        return true;
      });
    });
  }
  function project(rows,$){
    if(!$.select||$.select==='*') return rows;
    var cols=$.select.split(',').map(function(s){ return s.trim(); });
    return rows.map(function(r){ var o={}; cols.forEach(function(c){ o[c]=r[c]; }); return o; });
  }
  function parseBody(b){
    try{ return (typeof b==='string')?JSON.parse(b||'{}'):(b||{}); }catch(e){ return {}; }
  }

  var OF=window.fetch;
  function R(b,st){ return new Response(JSON.stringify(b),{ status:st||200, headers:{'Content-Type':'application/json'} }); }

  window.fetch=function(input,init){
    var url='', method='GET';
    try{
      url=(typeof input==='string')?input:((input&&input.url)||'');
      method=((init&&init.method)||(input&&input.method)||'GET').toUpperCase();

      if(url.indexOf('/auth/v1/user')>-1)
        return Promise.resolve(R({ id:UID, email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }));

      if(url.indexOf('/rest/v1/users_profile')>-1 && method==='GET'){
        var m=url.match(/id=eq\\.([^&]+)/);
        if(m){ var k=decodeURIComponent(m[1]); if(P[k]) return Promise.resolve(R(P[k])); }
        if(url.indexOf('id=in.')>-1) return Promise.resolve(R(Object.keys(P).map(function(x){ return P[x]; })));
        return Promise.resolve(R([ME]));   /* ★ 必須回「陣列」（loadSwipeDeck 會 .filter()） */
      }

      if(url.indexOf('/rest/v1/matches_and_meets')>-1){
        if(method!=='GET') return Promise.resolve(R({ match_id:'match-1' },201));
        if(/user_a=eq\\./.test(url) && /user_b=eq\\./.test(url)){
          /* ★ 依實際配對回傳對應 match_id（否則開 B 也會拿到 match-1，⑦⑧ 就測不出來） */
          var ua=(url.match(/user_a=eq\\.([^&]+)/)||[])[1]||'';
          var ub=(url.match(/user_b=eq\\.([^&]+)/)||[])[1]||'';
          var set={}; set[ua]=1; set[ub]=1;
          var mid = (set[UID]&&set[A_ID]) ? 'match-1'
                  : (set[UID]&&set[B_ID]) ? 'match-2'
                  : (set[UID]&&set[C_ID]) ? 'match-3' : 'match-x';
          return Promise.resolve(R({ match_id:mid, user_a:ua, user_b:ub }));
        }
        return Promise.resolve(R([
          { match_id:'match-1', user_a:UID,  user_b:A_ID },
          { match_id:'match-2', user_a:UID,  user_b:B_ID },
          { match_id:'match-3', user_a:C_ID, user_b:UID  }
        ]));
      }

      if(url.indexOf('/rest/v1/private_messages')>-1){
        var $q=parseQ(url);
        if(method==='GET'||method==='HEAD'){
          var rows=matchRows(MSGS,$q);
          if($q.order){
            rows=rows.slice().sort(function(a,b){
              var x=a[$q.order.col], y=b[$q.order.col];
              var c=(x<y)?-1:(x>y)?1:0;
              return $q.order.dir==='desc'?-c:c;
            });
          }
          if($q.limit!=null) rows=rows.slice(0,$q.limit);
          return Promise.resolve(R(project(rows,$q)));
        }
        if(method==='PATCH'){                       /* ★ update → 就地改寫，後續 GET 才看得到 */
          var body=parseBody(init&&init.body);
          var hit=matchRows(MSGS,$q);
          hit.forEach(function(r){ for(var k in body){ r[k]=body[k]; } });
          return Promise.resolve(R(project(hit,$q)));
        }
        if(method==='POST'){                        /* insert */
          var nb=parseBody(init&&init.body);
          var arr=Array.isArray(nb)?nb:[nb];
          arr.forEach(function(x,i){
            MSGS.push(Object.assign({ message_id:'new-'+Date.now()+'-'+i, is_read:false, read_at:null,
                                     created_at:new Date().toISOString() }, x));
          });
          return Promise.resolve(R(arr,201));
        }
        return Promise.resolve(R({},201));
      }

      if(url.indexOf('/rest/v1/')>-1 && method!=='GET') return Promise.resolve(R({},201));
      /* ★ 其餘未 stub 的 REST GET 一律回空陣列，避免落到真實網路產生假錯誤 */
      if(url.indexOf('/rest/v1/')>-1 && method==='GET') return Promise.resolve(R([]));
    }catch(e){}
    return OF.apply(this,arguments);
  };

  /* 供檢測直接操作訊息庫 */
  window.__msgs=MSGS;
  window.__setRead=function(msgId,v){ MSGS.forEach(function(m){ if(m.message_id===msgId) m.is_read=v; }); };
  window.__setUnread=function(msgId){ MSGS.forEach(function(m){ if(m.message_id===msgId){ m.is_read=false; m.read_at=null; } }); };
  window.__readAt=function(msgId){
    var r=MSGS.filter(function(m){ return m.message_id===msgId; })[0];
    return r?(r.read_at||null):null;
  };
})();
`;

/* ----------------------------- CDP 連線工具 ----------------------------- */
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

/* ------------------------------- 主流程 ------------------------------- */
const results = [];
function check(name, pass, detail) {
  const d = detail == null ? '' : String(detail);
  const shown = d.length > 150 ? d.slice(0, 60) + ' …(截斷)… ' + d.slice(-40) : d;
  results.push({ name, pass, detail: d });
  console.log(`  ${pass ? '✅' : '❌'} ${name}${shown ? ' — ' + shown : ''}`);
}

function closeRoom() {
  return evaluate(`(function(){ try{ if(typeof closeChatRoom==='function') closeChatRoom(); }catch(e){} return 'ok'; })()`);
}
async function openRoom(prof) {
  await evaluate(`(async function(){ try{ await window.openChatRoom(${JSON.stringify(prof.id)}, ${JSON.stringify(prof.nickname)}); }catch(e){ window.__openErr=String(e&&e.message||e); } return 'ok'; })()`);
  await sleep(1200);
}
async function header() {
  const raw = await evaluate(`(function(){
    var n=document.getElementById('roomName'), a=document.getElementById('roomAvatar'), p=document.getElementById('cmCirclePill');
    var r=document.getElementById('screenChatRoom');
    return JSON.stringify({ name:n?n.textContent:null, src:a?a.getAttribute('src'):null,
                            pill:p?p.textContent:null, roomVisible:!!(r&&!r.classList.contains('hidden')),
                            partnerId:(typeof roomPartnerId!=='undefined')?roomPartnerId:null });
  })()`);
  return JSON.parse(raw);
}
function expectOf(prof, pillKeyword) {
  return { name: prof.nickname, src: prof.avatar_url, pillIncludes: pillKeyword };
}

/* 回到聊天列表並重繪（⑦ 用） */
async function backToList() {
  await closeRoom();
  await sleep(500);
  await evaluate(`(async function(){
    try{ currentSection='chats'; await renderChatList(); await new Promise(function(r){ setTimeout(r,900); }); }
    catch(e){ window.__listErr=String(e&&e.message||e); }
    return 'ok';
  })()`);
}
const ROW_PROBE = (pid) => `(function(){
  var r=document.querySelector('#messagesList .msg-row[data-partner-id="${pid}"]');
  return !!(r&&r.querySelector('.msg-dot'));
})()`;

let edge;
async function main() {
  console.log('=== 聊天室穩定性 × 未讀紅點 × 已讀回執 回歸檢測（零依賴 CDP）===');
  console.log('  目標站台 :', SITE);
  console.log('  瀏覽器   :', EDGE);

  if (typeof WebSocket === 'undefined') {
    throw new Error('此 Node 沒有全域 WebSocket（需 Node 22+）；請升級 Node 或設定 CHROME 後改用較新版本。');
  }
  if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatstab-'));
  edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio',
    '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, 'about:blank'
  ], { stdio: 'ignore' });

  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    } catch (e) { /* 尚未啟動 */ }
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
  // ⑨ 固定 390×844（mobile, DPR 2）做單屏鎖定回歸
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true
  });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HARNESS });
  await send('Page.navigate', { url: SITE + (SITE.includes('?') ? '&' : '?') + 'cs=' + Date.now() });
  await sleep(8000);

  // 確保 currentUser / currentProfile 就緒（測試替身）
  await evaluate(`(function(){
    try{ currentUser={ id:'${UID}', email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }; }catch(e){}
    try{ currentProfile={ id:'${UID}', nickname:'QA_Tester', home_circle:'TECH_DEV',
          avatar_url:'https://cdn.example.com/avatar-ME.png', free_meet_quota:3, photo_gallery:[] }; }catch(e){}
    return 'ok';
  })()`);
  const ready = await evaluate(`(function(){
    return JSON.stringify({
      hasOpen: typeof window.openChatRoom==='function',
      hasSet:  typeof window.__cmSetRoomPartner==='function',
      hasSync: typeof window.__cmForceSyncNow==='function',
      hasRead: typeof window.markRoomAsRead==='function',
      hasUnread: typeof window.hasUnreadFrom==='function',
      hasRcpt: typeof window.syncReadReceipts==='function',
      dom: !!document.getElementById('roomName') && !!document.getElementById('roomAvatar')
    });
  })()`);
  console.log('  環境檢查 :', ready);
  const env = JSON.parse(ready);
  if (!env.hasOpen || !env.hasSet || !env.hasSync || !env.dom) {
    throw new Error('前置條件不足（openChatRoom / setRoomPartner / 標題列 DOM 缺失）');
  }
  if (!env.hasRead || !env.hasUnread || !env.hasRcpt) {
    throw new Error('未讀／已讀修復未載入（markRoomAsRead / hasUnreadFrom / syncReadReceipts 缺失）');
  }

  // 準備配對資料（⑦⑧ 需要 matchedIds / matchedProfiles）
  await evaluate(`(async function(){
    try{ await loadMatchedIds(); await renderChatList(); }
    catch(e){ window.__initErr=String(e&&e.message||e); }
    return 'ok';
  })()`);
  await sleep(800);

  /* ---- ⑨ 390×844 從滑卡頁開房：單屏鎖定回歸 ---- */
  await evaluate(`(function(){ if (typeof switchSection === 'function') switchSection('swipe'); return 'ok'; })()`);
  await sleep(600);
  const pre = JSON.parse(await evaluate(`(function(){
    const d = document.documentElement;
    return JSON.stringify({
      innerHeight: window.innerHeight,
      innerWidth: window.innerWidth,
      pageHeight: d.scrollHeight,
      pageWidth: d.scrollWidth,
      swipeVisible: !!document.getElementById('screenSwipe') && !document.getElementById('screenSwipe').classList.contains('hidden')
    });
  })()`));
  check('⑨ 390×844 開房前：滑卡頁可見（screenSwipe）', pre.swipeVisible === true, JSON.stringify(pre));

  /* ---- ① 開啟 A ---- */
  console.log('\n[①] 開啟 A（愛瑪仕）');
  await openRoom(A);
  const lock = JSON.parse(await evaluate(`(function(){
    const d = document.documentElement;
    return JSON.stringify({
      innerHeight: window.innerHeight,
      innerWidth: window.innerWidth,
      pageHeight: d.scrollHeight,
      pageWidth: d.scrollWidth,
      swipeHidden: document.getElementById('screenSwipe').classList.contains('hidden'),
      roomVisible: !!document.getElementById('screenChatRoom') && !document.getElementById('screenChatRoom').classList.contains('hidden')
    });
  })()`));
  check('⑨ 390×844 開房後：scrollHeight === innerHeight', lock.pageHeight === lock.innerHeight, `page=${lock.pageHeight} inner=${lock.innerHeight}`);
  check('⑨ 390×844 開房後：scrollWidth === innerWidth', lock.pageWidth === lock.innerWidth, `page=${lock.pageWidth} inner=${lock.innerWidth}`);
  check('⑨ 390×844 開房後：screenSwipe 已 hidden', lock.swipeHidden === true, JSON.stringify(lock));
  check('⑨ 390×844 開房後：screenChatRoom 可見', lock.roomVisible === true, JSON.stringify(lock));
  let h = await header();
  const eA = expectOf(A, A_PILL);
  check('roomName = 愛瑪仕', h.name === eA.name, `實際「${h.name}」`);
  check('roomAvatar.src = A 的頭像', h.src === eA.src, `實際 ${h.src}`);
  check('圈層徽章含「' + A_PILL + '」', !!(h.pill && h.pill.includes(A_PILL)), `實際「${h.pill}」`);
  check('roomPartnerId 鎖定為 A', String(h.partnerId) === A_ID, `實際 ${h.partnerId}`);

  /* ---- ② 開啟 B ---- */
  console.log('\n[②] 切換至 B（Maya 🌙）');
  await closeRoom(); await openRoom(B);
  h = await header();
  const eB = expectOf(B, B_PILL);
  check('roomName = Maya 🌙', h.name === eB.name, `實際「${h.name}」`);
  check('roomAvatar.src = B 的頭像', h.src === eB.src, `實際 ${h.src}`);
  check('圈層徽章含「' + B_PILL + '」', !!(h.pill && h.pill.includes(B_PILL)), `實際「${h.pill}」`);
  check('B 的三項皆「不等於 A」（無跨房殘留）',
        h.name !== eA.name && h.src !== eA.src && !(h.pill || '').includes(A_PILL),
        `name=${h.name} src=${h.src}`);

  /* ---- ③ A→B→A→B 來回 3 輪 ---- */
  console.log('\n[③] A ↔ B 來回各 3 輪（18 項斷言）');
  let pass = 0, total = 0, bad = [];
  for (let round = 1; round <= 3; round++) {
    for (const [prof, exp, tag] of [[A, eA, 'A'], [B, eB, 'B']]) {
      await closeRoom(); await openRoom(prof);
      const hh = await header();
      for (const [label, ok] of [
        ['name', hh.name === exp.name],
        ['src', hh.src === exp.src],
        ['pill', !!(hh.pill && hh.pill.includes(exp.pillIncludes))],
      ]) {
        total++;
        if (ok) pass++; else bad.push(`第${round}輪${tag}.${label}=${label === 'src' ? hh.src : (label === 'name' ? hh.name : hh.pill)}`);
      }
    }
  }
  check(`來回切換斷言 ${pass}/${total}`, pass === total && total === 18,
        pass === total ? `18/18 吻合` : bad.join(' | '));

  /* ---- ④ 開房連續觀察 5 秒，變動次數必須 = 0 ---- */
  console.log('\n[④] 開房後連續觀察 5 秒（變動次數須嚴格為 0）');
  await closeRoom(); await openRoom(A);
  const stabRaw = await evaluate(`(async function(){
    var av=document.getElementById('roomAvatar'), nm=document.getElementById('roomName');
    var avN=0, nmN=0;
    var obs=new MutationObserver(function(ms){
      ms.forEach(function(m){
        if(m.target===av && m.attributeName==='src') avN++;
        if(m.target===nm && (m.type==='characterData' || m.type==='childList')) nmN++;
      });
    });
    obs.observe(av,{ attributes:true, attributeFilter:['src'] });
    obs.observe(nm,{ childList:true, characterData:true, subtree:true });
    await new Promise(function(r){ setTimeout(r,5000); });
    obs.disconnect();
    return JSON.stringify({ avN:avN, nmN:nmN });
  })()`);
  const stab = JSON.parse(stabRaw);
  check('#roomAvatar.src 變動次數 = 0', stab.avN === 0, `實際 ${stab.avN} 次`);
  check('#roomName 變動次數 = 0', stab.nmN === 0, `實際 ${stab.nmN} 次`);

  /* ---- ⑤ 房間內觸發 forceSync，不得被踢出 ---- */
  console.log('\n[⑤] 房間內觸發 forceSync（__cmForceSyncNow）');
  const before = await header();
  await evaluate(`(async function(){ try{ await window.__cmForceSyncNow(); }catch(e){} return 'ok'; })()`);
  await sleep(3000);
  const after = await header();
  check('仍在聊天室內（未被 switchSection 踢出）', after.roomVisible === true, `roomVisible=${after.roomVisible}`);
  check('標題列姓名未被改動', after.name === before.name, `前「${before.name}」→ 後「${after.name}」`);
  check('標題列頭像未被改動', after.src === before.src, `前 ${before.src} → 後 ${after.src}`);

  /* ---- ⑥ Console 錯誤 ---- */
  console.log('\n[⑥] Console 錯誤');
  const errRaw = await evaluate(`JSON.stringify(window.__errs || [])`);
  const errs = JSON.parse(errRaw);
  const NOISE = /realtime|websocket|phoenix|transport|Failed to fetch|NetworkError|ERR_/i;
  const real = errs.filter(e => !NOISE.test(e));
  const noise = errs.filter(e => NOISE.test(e));
  check('應用層 Console 錯誤 = 0', real.length === 0, `實際 ${real.length} 筆`);
  if (real.length) real.slice(0, 6).forEach(e => console.log('      ⛔ ' + e.slice(0, 160)));
  if (noise.length) {
    console.log(`      ℹ️ 已排除網路/realtime 噪音 ${noise.length} 筆（Supabase realtime 於沙盤中無真實連線）`);
    noise.slice(0, 3).forEach(e => console.log('         · ' + e.slice(0, 120)));
  }

  /* ---- ⑦ 未讀紅點：有未讀 → 亮；進房讀取後 → 100% 消失 ---- */
  console.log('\n[⑦] 未讀紅點：未讀時亮紅點 → 進房讀取並返回列表後 100% 消失');
  /* ★ 受控情境：前面的 ①~⑤ 已多次開 A 房，m1 已被正常標成已讀 →
     這裡先把 m1 還原為「未讀」，才能驗證「有未讀時紅點必須亮」。
     （①~⑤ 造成的已讀，恰好反證進房自動已讀是有效的。）*/
  await evaluate(`(function(){ try{ window.__setUnread('m1'); }catch(e){} return 'ok'; })()`);
  await backToList();
  const d1 = JSON.parse(await evaluate(`(function(){
    var rows=[].slice.call(document.querySelectorAll('#messagesList .msg-row'));
    function dot(pid){ var r=document.querySelector('#messagesList .msg-row[data-partner-id="'+pid+'"]'); return !!(r&&r.querySelector('.msg-dot')); }
    return JSON.stringify({ rows:rows.length, dotA:dot('${A_ID}'), dotB:dot('${B_ID}'), dotC:dot('${C_ID}'),
                            err:window.__listErr||null });
  })()`));
  check('⑦-1 列表渲染 3 列，且存在對方未讀訊息的 A 列亮紅點',
        d1.rows === 3 && d1.dotA === true, JSON.stringify(d1));
  check('⑦-2 「最後一則是我自己發出」的 C 列永不亮紅點',
        d1.dotC === false, `dotC=${d1.dotC}`);

  await openRoom(A);            /* 進房 → markRoomAsRead 應把 m1 標為已讀 */
  await sleep(600);
  const m1 = JSON.parse(await evaluate(`(function(){
    return JSON.stringify({ is_read: (window.__msgs||[]).filter(function(m){return m.message_id==='m1';})[0].is_read,
                             read_at: window.__readAt('m1') });
  })()`));
  check('⑦-3 進房後 DB 中 m1 被標記 is_read=true 且寫入 read_at',
        m1.is_read === true && !!m1.read_at, JSON.stringify(m1));

  await backToList();
  const d2 = JSON.parse(await evaluate(`(function(){
    function dot(pid){ var r=document.querySelector('#messagesList .msg-row[data-partner-id="'+pid+'"]'); return !!(r&&r.querySelector('.msg-dot')); }
    return JSON.stringify({ dotA:dot('${A_ID}'), dotC:dot('${C_ID}'),
                            m1Read:(window.__msgs||[]).filter(function(m){return m.message_id==='m1';})[0].is_read });
  })()`));
  check('⑦-4 返回列表後 A 的未讀紅點 100% 消失',
        d2.dotA === false && d2.dotC === false, JSON.stringify(d2));

  /* ---- ⑧ 已讀回執：is_read=true →「已讀」；false →「已傳送 ✓」---- */
  console.log('\n[⑧] 已讀回執：is_read=true →「已讀」；false →「已傳送 ✓」');
  await openRoom(B);            /* match-2：m4(我,已讀) + m5(我,未讀) */
  const r1 = JSON.parse(await evaluate(`(function(){
    var box=document.getElementById('chatMessages');
    var ts=[].slice.call(box.querySelectorAll('.bubble-time'));
    return JSON.stringify({ total:ts.length,
      labels:ts.map(function(e){ return e.textContent.trim(); }),
      readClass:ts.filter(function(e){ return e.classList.contains('read'); }).length,
      dataRead:ts.map(function(e){ return e.getAttribute('data-read'); }) });
  })()`));
  check('⑧-1 我方 2 則訊息皆渲染回執標籤',
        r1.total === 2, JSON.stringify(r1));
  check('⑧-2 is_read=true →「已讀」／is_read=false →「已傳送 ✓」（各 1 則）',
        r1.labels.indexOf('已讀') > -1 && r1.labels.indexOf('已傳送 ✓') > -1 && r1.readClass === 1,
        JSON.stringify(r1));

  /* 模擬「對方在線上讀取」→ 只更新標籤，不得整頁重繪 */
  await evaluate(`(function(){ document.getElementById('chatMessages').__noRebuild=1; return 'ok'; })()`);
  await evaluate(`(function(){ try{ window.__setRead('m5', true); }catch(e){} return 'ok'; })()`);
  await evaluate(`(async function(){ try{ await syncReadReceipts(); }catch(e){ window.__rcptErr=String(e&&e.message||e); } return 'ok'; })()`);
  await sleep(400);
  const r2 = JSON.parse(await evaluate(`(function(){
    var box=document.getElementById('chatMessages');
    var ts=[].slice.call(box.querySelectorAll('.bubble-time'));
    return JSON.stringify({ noRebuild: box.__noRebuild===1,
      labels:ts.map(function(e){ return e.textContent.trim(); }),
      readClass:ts.filter(function(e){ return e.classList.contains('read'); }).length,
      err:window.__rcptErr||null });
  })()`));
  check('⑧-3 對方讀取後「已傳送 ✓」平滑更新為「已讀」，且未整頁重繪（DOM 未被替換）',
        r2.noRebuild === true && r2.readClass === 2 && r2.labels.indexOf('已傳送 ✓') === -1 && !r2.err,
        JSON.stringify(r2));

  /* ---- ⑩ 單屏鎖定 × 360/390/1440 × 40 則長訊息 × 列表點擊進房 × 關房解鎖 ---- */
    console.log('\n[⑩] 單屏鎖定 360×800 / 390×844 / 1440×900（40 則長訊息、#screenChats 點擊）');
    await runLockMatrix();

    return results;
  }

  /* ---- ⑩ 鎖定矩陣輔助：每個視口都以真實 #screenChats 列點擊進房 ---- */
  async function setupChatPage(width, height, mobile) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: width, height: height, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile
    });
    try { await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile }); } catch (e) {}
    await send('Page.navigate', {
      url: SITE + (SITE.indexOf('?') >= 0 ? '&' : '?') + 'cs=' + Date.now()
    });
    await sleep(8000);
    await evaluate(`(function(){
      try{ currentUser={ id:'${UID}', email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }; }catch(e){}
      try{ currentProfile={ id:'${UID}', nickname:'QA_Tester', home_circle:'TECH_DEV',
            avatar_url:'https://cdn.example.com/avatar-ME.png', free_meet_quota:3, photo_gallery:[] }; }catch(e){}
      return 'ok';
    })()`);
    await evaluate(`(async function(){
      try{
        await loadMatchedIds();
        await renderChatList();
        switchSection('chats');
      } catch(e) { window.__setupErr = String(e && e.message || e); }
      return 'ok';
    })()`);
    await sleep(800);
  }

  async function measureLockedRoom() {
    return JSON.parse(await evaluate(`(function(){
      var d = document.documentElement;
      var room = document.getElementById('screenChatRoom');
      var chat = document.getElementById('chatMessages');
      var iceLeft = document.querySelector('.cm-ice-left');
      var iceBar = document.getElementById('cmIceBar');
      var row = document.querySelector('.chat-input-row');
      var frame = document.getElementById('frame');
      function cs(el){ return el ? getComputedStyle(el) : null; }
      var chatCS = cs(chat), roomCS = cs(room), frameCS = cs(frame), rowCS = cs(row), iceCS = cs(iceLeft), barCS = cs(iceBar);
      return JSON.stringify({
        innerW: window.innerWidth, innerH: window.innerHeight,
        scrollW: d.scrollWidth, scrollH: d.scrollHeight,
        scrollX: window.scrollX, scrollY: window.scrollY,
        htmlLock: d.classList.contains('cm-chat-lock'),
        bodyLock: document.body.classList.contains('cm-chat-lock'),
        roomLock: !!(room && room.classList.contains('cm-chat-lock')),
        roomVisible: !!(room && !room.classList.contains('hidden')),
        swipeHidden: !!(document.getElementById('screenSwipe') && document.getElementById('screenSwipe').classList.contains('hidden')),
        chatsHidden: !!(document.getElementById('screenChats') && document.getElementById('screenChats').classList.contains('hidden')),
        drawerHidden: !!(document.getElementById('profileDrawer') && document.getElementById('profileDrawer').classList.contains('hidden')),
        pulseHidden: !document.getElementById('cmPulseCard') || document.getElementById('cmPulseCard').hidden,
        fsShow: !!(document.getElementById('fullscreenPhotoViewer') && document.getElementById('fullscreenPhotoViewer').classList.contains('show')),
        sheetShow: !!(document.getElementById('photoActionSheet') && document.getElementById('photoActionSheet').classList.contains('show')),
        chatCH: chat ? chat.clientHeight : 0,
        chatSH: chat ? chat.scrollHeight : 0,
        chatCW: chat ? chat.clientWidth : 0,
        chatSW: chat ? chat.scrollWidth : 0,
        chatSWNoWatermark: (function () {
          if (!chat) return 0;
          var had = chat.classList.contains('cb-chat-watermarked');
          if (had) chat.classList.remove('cb-chat-watermarked');
          var sw = chat.scrollWidth;
          if (had) chat.classList.add('cb-chat-watermarked');
          return sw;
        })(),
        chatTextMax: chat ? (function () {
          var max = 0, cr = chat.getBoundingClientRect(), w = document.createTreeWalker(chat, NodeFilter.SHOW_TEXT), n;
          while ((n = w.nextNode())) {
            if (n.nodeValue && n.nodeValue.trim()) {
              var r = document.createRange(); r.selectNodeContents(n);
              var b = r.getBoundingClientRect();
              if (b.right - cr.left > max) max = b.right - cr.left;
            }
          }
          return max;
        })() : 0,
        chatOverflow: chatCS ? chatCS.overflow : null,
      chatDims: chatCS ? [chatCS.width, chatCS.minWidth, chatCS.maxWidth, chatCS.transform, chatCS.zoom, chatCS.boxSizing].join('|') : null,
      chatPseudoBefore: chatCS ? (function () { var p = getComputedStyle(chat, '::before'); return { position: p.position, overflow: p.overflow, left: p.left, right: p.right, width: p.width, content: p.content.slice(0, 80) }; })() : null,
      chatPseudoAfter: chatCS ? (function () { var p = getComputedStyle(chat, '::after'); return { position: p.position, left: p.left, right: p.right, width: p.width, content: p.content.slice(0, 80) }; })() : null,
              chatY: chatCS ? chatCS.overflowY : null,
              chatX: chatCS ? chatCS.overflowX : null,
              chatKids: chat ? Array.from(chat.children).map(function (e) {
                        var r = e.getBoundingClientRect();
                        var cr = chat.getBoundingClientRect();
                        return { tag: e.tagName, id: e.id || '', cls: String(e.className || '').slice(0, 100),
                                 left: Math.round(r.left - cr.left), right: Math.round(r.right - cr.left), width: Math.round(r.width),
                                 scrollW: e.scrollWidth, clientW: e.clientWidth };
                      }) : [],
                      chatOff: chat ? Array.from(chat.children).filter(function (e) {
                        var r = e.getBoundingClientRect();
                                  var cr = chat.getBoundingClientRect();
                                  return r.right > cr.right + 1 || r.left < cr.left - 1;
                      }).map(function (e) {
                        var r = e.getBoundingClientRect();
                        return { tag: e.tagName, cls: String(e.className || '').slice(0, 80), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) };
                      }) : [],
        chatTouch: chatCS ? chatCS.touchAction : null,
        chatOverscroll: chatCS ? chatCS.overscrollBehavior : null,
        frameH: frameCS ? frameCS.height : null,
        frameMinH: frameCS ? frameCS.minHeight : null,
        frameOverflow: frameCS ? frameCS.overflow : null,
        roomOverflow: roomCS ? roomCS.overflow : null,
        roomTouch: roomCS ? roomCS.touchAction : null,
        roomOverscroll: roomCS ? roomCS.overscrollBehavior : null,
        rowOverflow: rowCS ? rowCS.overflow : null,
        iceBarOverflow: barCS ? barCS.overflow : null,
        iceLeft: iceLeft ? {
          scrollW: iceLeft.scrollWidth,
          clientW: iceLeft.clientWidth,
          overflowX: iceCS.overflowX,
          touch: iceCS.touchAction,
          overscroll: iceCS.overscrollBehavior
        } : null,
        iceBar: iceBar ? iceBar.id : null
      });
    })()`));
  }

  async function measureClosedPage() {
    return JSON.parse(await evaluate(`(function(){
      var d = document.documentElement;
      function vis(id){
        var e = document.getElementById(id);
        if (!e) return false;
        var cs = getComputedStyle(e);
        return !e.classList.contains('hidden') && cs.display !== 'none' && cs.visibility !== 'hidden';
      }
      return JSON.stringify({
        innerW: window.innerWidth, innerH: window.innerHeight,
        scrollW: d.scrollWidth, scrollH: d.scrollHeight,
        htmlLock: d.classList.contains('cm-chat-lock'),
        bodyLock: document.body.classList.contains('cm-chat-lock'),
        roomLock: !!(document.getElementById('screenChatRoom') && document.getElementById('screenChatRoom').classList.contains('cm-chat-lock')),
        screenChatsVisible: vis('screenChats'),
        tabbarVisible: vis('tabbar'),
        roomVisible: vis('screenChatRoom'),
        htmlOverflow: getComputedStyle(d).overflow,
        bodyOverflow: getComputedStyle(document.body).overflow
      });
    })()`));
  }

  async function runLockMatrix() {
    const cases = [
      { w: 360, h: 800, mobile: true, name: '360×800' },
      { w: 390, h: 844, mobile: true, name: '390×844' },
      { w: 1440, h: 900, mobile: false, name: '1440×900' }
    ];
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      console.log(`  · ${c.name}：準備 40 則長訊息 + 點擊 #screenChats 列`);
      await setupChatPage(c.w, c.h, c.mobile);

      const prep = await evaluate(`(function(){
        try {
          window.__msgs.length = 0;
          for (var k = 0; k < 40; k++) {
            window.__msgs.push({
              message_id: 'long-' + k,
              match_id: 'match-1',
              sender_id: '${UID}',
              content: ('這是一段用來驗證聊天區內部捲動的長訊息。' ).repeat(80) + '（' + k + '）',
              is_read: false,
              read_at: null,
              created_at: '2026-12-29T12:' + String(Math.floor(k / 60)).padStart(2, '0') + ':' + String(k % 60).padStart(2, '0') + 'Z'
            });
          }
          switchSection('chats');
          renderChatList();
          return 'ok';
        } catch (e) {
          window.__prepErr = String(e && e.message || e);
          return 'err:' + window.__prepErr;
        }
      })()`);
      await sleep(800);
      check(`[${c.name}] 40 則長訊息準備完成`, prep === 'ok', prep);

      const rowExists = await evaluate(`(function(){
        return !!document.querySelector('#messagesList .msg-row[data-partner-id="${A_ID}"]')
              })()`);
      check(`[${c.name}] #screenChats 列 A 可點擊`, rowExists === true, 'msg-row 缺失');

      if (!rowExists) continue;
      await evaluate(`(function(){
        var r = document.querySelector('#messagesList .msg-row[data-partner-id="${A_ID}"]');
        if (!r) return 'no-row';
        r.click();
        return 'clicked';
      })()`);
      await sleep(2200);
      try { if (window.__cmColdStartTest && window.__cmColdStartTest.refreshIceBar) window.__cmColdStartTest.refreshIceBar(); } catch (e) {}
      await sleep(600);

      const m = await measureLockedRoom();
      check(`[${c.name}] cm-chat-lock 套用於 html/body/#screenChatRoom`,
            m.htmlLock === true && m.bodyLock === true && m.roomLock === true,
            JSON.stringify({ htmlLock: m.htmlLock, bodyLock: m.bodyLock, roomLock: m.roomLock }));
      check(`[${c.name}] page scrollWidth === innerWidth`,
            m.scrollW === m.innerW, `page=${m.scrollW} inner=${m.innerW}`);
      check(`[${c.name}] page scrollHeight === innerHeight`,
            m.scrollH === m.innerH, `page=${m.scrollH} inner=${m.innerH}`);
      check(`[${c.name}] window.scrollX/Y = 0`,
            m.scrollX === 0 && m.scrollY === 0, `x=${m.scrollX} y=${m.scrollY}`);
      check(`[${c.name}] #chatMessages 垂直捲動、水平無溢出`,
            m.chatSH > m.chatCH && m.chatSW === m.chatCW,
            `scrollW=${m.chatSW} noWm=${m.chatSWNoWatermark} pb=${m.chatPseudoBefore ? [m.chatPseudoBefore.position, m.chatPseudoBefore.overflow, m.chatPseudoBefore.width, m.chatPseudoBefore.left, m.chatPseudoBefore.right, m.chatPseudoBefore.content.slice(0, 10)].join('/') : 'none'}`);
      check(`[${c.name}] #chatMessages 鎖定配置`,
                m.chatX === 'hidden' && m.chatY === 'auto' && m.chatTouch === 'pan-y' &&
                String(m.chatOverscroll).indexOf('contain') >= 0,
                JSON.stringify({ overflow: m.chatOverflow, y: m.chatY, x: m.chatX, touch: m.chatTouch, overscroll: m.chatOverscroll }));
      check(`[${c.name}] #screenChatRoom 鎖定配置`,
            m.roomOverflow === 'hidden' && m.roomTouch === 'pan-y' &&
            String(m.roomOverscroll).indexOf('contain') >= 0,
            JSON.stringify({ overflow: m.roomOverflow, touch: m.roomTouch, overscroll: m.roomOverscroll }));
      check(`[${c.name}] #frame 100dvh / min-height 0 / overflow hidden`,
            m.frameH && Math.abs(parseFloat(m.frameH) - m.innerH) < 1 &&
            m.frameMinH === '0px' && m.frameOverflow === 'hidden',
            JSON.stringify({ h: m.frameH, innerH: m.innerH, minH: m.frameMinH, overflow: m.frameOverflow }));
      check(`[${c.name}] .chat-input-row 橫向裁切`,
                  m.rowOverflow === 'hidden',
                  JSON.stringify({ row: m.rowOverflow, bar: m.iceBarOverflow }));
            check(`[${c.name}] #cmIceBar 已停用（不存在）/ 無 .cm-ice-left`,
                  m.iceBar === null && m.iceLeft === null,
                  JSON.stringify({ bar: m.iceBar, iceLeft: m.iceLeft }));
      check(`[${c.name}] 其他 screen / drawer / 浮層已收起`,
            m.swipeHidden === true && m.chatsHidden === true && m.drawerHidden === true &&
            m.pulseHidden === true && m.fsShow === false && m.sheetShow === false,
            JSON.stringify({ swipe: m.swipeHidden, chats: m.chatsHidden, drawer: m.drawerHidden,
                            pulse: m.pulseHidden, fs: m.fsShow, sheet: m.sheetShow }));

      await closeRoom();
      await sleep(900);
      const m2 = await measureClosedPage();
      check(`[${c.name}] 關房後 cm-chat-lock 完全移除`,
            m2.htmlLock === false && m2.bodyLock === false && m2.roomLock === false,
            JSON.stringify({ htmlLock: m2.htmlLock, bodyLock: m2.bodyLock, roomLock: m2.roomLock }));
      check(`[${c.name}] 關房後回到 #screenChats / tabbar 可見`,
            m2.screenChatsVisible === true && m2.tabbarVisible === true && m2.roomVisible === false,
            JSON.stringify({ chats: m2.screenChatsVisible, tabbar: m2.tabbarVisible, room: m2.roomVisible }));
      check(`[${c.name}] 關房後 body/html overflow 還原`,
            m2.bodyOverflow !== 'hidden' && m2.htmlOverflow !== 'hidden',
            `body=${m2.bodyOverflow} html=${m2.htmlOverflow}`);
      check(`[${c.name}] 關房後 page scrollWidth === innerWidth`,
            m2.scrollW === m2.innerW, `page=${m2.scrollW} inner=${m2.innerW}`);
      check(`[${c.name}] 關房後 page scrollHeight 未超過視口`,
            m2.scrollH <= m2.innerH + 1, `page=${m2.scrollH} inner=${m2.innerH}`);
    }
  }

  let exitCode = 1;
(async () => {
  try {
    await main();
    const failed = results.filter(r => !r.pass);
    console.log('\n================ 總結 ================');
    console.log(`  斷言總數 : ${results.length}`);
    console.log(`  通過     : ${results.length - failed.length}`);
    console.log(`  失敗     : ${failed.length}`);
    if (failed.length) failed.forEach(f => console.log('   ❌ ' + f.name + ' → ' + String(f.detail || '').slice(0, 120)));
    exitCode = failed.length ? 1 : 0;
  } catch (e) {
    console.error('\n💥 執行失敗：' + (e && e.message || e));
    exitCode = 2;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { edge && edge.kill(); } catch (e) {}
  }
  console.log(exitCode === 0
    ? '\n✅ 聊天室穩定性 × 未讀紅點 × 已讀回執「全數通過」'
    : '\n❌ 回歸檢測「未通過」');
  process.exit(exitCode);
})();
