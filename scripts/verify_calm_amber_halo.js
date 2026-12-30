#!/usr/bin/env node
/* ============================================================================
   scripts/verify_calm_amber_halo.js
   Dating_MVP / CircleMatch — calm_amber_halo.js 行為驗收

   驗收：
     ① 靜態：檔案/語法、index 載入順序、CI 清單/順序、sw v26；
     ② 零 DB/Auth 寫入：plugin 無 sbClient/supabase/insert/update/upload/delete；
     ③ DOM hooks 保留：#likesBadge/#chatUnreadBadge/.msg-dot 文字仍在；
     ④ 一般未讀 = 暖琥珀實心（data-cm-halo=solid），#likesBadge 99+ 也保留文字；
     ⑤ 稀有共鳴 = 月光青＋琥珀金雙環（resonance）；
     ⑥ #vnLikesEntry 不被套用 halo（新配對卡排他）；
     ⑦ 點擊 row 280ms 淡出、未 preventDefault、頁面高度零位移；
     ⑧ prefers-reduced-motion 停止無限呼吸/波紋。

   用法：
     node scripts/verify_calm_amber_halo.js            # 靜態＋真實 DOM（Edge/Chrome）
     node scripts/verify_calm_amber_halo.js --static    # 只做靜態/CI 斷言（CI 友好）
   ========================================================================== */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN = path.join(ROOT, 'calm_amber_halo.js');
const INDEX = path.join(ROOT, 'index.html');
const CI = path.join(ROOT, '.github/workflows/ci_guard.yml');
const SW = path.join(ROOT, 'sw.js');
const RESULTS = [];
const PORT = Number(process.env.CDP_PORT || 9351);
const STATIC_ONLY = process.argv.includes('--static');

function check(name, pass, detail) {
  const d = detail == null ? '' : String(detail);
  const shown = d.length > 240 ? d.slice(0, 100) + ' …(截斷)… ' + d.slice(-80) : d;
  console.log(`  ${pass ? '✅' : '❌'} ${name}${shown ? ' — ' + shown : ''}`);
  RESULTS.push({ name, pass: !!pass, detail: d });
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function includes(hay, needle, name) { check(name, typeof hay === 'string' && hay.indexOf(needle) >= 0, needle.slice(0, 160)); }
function notIncludes(hay, needle, name) { check(name, typeof hay === 'string' && hay.indexOf(needle) < 0, 'absent: ' + needle.slice(0, 160)); }

/* ------------------------------- CDP ------------------------------- */
let ws = null;
let seq = 0;
const pending = new Map();
const pageErrors = [];

function send(method, params) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('JS 例外：' + JSON.stringify(r.exceptionDetails).slice(0, 700));
  return r.result.value;
}
const J = async (expr) => JSON.parse(await evaluate(expr));
async function waitFor(fn, timeout, label) {
  const start = Date.now();
  while (Date.now() - start < (timeout || 10000)) {
    try { if (await fn()) return true; } catch (e) {}
    await sleep(120);
  }
  throw new Error('等待逾時：' + (label || 'condition'));
}

const EDGE = [
  process.env.CHROME, process.env.EDGE,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean).find(p => { try { return fs.existsSync(p); } catch (e) { return false; } })
  || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

