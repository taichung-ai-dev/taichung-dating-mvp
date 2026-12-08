#!/usr/bin/env node
/* ============================================================================
   chat_guard.mjs —【舊版 6 項檢測；新標準請跑 scripts/verify_chatroom_stability.js】
   ----------------------------------------------------------------------------
   ⚠️ 本檔為 2026-12-07 的 6 項版本，保留僅為回溯比對用。
   ★ 目前正式的回歸檢測（8 項）已移至：scripts/verify_chatroom_stability.js
     新增 ⑦ 未讀紅點（進房讀取後 100% 消失）與 ⑧ 已讀回執（已讀／已傳送 ✓），
     且其 private_messages stub 改為「可變狀態」，PATCH 會真的改寫 is_read，
     因此能驗證紅點消失與氣泡狀態翻轉。請以新腳本為準。

   本檔的 6 項斷言（仍可獨立執行、仍會全過）：
     ① 開啟 A → 標題列 name / avatar src / 圈層徽章 100% 吻合 A
     ② 開啟 B → 三者全數切換且「不等於 A」
     ③ A→B→A→B 來回 3 輪（共 18 個欄位斷言）全部吻合
     ④ 開房連續觀察 5 秒：#roomAvatar.src 與 #roomName 變動次數「嚴格 = 0」
     ⑤ 房間內觸發 forceSync（__cmForceSyncNow）→ 不得被踢出聊天室、標題不得變
     ⑥ 期間 Console 錯誤數 = 0（排除 realtime/網路噪音，並列出原始清單）

   用法：
     node chat_guard.mjs                     # 測遠端線上站
     SITE=http://127.0.0.1:8899/index.html node chat_guard.mjs   # 測本機
     EDGE="C:/.../msedge.exe" node chat_guard.mjs
   ========================================================================== */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.CDP_PORT || 9333);
const SITE = process.env.SITE || 'https://taichung-ai-dev.github.io/taichung-dating-mvp/';

/* 瀏覽器自動偵測（Windows 本機 Edge ↔ Linux CI Chrome 皆可） */
const EDGE = [
  process.env.CHROME, process.env.EDGE,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean).find(p => { try { return fs.existsSync(p); } catch (e) { return false; } })
  || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

/* 免網路的唯一頭像（data: URL 必定載入成功，讓「破圖兜底」不會干擾本檢測） */
function tinyAv(ch, color) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48">'
    + '<rect width="48" height="48" fill="' + color + '"/>'
    + '<text x="12" y="34" font-size="26" font-family="sans-serif" fill="#fff">' + ch + '</text></svg>');
}

const A_ID = 'id-aimashi', B_ID = 'id-maya';
const A = { id: A_ID, nickname: '愛瑪仕',   avatar_url: tinyAv('A', '#ff5887'), home_circle: 'BAR_DINING', free_meet_quota: 3, photo_gallery: [] };
const B = { id: B_ID, nickname: 'Maya 🌙', avatar_url: tinyAv('B', '#7c3aed'), home_circle: 'NIGHT_OWL',  free_meet_quota: 3, photo_gallery: [] };
const ME_AVATAR = tinyAv('M', '#0ea5e9');
const A_PILL = '餐飲調酒夜生活職人';
const B_PILL = '深夜微光大夜班族';

