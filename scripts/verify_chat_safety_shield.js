#!/usr/bin/env node
/* ============================================================================
   scripts/verify_chat_safety_shield.js
   圈圈 CircleMatch — chat_safety_shield.js 行為驗收（CDP + Supabase 沙盤）
   驗收：
     ① 加LINE 送出 → 單一溫柔提示、訊息真的插入、舊防護不重複
     ② 普通文字送出成功；貼上／vnext 自動開場不誤觸打字節奏
     ③ 預設停用失焦起霧（CHAT_FOG_ENABLED=false）：window.blur 不再加 class、focus 保持無霧；頭像不被浮水印誤蓋；內容圖有 data-cb-watermark
     ④ 護盾本身不新增 Supabase 寫入（只允許測試訊息的 private_messages POST）
   零外部 npm：Node 22+ 內建 WebSocket + CDP。
   用法：
     node scripts/verify_chat_safety_shield.js
     SITE=http://127.0.0.1:8766/index.html node scripts/verify_chat_safety_shield.js
   ========================================================================== */
'use strict';

const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = Number(process.env.CDP_PORT || 9344);
const SITE = process.env.SITE || 'https://taichung-ai-dev.github.io/taichung-dating-mvp/';

const EDGE = [
  process.env.CHROME, process.env.EDGE,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean).find(p => { try { return fs.existsSync(p); } catch (e) { return false; } })
  || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const UID = 'qa-shield-user';
const A_ID = 'id-shield-a';
const ME_AVATAR = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="#0ea5e9"/><text x="32" y="42" font-size="30" text-anchor="middle" fill="#fff">M</text></svg>'
);
const CONTENT_IMG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="240" height="160" fill="#f59e0b"/><text x="120" y="88" font-size="28" text-anchor="middle" fill="#fff">IMG</text></svg>'
);