/* ---------------------------- 靜態檢查 ---------------------------- */
function testStatic() {
  const plugin = fs.readFileSync(PLUGIN, 'utf8');
  const index = fs.readFileSync(INDEX, 'utf8');
  const ci = fs.readFileSync(CI, 'utf8');
  const sw = fs.readFileSync(SW, 'utf8');

  check('① plugin 存在且非空', plugin.length > 1000, plugin.length + ' bytes');
  check('② 語法可載入（node --check 另在 CI）', /function\s+boot\s*\(/.test(plugin) && /MutationObserver/.test(plugin), 'IIFE/MutationObserver');
  check('③ 三層狀態幾何/雙環/99+ 文案', 
    plugin.includes('#likesBadge') && plugin.includes('#chatUnreadBadge') &&
    plugin.includes('.msg-dot') && plugin.includes('.new-card') &&
    plugin.includes('data-cm-halo="resonance"') && plugin.includes('data-cm-halo="solid"'),
    'CSS/state');
  check('④ 峰終 280ms / 抑制動畫 / reduce', 
    plugin.includes('280ms') && plugin.includes('cm-halo-dissipate') &&
    plugin.includes('prefers-reduced-motion') && plugin.includes('animation: none !important'),
    'peak-end/reduced-motion');
  check('⑤ 保留 textContent/aria-label 且不刪 DOM',
    plugin.includes('aria-label') && plugin.includes('textContent') &&
    plugin.includes('setAttribute') && !plugin.includes('innerHTML ='),
    'no DOM replacement');
  notIncludes(plugin, 'sbClient', '⑥ 零 Supabase client');
  notIncludes(plugin, 'supabase', '⑥ 零 Supabase 字樣');
  notIncludes(plugin, '.insert(', '⑥ 零 insert');
  notIncludes(plugin, '.update(', '⑥ 零 update');
  notIncludes(plugin, '.upload(', '⑥ 零 upload');
  notIncludes(plugin, '.delete(', '⑥ 零 delete');
  notIncludes(plugin, 'preventDefault', '⑥ 零 preventDefault');
  check('⑦ 零 localStorage 寫入',
    !/localStorage\.(setItem|removeItem|clear)/.test(plugin), 'memory-only/DOM-only');

  const clockIdx = index.indexOf('clock_sync.js?v=20261228_1');
  const calmIdx = index.indexOf('calm_amber_halo.js?v=20261228_1');
  check('⑧ index 於 clock_sync 之後載入 plugin',
    clockIdx >= 0 && calmIdx > clockIdx, `clock=${clockIdx} calm=${calmIdx}`);
  check('⑨ CI ①/③/⑤ 清單含 plugin',
    ci.includes('calm_amber_halo.js') && ci.includes('calm_amber_halo.js?v=20261228_1') &&
    ci.includes('node --check calm_amber_halo.js'),
    'CI registration');
  check('⑩ CI/版號/順序/ sw v26',
    ci.includes('calm_amber_halo.js?v=20261228_1') &&
    ci.includes('clock_sync.js?v=20261228_1') &&
    ci.includes("const CACHE = 'circle-match-v26'") &&
    sw.includes("const CACHE = 'circle-match-v26'"),
    'CI/sw');
  check('⑪ patrol 已納入 plugin/順序',
    fs.readFileSync(path.join(ROOT, 'patrol_e2e.py'), 'utf8').includes('calm_amber_halo.js'),
    'patrol_e2e.py');
}

/* ---------------------------- 測試 fixture ---------------------------- */
const FIXTURE = `<!doctype html>
<html lang="zh-TW"><head><meta charset="utf-8">
<style>
  html, body { margin: 0; background: #0b0c10; color: #f8fafc; font: 14px sans-serif; }
  #tabbar { display: flex; gap: 16px; padding: 12px; }
  .tab-dot { position: relative; display: inline-flex; align-items: center; justify-content: center;
    width: 17px; height: 17px; border-radius: 999px; background: #ef4444; color: #fff; font-size: .6rem; }
  #screenChats { padding: 12px; }
  #screenChats h2 { position: relative; margin: 0 0 10px; font-size: 1.1rem; }
  .new-row { display: flex; gap: 8px; margin-bottom: 12px; }
  .new-card { position: relative; width: 95px; height: 130px; border-radius: 14px;
    background: #1e2029; border: 1px solid #2a2d38; }
  .msg-row { display: flex; align-items: center; gap: 12px; padding: 10px 4px;
    border-bottom: 1px solid #2a2d38; }
  .msg-dot { width: 9px; height: 9px; border-radius: 50%; background: #ef4444; }
</style></head>
<body>
  <nav id="tabbar">
    <button id="tabLikes"><span id="likesBadge" class="tab-dot">99+</span></button>
    <button id="tabChats"><span id="chatUnreadBadge" class="tab-dot">3</span></button>
  </nav>
  <main id="screenChats">
    <h2>💬 訊息</h2>
    <div id="newMatchesRow" class="new-row">
      <div class="new-card" data-partner-id="p1"><p>P1</p></div>
      <div class="new-card" data-partner-id="p2"><p>P2</p></div>
      <div id="vnLikesEntry" class="new-card vn-likes-entry"><div class="n">2</div><p>個讚 💎</p></div>
    </div>
    <div id="messagesList">
      <div class="msg-row" data-partner-id="p3"><div class="msg-main">P3</div><div class="msg-dot" title="有未讀訊息"></div></div>
      <div class="msg-row" data-partner-id="p4"><div class="msg-main">P4</div><div class="msg-dot" title="有未讀訊息"></div></div>
    </div>
  </main>
  <script>
    window.currentProfile = { id: 'me', nickname: 'Me', bio: 'I love sourdough baking and ceramics.' };
    window.matchedProfiles = {
      p1: { id: 'p1', nickname: 'P1', bio: 'I love sourdough baking and ceramics too.' },
      p2: { id: 'p2', nickname: 'P2', bio: 'I love coffee and music and hiking.' },
      p3: { id: 'p3', nickname: 'P3', bio: 'I love sourdough baking and ceramics.' },
      p4: { id: 'p4', nickname: 'P4', bio: 'I love coffee and music and hiking.' }
    };
    window.__cmPoolAll = function () {
      return [window.currentProfile].concat(Object.keys(window.matchedProfiles).map(function (k) {
        return window.matchedProfiles[k];
      }));
    };
    window.__cmResonanceTest = {
      scorePair: function (me, u) {
        return (u && (u.id === 'p1' || u.id === 'p3')) ? [{ term: 'sourdough' }] : [];
      }
    };
  </script>
  <script src="calm_amber_halo.js"></script>
</body></html>`;

function startServer() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

/* ------------------------------- main ------------------------------- */
async function main() {
  testStatic();

  if (STATIC_ONLY) {
    const pass = RESULTS.filter(r => r.pass).length;
    console.log(`\n${pass}/${RESULTS.length} GREEN (static)`);
    process.exit(pass === RESULTS.length ? 0 : 1);
  }

  const { server, port } = await startServer();
  const fixturePath = path.join(ROOT, '_calm_fixture.html');
  fs.writeFileSync(fixturePath, FIXTURE, 'utf8');

  let browser = null;
  try {
    if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);
    browser = spawn(EDGE, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--mute-audio', '--no-sandbox', '--disable-dev-shm-usage',
      `--remote-debugging-port=${PORT}`, '--user-data-dir=' + path.join(require('node:os').tmpdir(), 'calm-halo-'),
      'about:blank'
    ], { stdio: 'ignore' });

    let page = null;
    for (let i = 0; i < 80 && !page; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
      } catch (e) {}
      if (!page) await sleep(300);
    }
    if (!page) throw new Error('無法連上 CDP');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WS 失敗')); });
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { resolve: res, reject: rej } = pending.get(m.id); pending.delete(m.id);
        m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        if (d) pageErrors.push((d.exception && d.exception.description) || d.text || 'Runtime exception');
      }
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/_calm_fixture.html?cb=${Date.now()}` });
    await waitFor(() => J('!!(window.__cmCalmHalo && window.__cmCalmHalo.version === "20261228_1")'), 10000, 'plugin boot');
    await sleep(700);

    const d = await J(`(function () {
      function cs(sel, pseudo) { var el = document.querySelector(sel); return el ? getComputedStyle(el, pseudo || null) : null; }
      function halo(sel) { var el = document.querySelector(sel); return el ? el.getAttribute('data-cm-halo') : null; }
      var cb = document.getElementById('chatUnreadBadge');
      var lb = document.getElementById('likesBadge');
      var row3 = document.querySelector('#messagesList .msg-row[data-partner-id="p3"] .msg-dot');
      var row4 = document.querySelector('#messagesList .msg-row[data-partner-id="p4"] .msg-dot');
      var card1 = document.querySelector('#newMatchesRow .new-card[data-partner-id="p1"]');
      var card2 = document.querySelector('#newMatchesRow .new-card[data-partner-id="p2"]');
      var entry = document.getElementById('vnLikesEntry');
      var halo = document.getElementById('chatMessagesHalo');
      return JSON.stringify({
        version: window.__cmCalmHalo && window.__cmCalmHalo.version,
        chatText: cb ? cb.textContent : null,
        likeText: lb ? lb.textContent : null,
        chatHalo: cb ? cb.getAttribute('data-cm-halo') : null,
        chatAria: cb ? cb.getAttribute('aria-label') : null,
        likeHalo: lb ? lb.getAttribute('data-cm-halo') : null,
        likeAria: lb ? lb.getAttribute('aria-label') : null,
        chatFontSize: cs('#chatUnreadBadge') ? cs('#chatUnreadBadge').fontSize : null,
        likeFontSize: cs('#likesBadge') ? cs('#likesBadge').fontSize : null,
        row3: row3 ? row3.getAttribute('data-cm-halo') : null,
        row4: row4 ? row4.getAttribute('data-cm-halo') : null,
        card1: card1 ? card1.getAttribute('data-cm-halo') : null,
        card2: card2 ? card2.getAttribute('data-cm-halo') : null,
        entryHalo: entry ? entry.getAttribute('data-cm-halo') : null,
        haloExists: !!halo,
        haloPosition: halo ? getComputedStyle(halo).position : null,
        screenState: document.getElementById('screenChats').getAttribute('data-cm-halo-state'),
        docHeight: document.documentElement.scrollHeight,
        bodyHeight: document.body.getBoundingClientRect().height
      });
    })()`);

    check('⑫ plugin 載入/版本', d.version === '20261228_1', String(d.version));
    check('⑬ #likesBadge/#chatUnreadBadge 原始文字保留',
      d.chatText === '3' && d.likeText === '99+', JSON.stringify({ chat: d.chatText, like: d.likeText }));
    check('⑭ 徽章視覺隱藏字但 aria-label 保留',
      d.chatFontSize === '0px' && d.likeFontSize === '0px' &&
      /99/.test(d.likeAria || '') && /3/.test(d.chatAria || ''),
      JSON.stringify({ cf: d.chatFontSize, lf: d.likeFontSize, ca: d.chatAria, la: d.likeAria }));
    check('⑮ 一般未讀 = 暖琥珀實心',
      d.likeHalo === 'solid' && d.row4 === 'solid' && d.card2 === 'solid',
      JSON.stringify({ like: d.likeHalo, row4: d.row4, card2: d.card2 }));
    check('⑯ 稀有共鳴 = 月光青＋琥珀金雙環',
      d.chatHalo === 'resonance' && d.row3 === 'resonance' && d.card1 === 'resonance',
      JSON.stringify({ chat: d.chatHalo, row3: d.row3, card1: d.card1 }));
    check('⑰ #vnLikesEntry 不被套用 halo（新配對卡排他）',
      d.entryHalo === null, String(d.entryHalo));
    check('⑱ 訊息標題小環/active 狀態',
      d.haloExists && d.haloPosition === 'absolute' && d.screenState === 'active',
      JSON.stringify({ exists: d.haloExists, pos: d.haloPosition, state: d.screenState }));

    const before = await J(`JSON.stringify({ h: document.documentElement.scrollHeight, b: document.body.getBoundingClientRect().height })`);
    const notPrevented = await J(`(function () {
      var row = document.querySelector('#messagesList .msg-row[data-partner-id="p3"]');
      var ev = new MouseEvent('click', { bubbles: true, cancelable: true });
      return row.dispatchEvent(ev);
    })()`);
    await sleep(80);
    const dissipating = await J(`document.querySelector('#messagesList .msg-row[data-partner-id="p3"]').classList.contains('cm-halo-dissipate')`);
    const during = await J(`JSON.stringify({ h: document.documentElement.scrollHeight, b: document.body.getBoundingClientRect().height })`);
    await sleep(320);
    const settled = await J(`document.querySelector('#messagesList .msg-row[data-partner-id="p3"]').classList.contains('cm-halo-dissipate')`);
    const after = await J(`JSON.stringify({ h: document.documentElement.scrollHeight, b: document.body.getBoundingClientRect().height })`);
    check('⑲ 點擊 row 加 280ms 淡出且未 preventDefault',
      notPrevented === true && dissipating === true && settled === false,
      JSON.stringify({ notPrevented, dissipating, settled }));
    check('⑳ 點擊前後頁面高度零位移',
      before.h === during.h && before.b === during.b && during.h === after.h && during.b === after.b,
      JSON.stringify({ before, during, after }));

    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(200);
    const anim = await evaluate(`getComputedStyle(document.querySelector('.msg-dot[data-cm-halo="solid"]'), '::before').animationName`);
    check('㉑ prefers-reduced-motion 停止無限呼吸',
      String(anim).toLowerCase() === 'none', 'animationName=' + anim);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await sleep(100);

    check('㉒ 頁面錯誤 = 0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } catch (e) {
    check('執行失敗', false, e && e.message || String(e));
  } finally {
    if (browser) { try { browser.kill(); } catch (e) {} }
    if (ws) { try { ws.close(); } catch (e) {} }
    try { fs.unlinkSync(fixturePath); } catch (e) {}
    server.close();
  }

  const pass = RESULTS.filter(r => r.pass).length;
  console.log('\n──────────────────────────────────────────────');
  console.log(`  通過 ${pass} / ${RESULTS.length}`);
  const failed = RESULTS.filter(r => !r.pass);
  if (failed.length) {
    console.log('  未通過：');
    failed.forEach(r => console.log('    ❌ ' + r.name + ' — ' + r.detail));
    process.exit(1);
  }
  console.log('✅ calm_amber_halo 驗收全數通過');
  process.exit(0);
}

main().catch(e => { console.error('FATAL:', e && e.message || e); process.exit(2); });