/* ------------------------- 注入頁面的測試沙盤 ------------------------- */
const HARNESS = `
(function(){
  window.__errs=[];
  var oe=console.error.bind(console);
  console.error=function(){ try{window.__errs.push([].slice.call(arguments).map(String).join(' '));}catch(e){} return oe.apply(console,arguments); };
  window.addEventListener('error',function(e){ try{window.__errs.push('ONERROR: '+(e.message||'')+' @'+(e.filename||''));}catch(x){} });
  window.addEventListener('unhandledrejection',function(e){ try{window.__errs.push('UNHANDLED_REJECTION: '+String((e.reason&&e.reason.message)||e.reason||''));}catch(x){} });
  window.alert=function(){};
  window.confirm=function(){ return true; };

  var UID='qa-user-0001';
  var P = {
    '${A_ID}': ${JSON.stringify(A)},
    '${B_ID}': ${JSON.stringify(B)}
  };
  var ME = { id:UID, nickname:'QA_Tester', avatar_url:'${ME_AVATAR}',
             home_circle:'TECH_DEV', free_meet_quota:3, photo_gallery:[], gender:'男', looking_for:'女生' };

  try{ localStorage.clear(); }catch(e){}
  try{
    localStorage.setItem('sb-kvicwvqjrfygnvqrzhah-auth-token', JSON.stringify({
      access_token:'qa.token.x', token_type:'bearer', expires_in:3600, expires_at:4102444800,
      refresh_token:'qa-r', user:{ id:UID, email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }
    }));
  }catch(e){}

  var OF=window.fetch;
  function R(b,st){ return new Response(JSON.stringify(b),{ status:st||200, headers:{'Content-Type':'application/json'} }); }
  window.fetch=function(input,init){
    var url='', method='GET';
    try{
      url=(typeof input==='string')?input:((input&&input.url)||'');
      method=((init&&init.method)||(input&&input.method)||'GET').toUpperCase();

      if(url.indexOf('/auth/v1/user')>-1) return Promise.resolve(R({ id:UID, email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }));

      if(url.indexOf('/rest/v1/users_profile')>-1 && method==='GET'){
        var m=url.match(/id=eq\\.([^&]+)/);
        if(m){ var k=decodeURIComponent(m[1]); if(P[k]) return Promise.resolve(R(P[k])); }
        if(url.indexOf('id=in.')>-1) return Promise.resolve(R(Object.keys(P).map(function(x){ return P[x]; })));
        return Promise.resolve(R([ME]));   /* ★ 必須回「陣列」（loadSwipeDeck 會 .filter()） */
      }

      if(url.indexOf('/rest/v1/matches_and_meets')>-1){
        if(method!=='GET') return Promise.resolve(R({ match_id:'match-1' },201));
        if(/user_a=eq\\./.test(url) && /user_b=eq\\./.test(url))
          return Promise.resolve(R({ match_id:'match-1', user_a:'x', user_b:'y' }));
        return Promise.resolve(R([
          { match_id:'match-1', user_a:UID,   user_b:'${A_ID}' },
          { match_id:'match-2', user_a:'${B_ID}', user_b:UID }
        ]));
      }

      if(url.indexOf('/rest/v1/private_messages')>-1){
        if(method!=='GET') return Promise.resolve(R({},201));
        return Promise.resolve(R([{ message_id:'p1', match_id:'match-1', sender_id:'${A_ID}',
                                    content:'嗨，這是測試訊息', created_at:'2026-12-07T10:00:00Z' }]));
      }

      if(url.indexOf('/rest/v1/')>-1 && method!=='GET') return Promise.resolve(R({},201));
      /* ★ 其餘未 stub 的 REST GET 一律回空陣列，避免落到真實網路產生假錯誤 */
      if(url.indexOf('/rest/v1/')>-1 && method==='GET') return Promise.resolve(R([]));
    }catch(e){}
    return OF.apply(this,arguments);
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

let edge;
async function main() {
  console.log('=== 聊天室回歸檢測（零依賴 CDP）===');
  console.log('  目標站台 :', SITE);
  console.log('  瀏覽器   :', EDGE);

  if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatguard-'));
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
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = e => rej(new Error('WS 連線失敗')); });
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
  await send('Page.navigate', { url: SITE + (SITE.includes('?') ? '&' : '?') + 'cg=' + Date.now() });
  await sleep(8000);

  // 確保 currentUser / currentProfile 就緒（測試替身）
  await evaluate(`(function(){
    try{ currentUser={ id:'qa-user-0001', email:'qa@test.local', user_metadata:{ full_name:'QA_Tester' } }; }catch(e){}
    try{ currentProfile={ id:'qa-user-0001', nickname:'QA_Tester', home_circle:'TECH_DEV',
          avatar_url:'https://cdn.example.com/avatar-ME.png', free_meet_quota:3, photo_gallery:[] }; }catch(e){}
    return 'ok';
  })()`);
  const ready = await evaluate(`(function(){
    return JSON.stringify({
      hasOpen: typeof window.openChatRoom==='function',
      hasSet:  typeof window.__cmSetRoomPartner==='function',
      hasSync: typeof window.__cmForceSyncNow==='function',
      hasClear:typeof window.__cmClearRoomPartner==='function',
      dom: !!document.getElementById('roomName') && !!document.getElementById('roomAvatar')
    });
  })()`);
  console.log('  環境檢查 :', ready);
  const env = JSON.parse(ready);
  if (!env.hasOpen || !env.hasSet || !env.hasSync || !env.dom) {
    throw new Error('前置條件不足（openChatRoom / setRoomPartner / 標題列 DOM 缺失）');
  }

  /* ---- ① 開啟 A ---- */
  console.log('\n[①] 開啟 A（愛瑪仕）');
  await openRoom(A);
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

  return results;
}

let exitCode = 1;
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
console.log(exitCode === 0 ? '\n✅ 聊天室回歸檢測「全數通過」' : '\n❌ 聊天室回歸檢測「未通過」');
process.exit(exitCode);