const HARNESS = `
(function(){
  window.__errs=[];
  var oe=console.error.bind(console);
  console.error=function(){ try{window.__errs.push([].slice.call(arguments).map(String).join(' '));}catch(e){} return oe.apply(console,arguments); };
  window.addEventListener('error',function(e){ try{window.__errs.push('ONERROR: '+(e.message||''));}catch(x){} });
  window.addEventListener('unhandledrejection',function(e){ try{window.__errs.push('REJECTION: '+String((e.reason&&e.reason.message)||e.reason||''));}catch(x){} });
  window.alert=function(){}; window.confirm=function(){ return true; };

  var UID='${UID}', A_ID='${A_ID}';
  var P={};
  P['${A_ID}']={ id:'${A_ID}', nickname:'Shield A', avatar_url:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="#ec4899"/><text x="32" y="42" font-size="28" text-anchor="middle" fill="#fff">A</text></svg>'), home_circle:'TECH_DEV', free_meet_quota:3, photo_gallery:[] };
  var ME={ id:UID, nickname:'Shield QA', avatar_url:'${ME_AVATAR}', home_circle:'TECH_DEV', free_meet_quota:3, photo_gallery:[], gender:'男', looking_for:'女生' };

  try{ localStorage.clear(); }catch(e){}
  try{
    localStorage.setItem('sb-kvicwvqjrfygnvqrzhah-auth-token', JSON.stringify({
      access_token:'qa.shield.token', token_type:'bearer', expires_in:3600, expires_at:4102444800,
      refresh_token:'qa-shield-r', user:{ id:UID, email:'shield@test.local', user_metadata:{ full_name:'Shield QA' } }
    }));
  }catch(e){}

  var MSGS=[
    { message_id:'s1', match_id:'match-1', sender_id:A_ID, content:'你好，這是對方訊息', is_read:true, read_at:'2026-12-27T10:00:00Z', created_at:'2026-12-27T09:00:00Z' },
    { message_id:'s2', match_id:'match-1', sender_id:UID,  content:'我先說早安', is_read:true, read_at:'2026-12-27T10:01:00Z', created_at:'2026-12-27T09:05:00Z' }
  ];

  function sv(v){ return (v===true?'true':(v===false?'false':(v===null?'':String(v)))); }
  function parseQ(url){
    var qs=url.indexOf('?')>=0?url.slice(url.indexOf('?')+1):'';
    var p=new URLSearchParams(qs), out={filters:[],order:null,limit:null,select:p.get('select')||'*'};
    p.forEach(function(v,k){
      if(k==='select'||k==='limit'||k==='order'||k==='offset') return;
      var m=String(v).match(/^(eq|neq|gt|gte|lt|lte)\\./);
      if(m) out.filters.push({col:k,op:m[1],val:String(v).slice(m[1].length+1)});
    });
    var o=p.get('order');
    if(o){ var om=o.match(/^([A-Za-z0-9_]+)\\.(asc|desc)$/); if(om) out.order={col:om[1],dir:om[2]}; }
    var l=p.get('limit'); if(l) out.limit=Number(l);
    return out;
  }
  function matchRows(rows,$){ return rows.filter(function(r){ return $.filters.every(function(f){ var s=sv(r[f.col]); if(f.op==='eq')return s===f.val; if(f.op==='neq')return s!==f.val; if(f.op==='gt')return s>f.val; if(f.op==='gte')return s>=f.val; if(f.op==='lt')return s<f.val; if(f.op==='lte')return s<=f.val; return true; }); }); }
  function project(rows,$){ if(!$.select||$.select==='*') return rows; var cols=$.select.split(',').map(function(s){return s.trim();}); return rows.map(function(r){ var o={}; cols.forEach(function(c){o[c]=r[c];}); return o; }); }
  function parseBody(b){ try{ return (typeof b==='string')?JSON.parse(b||'{}'):(b||{}); }catch(e){ return {}; } }
  function R(b,st){ return new Response(JSON.stringify(b),{ status:st||200, headers:{'Content-Type':'application/json'} }); }

  window.__shieldWrites=[];
  var OF=window.fetch;
  window.fetch=function(input,init){
    var url='', method='GET';
    try{
      url=(typeof input==='string')?input:((input&&input.url)||'');
      method=((init&&init.method)||(input&&input.method)||'GET').toUpperCase();
      if(url.indexOf('/auth/v1/user')>-1) return Promise.resolve(R({ id:UID, email:'shield@test.local', user_metadata:{ full_name:'Shield QA' } }));
      if(url.indexOf('/rest/v1/users_profile')>-1 && method==='GET'){
        var m=url.match(/id=eq\\.([^&]+)/);
        if(m){ var k=decodeURIComponent(m[1]); if(k===UID) return Promise.resolve(R(ME)); }
        if(url.indexOf('id=in.')>-1) return Promise.resolve(R([ME]));
        return Promise.resolve(R([ME]));
      }
      if(url.indexOf('/rest/v1/matches_and_meets')>-1){
        if(method!=='GET') return Promise.resolve(R({ match_id:'match-1' },201));
        if(/user_a=eq\\./.test(url) && /user_b=eq\\./.test(url)){
          var ua=(url.match(/user_a=eq\\.([^&]+)/)||[])[1]||'';
          var ub=(url.match(/user_b=eq\\.([^&]+)/)||[])[1]||'';
          var set={}; set[ua]=1; set[ub]=1;
          return Promise.resolve(R({ match_id:(set[UID]&&set[A_ID])?'match-1':'match-x', user_a:ua, user_b:ub }));
        }
        return Promise.resolve(R([{ match_id:'match-1', user_a:UID, user_b:A_ID }]));
      }
      if(url.indexOf('/rest/v1/private_messages')>-1){
        var $q=parseQ(url);
        if(method==='GET'||method==='HEAD'){
          var rows=matchRows(MSGS,$q);
          if($q.order) rows=rows.slice().sort(function(a,b){ var x=a[$q.order.col], y=b[$q.order.col]; var c=(x<y)?-1:(x>y)?1:0; return $q.order.dir==='desc'?-c:c; });
          if($q.limit!=null) rows=rows.slice(0,$q.limit);
          return Promise.resolve(R(project(rows,$q)));
        }
        if(method==='PATCH'){
          var body=parseBody(init&&init.body);
          var targets=matchRows(MSGS,$q);
          if(targets.length){
            try{ window.__shieldWrites.push('PATCH '+new URL(url).pathname); }catch(e){}
            targets.forEach(function(r){ for(var k in body) r[k]=body[k]; });
          }
          return Promise.resolve(R(project(targets,$q)));
        }
        if(method==='POST'){
          try{ window.__shieldWrites.push('POST '+new URL(url).pathname); }catch(e){}
          var nb=parseBody(init&&init.body);
          var arr=Array.isArray(nb)?nb:[nb];
          arr.forEach(function(x,i){
            MSGS.push(Object.assign({ message_id:'shield-new-'+Date.now()+'-'+i, is_read:false, read_at:null, created_at:new Date().toISOString() }, x));
          });
          return Promise.resolve(R(arr,201));
        }
        return Promise.resolve(R({},201));
      }
      if(url.indexOf('/rest/v1/')>-1 && method!=='GET') return Promise.resolve(R({},201));
      if(url.indexOf('/rest/v1/')>-1 && method==='GET') return Promise.resolve(R([]));
    }catch(e){}
    return OF.apply(this,arguments);
  };

  window.__msgs=MSGS;
  window.__setRead=function(id,v){ MSGS.forEach(function(m){ if(m.message_id===id) m.is_read=v; }); };
  window.__writeCount=function(){ return window.__shieldWrites.length; };
})();
`;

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
function check(name, pass, detail) {
  const d = detail == null ? '' : String(detail);
  const shown = d.length > 180 ? d.slice(0, 60) + ' …(截斷)… ' + d.slice(-40) : d;
  console.log(`  ${pass ? '✅' : '❌'} ${name}${shown ? ' — ' + shown : ''}`);
  results.push({ name, pass, detail: d });
}

const results = [];
async function openRoom(prof) {
  await evaluate(`(async function(){ try{ await window.openChatRoom(${JSON.stringify(prof.id)}, ${JSON.stringify(prof.nickname)}); }catch(e){ window.__openErr=String(e&&e.message||e); } return 'ok'; })()`);
  await sleep(1400);
}

async function main() {
  console.log('=== 聊天室安全護盾行為驗收（加LINE/起霧/浮水印/節奏/寫入）===');
  console.log('  目標:', SITE);
  console.log('  瀏覽器:', EDGE);
  if (typeof WebSocket === 'undefined') throw new Error('Node 22+ 需全域 WebSocket');
  if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatshield-'));
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, 'about:blank'
  ], { stdio: 'ignore' });

  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    } catch (e) {}
    if (!page) await sleep(500);
  }
  if (!page) throw new Error('無法連上 CDP');

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WS 失敗')); });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id); pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HARNESS });
  await send('Page.navigate', { url: SITE + (SITE.includes('?') ? '&' : '?') + 'cs=' + Date.now() });
  await sleep(8000);

  await evaluate(`(function(){
    try{ currentUser={ id:'${UID}', email:'shield@test.local', user_metadata:{ full_name:'Shield QA' } }; }catch(e){}
    try{ currentProfile={ id:'${UID}', nickname:'Shield QA', home_circle:'TECH_DEV', avatar_url:'${ME_AVATAR}', free_meet_quota:3, photo_gallery:[] }; }catch(e){}
    return 'ok';
  })()`);

  const readyRaw = await evaluate(`(function(){
    return JSON.stringify({
      shield: !!window.__cmChatShieldInstalled,
      wrapped: !!window.__cmShieldWrapped,
      style: !!document.getElementById('cmChatShieldStyle'),
      tip: !!document.getElementById('cmChatShieldTip'),
      msgs: !!document.getElementById('chatMessages'),
      room: !!document.getElementById('screenChatRoom'),
      fogEnabled: !!(window.__cmChatShieldTest && window.__cmChatShieldTest.fogEnabled && window.__cmChatShieldTest.fogEnabled())
    });
  })()`);
  const ready = JSON.parse(readyRaw);
  console.log('  環境:', JSON.stringify(ready));
  if (!ready.shield || !ready.wrapped || !ready.style || !ready.tip || !ready.msgs || !ready.room || typeof ready.fogEnabled !== 'boolean') {
    throw new Error('前置條件不足：護盾/樣式/輸入槽/聊天室/霧旗標缺失');
  }
  check('CHAT_FOG_ENABLED 預設 false（blur 不起霧）', ready.fogEnabled === false, 'fogEnabled=' + ready.fogEnabled);

  await evaluate(`(async function(){ try{ await loadMatchedIds(); await renderChatList(); }catch(e){ window.__initErr=String(e&&e.message||e); } return 'ok'; })()`);
  await sleep(900);

  await openRoom({ id: A_ID, nickname: 'Shield A' });
  const header = JSON.parse(await evaluate(`(function(){
    var r=document.getElementById('screenChatRoom');
    return JSON.stringify({ visible: !!(r && !r.classList.contains('hidden')), name: (document.getElementById('roomName')||{}).textContent });
  })()`));
  check('開房後聊天室可見', header.visible === true, JSON.stringify(header));

  const bg = JSON.parse(await evaluate(`(function(){
    var box=document.getElementById('chatMessages');
    return JSON.stringify({ watermarked: box.classList.contains('cb-chat-watermarked'), hasData: !!box.getAttribute('data-cb-watermark') });
  })()`));
  check('聊天室背景浮水印已掛載', bg.watermarked && bg.hasData, JSON.stringify(bg));

  /* ① 加LINE 送出：提示 + 實際插入 + 舊防護不重複 */
  await evaluate(`(async function(){
    var i=document.getElementById('chatInput');
    i.value='加LINE 試試看';
    i.dispatchEvent(new InputEvent('input',{ bubbles:true, inputType:'insertText', data:'加LINE 試試看' }));
    await window.sendMessage();
    return 'ok';
  })()`);
  await sleep(1400);
  const fraud = JSON.parse(await evaluate(`(function(){
    var box=document.getElementById('chatMessages');
    var tip=document.getElementById('cmChatShieldTip');
    var warn=document.getElementById('chatWarn');
    return JSON.stringify({
      tipCount: document.querySelectorAll('#cmChatShieldTip').length,
      tipText: tip ? tip.textContent : '',
      tipVisible: !!(tip && !tip.classList.contains('hidden')),
      lastText: (function(){ var as=[].slice.call(box.querySelectorAll('.bubble')); return as.length ? as[as.length-1].textContent : ''; })(),
      warnHidden: !!(warn && warn.classList.contains('hidden')),
      allow: window.__cmChatShieldAllow === true
    });
  })()`));
  check('加LINE 觸發單一溫柔提示', fraud.tipCount === 1 && /安全小叮嚀/.test(fraud.tipText) && fraud.tipVisible, JSON.stringify(fraud.tipText).slice(0, 220));
  check('加LINE 訊息實際送出（非阻塞）', /加LINE/.test(fraud.lastText), 'last=' + fraud.lastText.slice(0, 80));
  check('舊防護不重複顯示「已攔截」', fraud.warnHidden === true, 'warnHidden=' + fraud.warnHidden);
  check('放行旗標 finally 已清除', fraud.allow === false, 'allow=' + fraud.allow);

  await sleep(6500); /* 讓微光提示自動消失，後續誤報測試干淨 */
  const tipGone = JSON.parse(await evaluate(`(function(){ var t=document.getElementById('cmChatShieldTip'); return JSON.stringify({ visible: !!(t && !t.classList.contains('hidden')) }); })()`));
  check('提示可自動淡出（不阻塞）', tipGone.visible === false, JSON.stringify(tipGone));

  /* ② 普通文字送出 */
  await evaluate(`(async function(){
    var i=document.getElementById('chatInput');
    i.value='hello normal';
    i.dispatchEvent(new InputEvent('input',{ bubbles:true, inputType:'insertText', data:'hello normal' }));
    await window.sendMessage();
    return 'ok';
  })()`);
  await sleep(1200);
  const normal = JSON.parse(await evaluate(`(function(){
    var box=document.getElementById('chatMessages');
    var as=[].slice.call(box.querySelectorAll('.bubble'));
    return JSON.stringify({ last: as.length ? as[as.length-1].textContent : '', warnHidden: document.getElementById('chatWarn').classList.contains('hidden') });
  })()`));
  check('普通文字仍可送出', /hello normal/.test(normal.last), 'last=' + normal.last.slice(0, 80));
  check('普通文字無高風險攔截', normal.warnHidden === true, JSON.stringify(normal));

  /* ③ 頭像不被浮水印誤蓋；未來內容圖有 watermark/防右鍵/拖曳 */
  await evaluate(`(function(){
    var box=document.getElementById('chatMessages');
    var row=document.createElement('div');
    row.className='bubble-row mine';
    row.innerHTML='<div><div class="bubble"><img src="${CONTENT_IMG}" alt="test image"></div></div>';
    box.appendChild(row);
    return 'ok';
  })()`);
  await sleep(400);
  const imgs = JSON.parse(await evaluate(`(function(){
    var box=document.getElementById('chatMessages');
    var content=box.querySelector('.bubble img');
    var avatars=[].slice.call(box.querySelectorAll('.bubble-row > img'));
    return JSON.stringify({
      contentClass: !!(content && content.classList.contains('cb-chat-image')),
      contentWatermark: !!(content && content.getAttribute('data-cb-watermark')),
      avatarProtected: avatars.some(function(im){ return im.classList.contains('cb-chat-image') || im.hasAttribute('data-cb-watermark'); }),
      avatarCount: avatars.length
    });
  })()`));
  check('內容圖有浮水印/防右鍵/拖曳屬性', imgs.contentClass && imgs.contentWatermark, JSON.stringify(imgs));
  check('頭像未被浮水印誤蓋', imgs.avatarProtected === false, JSON.stringify(imgs));

  /* ③ 預設停用起霧：blur/focus 都不加 cb-chat-fog（watermark 仍保留） */
  await evaluate(`(function(){ if (window.__cmChatShieldTest && window.__cmChatShieldTest.fog) window.__cmChatShieldTest.fog(false); return 'ok'; })()`);
  await evaluate(`(function(){ window.dispatchEvent(new Event('blur')); return 'ok'; })()`);
  await sleep(300);
  const fogOn = JSON.parse(await evaluate(`(function(){
    return JSON.stringify({
      room: document.getElementById('screenChatRoom').classList.contains('cb-chat-fog'),
      box: document.getElementById('chatMessages').classList.contains('cb-chat-fog')
    });
  })()`));
  check('window.blur 不再觸發 cb-chat-fog（CHAT_FOG_ENABLED=false）', fogOn.room === false && fogOn.box === false, JSON.stringify(fogOn));
  await evaluate(`(function(){ window.dispatchEvent(new Event('focus')); return 'ok'; })()`);
  await sleep(300);
  const fogOff = JSON.parse(await evaluate(`(function(){
    return JSON.stringify({
      room: document.getElementById('screenChatRoom').classList.contains('cb-chat-fog'),
      box: document.getElementById('chatMessages').classList.contains('cb-chat-fog')
    });
  })()`));
  check('window.focus 保持無霧（無起霧/無解除回歸）', fogOff.room === false && fogOff.box === false, JSON.stringify(fogOff));

  /* ⑤ paste / vnext 自動開場不誤報打字節奏 */
  await sleep(1300);
  await evaluate(`(function(){
    var i=document.getElementById('chatInput');
    i.value='pasted text';
    i.dispatchEvent(new InputEvent('input',{ bubbles:true, inputType:'insertFromPaste', data:'pasted text' }));
    return 'ok';
  })()`);
  await sleep(300);
  const paste = JSON.parse(await evaluate(`(function(){ return JSON.stringify({ visible: !!(document.getElementById('cmChatShieldTip') && !document.getElementById('cmChatShieldTip').classList.contains('hidden')) }); })()`));
  check('貼上不誤觸打字節奏提示', paste.visible === false, JSON.stringify(paste));

  await evaluate(`(function(){
    var i=document.getElementById('chatInput');
    i.dataset.cmAuto='1';
    for (var k=0;k<10;k++) i.dispatchEvent(new InputEvent('input',{ bubbles:true, inputType:'insertText', data:'x' }));
    delete i.dataset.cmAuto;
    return 'ok';
  })()`);
  await sleep(300);
  const autoRaw = await evaluate(`(function(){ return JSON.stringify({ visible: !!(document.getElementById('cmChatShieldTip') && !document.getElementById('cmChatShieldTip').classList.contains('hidden')) }); })()`);
  const auto = JSON.parse(autoRaw);
  check('vnext 自動開場標記不誤報節奏', auto.visible === false, JSON.stringify(auto));

  /* ④ 護盾不新增 Supabase 寫入（只允許測試訊息的 private_messages POST） */
  const rawWrites = await evaluate(`window.__shieldWrites.slice()`);
  const writes = Array.isArray(rawWrites) ? rawWrites : JSON.parse(rawWrites);
  const unexpected = writes.filter(w => !/^POST \/rest\/v1\/private_messages$/.test(w));
  check('護盾/流程未新增 Supabase 額外寫入', unexpected.length === 0, 'writes=' + JSON.stringify(writes));
  check('兩則測試訊息各一筆 private_messages INSERT', writes.filter(w => w === 'POST /rest/v1/private_messages').length === 2, 'count=' + writes.filter(w => w === 'POST /rest/v1/private_messages').length);

  const errs = JSON.parse(await evaluate(`JSON.stringify(window.__errs || [])`));
  const real = errs.filter(e => !/realtime|websocket|phoenix|transport|Failed to fetch|NetworkError|ERR_/i.test(e));
  check('應用層 Console 錯誤 = 0', real.length === 0, 'actual=' + real.length + (real.length ? ' :: ' + real.slice(0, 2).join(' | ') : ''));
}

let exitCode = 1;
(async () => {
  try {
    await main();
    const failed = results.filter(r => !r.pass);
    console.log('\\n================ 總結 ================');
    console.log(`  斷言總數 : ${results.length}`);
    console.log(`  通過     : ${results.length - failed.length}`);
    console.log(`  失敗     : ${failed.length}`);
    if (failed.length) failed.forEach(f => console.log('   ❌ ' + f.name + ' → ' + String(f.detail || '').slice(0, 160)));
    exitCode = failed.length ? 1 : 0;
  } catch (e) {
    console.error('\\n💥 執行失敗：' + (e && e.message || e));
    exitCode = 2;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { edge && edge.kill(); } catch (e) {}
  }
  console.log(exitCode === 0 ? '\\n✅ chat_safety_shield 行為驗收「全數通過」' : '\\n❌ chat_safety_shield 行為驗收「未通過」');
  process.exit(exitCode);
})();