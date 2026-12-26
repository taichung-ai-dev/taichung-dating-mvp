#!/usr/bin/env node
/* ============================================================================
   scripts/verify_sensory_context.js
   Circle_Board / Dating_MVP — 12ms haptic + circadian/weekend context engine
   Zero-dependency CDP regression test (Edge/Chrome). No npm install.

   Coverage:
     ① window.cbHaptic exposed; 12 / [14,30,18] delegated correctly
     ② unsupported navigator.vibrate is silent (no error, no throw)
     ③ data-circadian / data-weekend switch across morning/afternoon/evening/night
     ④ capsule main text + deterministic daily spotlight + top placement
     ⑤ filter change / .tapzone / ice capsule = 12ms; poster download / cold
        send/accept = [14,30,18]
     ⑥ only one capsule/style, no duplicate injection
   ============================================================================ */
'use strict';

const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = Number(process.env.CDP_PORT || 9336);
const SITE = process.env.SITE || 'http://127.0.0.1:8765/index.html';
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

const HARNESS = `
(function(){
  window.__errs = [];
  var oe = console.error.bind(console);
  console.error = function(){
    try { window.__errs.push([].slice.call(arguments).map(String).join(' ')); } catch (e) {}
    return oe.apply(console, arguments);
  };
  window.addEventListener('error', function(e){
    try { window.__errs.push('ONERROR: ' + (e.message || '')); } catch (x) {}
  });
  window.addEventListener('unhandledrejection', function(e){
    try { window.__errs.push('REJ: ' + String((e.reason && e.reason.message) || e.reason || '')); } catch (x) {}
  });
  window.alert = function(){};
  window.confirm = function(){ return true; };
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
const J = async (expr) => { const v = await evaluate(expr); return typeof v === 'string' ? JSON.parse(v) : v; };

const results = [];
function check(name, pass, detail) {
  const d = detail == null ? '' : String(detail);
  const shown = d.length > 180 ? d.slice(0, 60) + ' …(截斷)… ' + d.slice(-40) : d;
  results.push({ name, pass, detail: d });
  console.log(`  ${pass ? '✅' : '❌'} ${name}${shown ? ' — ' + shown : ''}`);
}
async function waitFor(fn, timeout = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch (e) {}
    await sleep(120);
  }
  return false;
}

let browser;
async function main() {
  console.log('=== 12ms 機械錶 + 日夜週末生理時鐘 回歸檢測（零依賴 CDP）===');
  console.log('  目標站台 :', SITE);
  console.log('  視窗     :', VW + '×' + VH);
  console.log('  瀏覽器   :', EDGE);
  if (typeof WebSocket === 'undefined') throw new Error('此 Node 沒有全域 WebSocket（需 Node 22+）');
  if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sensorychk-'));
  browser = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, 'about:blank'
  ], { stdio: 'ignore' });

  let page = null;
  for (let i = 0; i < 80 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    } catch (e) {}
    if (!page) await sleep(250);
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
  await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HARNESS });
  await send('Page.navigate', { url: SITE + (SITE.includes('?') ? '&' : '?') + 'sc=' + Date.now() });

  const ready = await waitFor(async () => {
    return J(`!!(window.cbHaptic && document.getElementById('cbSensoryCapsule'))`).catch(() => false);
  }, 5000);
  check('① 外掛載入：window.cbHaptic + #cbSensoryCapsule 存在', ready,
    await J(`({cb:typeof window.cbHaptic, capsule:!!document.getElementById('cbSensoryCapsule'), style:!!document.getElementById('cbSensoryStyle')})`).catch(() => ({})));

  /* ---- context scenarios: local wall-clock components, timezone independent ---- */
  async function scenario(label, y, mo, d, h, mi, expCtx, expWeekend, expMain) {
    await evaluate(`(function(){
      const RealDate = window.__RealDate || Date;
      window.__RealDate = RealDate;
      const fake = new RealDate(${y}, ${mo}, ${d}, ${h}, ${mi}, 0, 0);
      function FakeDate(...args) {
        if (args.length === 0) return new RealDate(fake.getTime());
        return new RealDate(...args);
      }
      FakeDate.prototype = RealDate.prototype;
      FakeDate.now = function(){ return fake.getTime(); };
      window.Date = FakeDate;
      window.cbSensoryRefresh && window.cbSensoryRefresh();
    })()`);
    await sleep(120);
    const s = await J(`(function(){
      const el = document.getElementById('cbSensoryCapsule');
      const r = el ? el.getBoundingClientRect() : null;
      const cs = el ? getComputedStyle(el) : null;
      return {
        circadian: document.documentElement.getAttribute('data-circadian'),
        weekend: document.documentElement.getAttribute('data-weekend'),
        text: el ? el.textContent : '',
        main: el ? (el.querySelector('.cb-sensory-text') || {}).textContent : '',
        top: r ? Math.round(r.top) : null,
        left: r ? Math.round(r.left) : null,
        width: r ? Math.round(r.width) : null,
        height: r ? Math.round(r.height) : null,
        cssHeight: cs ? cs.height : null,
        children: el ? [...el.childNodes].map(n => n.nodeName + ':' + n.textContent.slice(0, 40)) : [],
        position: cs ? cs.position : '',
        capsuleCount: document.querySelectorAll('#cbSensoryCapsule').length
      };
    })()`);
    check('③ ' + label + '：data-circadian=' + expCtx + ' / data-weekend=' + expWeekend,
      s.circadian === expCtx && s.weekend === expWeekend,
      JSON.stringify({ circadian: s.circadian, weekend: s.weekend }));
    check('④ ' + label + '：情境膠囊主文案', s.text.indexOf(expMain) === 0,
      JSON.stringify({ text: s.text.slice(0, 220) }));
    check('④ ' + label + '：單行 28px、唯一子節點、今日靈感 + 版面/唯一性',
      s.text.indexOf('今日靈感：') > 0 && s.children.length === 1 &&
      s.height >= 28 && s.height <= 32 && s.capsuleCount === 1 && s.width > 0 && s.height > 0 && s.top !== null && s.position === 'sticky',
      JSON.stringify({ text: s.text.slice(0, 220), height: s.height, cssHeight: s.cssHeight, children: s.children.length, count: s.capsuleCount, position: s.position }));
  }

  await scenario('週六 21:50 微醺夜色', 2026, 11, 26, 21, 50, 'evening', '1',
    '✨ 週六微醺夜色 · 適合週末夜貓');
  await scenario('週日 23:30 深夜靜謐', 2026, 11, 27, 23, 30, 'night', '1',
    '🌙 深夜星夜 · 給還沒睡的同頻靈魂');
  await scenario('週一 09:15 晨光活力', 2026, 11, 28, 9, 15, 'morning', '0',
    '☀️ 晨光活力 · 適合一日之初探索');
  await scenario('週五 18:30 週末微暖', 2026, 11, 25, 18, 30, 'evening', '1',
    '✨ 週五微醺夜色 · 適合週末夜貓');

  /* restore real clock */
  await evaluate(`(function(){ if (window.__RealDate) window.Date = window.__RealDate; window.cbSensoryRefresh && window.cbSensoryRefresh(); })()`);
  await sleep(100);

  /* ---- haptic stubs ---- */
  await evaluate(`(function(){
    window.__cbVib = null;
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: function(p){ window.__cbVib = p; return true; } });
    return true;
  })()`);

  await evaluate(`(function(){
    var old = document.getElementById('__cbTestTap');
    if (old) old.remove();
    var d = document.createElement('div');
    d.id = '__cbTestTap'; d.className = 'tapzone';
    d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:auto;';
    document.body.appendChild(d);
    var m = document.getElementById('__cbTestModal');
    if (m) m.remove();
    var modal = document.createElement('div');
    modal.id = '__cbTestModal';
    modal.innerHTML = '<button type="button" data-action="send">send</button><button type="button" data-action="accept">accept</button>';
    document.body.appendChild(modal);
    var poster = document.getElementById('cbPosterDownload');
    if (!poster) {
      poster = document.createElement('button');
      poster.id = 'cbPosterDownload'; poster.type = 'button';
      poster.textContent = 'download';
      document.body.appendChild(poster);
    }
    return true;
  })()`);

  await evaluate(`document.getElementById('__cbTestTap').click()`);
  await sleep(80);
  check('⑤ .tapzone / 生活圈層篩選 / 膠囊 = 12ms', (await J('window.__cbVib')) === 12,
    'lastVib=' + JSON.stringify(await J('window.__cbVib')));

  await evaluate(`document.getElementById('cbPosterDownload').click()`);
  await sleep(80);
  check('⑤ 限動海報下載 = [14,30,18]', JSON.stringify(await J('window.__cbVib')) === JSON.stringify([14, 30, 18]),
    'lastVib=' + JSON.stringify(await J('window.__cbVib')));

  await evaluate(`(function(){
    var b = document.createElement('button'); b.className = 'circbtn like'; b.textContent = 'like';
    document.body.appendChild(b); b.click(); return true;
  })()`);
  await sleep(80);
  check('⑤ 卡片喜歡按鈕 = [14,30,18]', JSON.stringify(await J('window.__cbVib')) === JSON.stringify([14, 30, 18]),
    'lastVib=' + JSON.stringify(await J('window.__cbVib')));

  await evaluate(`document.querySelector('#__cbTestModal [data-action="send"]').click()`);
  await sleep(80);
  check('⑤ 破冰招呼送出 = [14,30,18]', JSON.stringify(await J('window.__cbVib')) === JSON.stringify([14, 30, 18]),
    'lastVib=' + JSON.stringify(await J('window.__cbVib')));

  await evaluate(`(function(){
    var sel = document.getElementById('circleSelect');
    if (!sel) { sel = document.createElement('select'); sel.id = 'circleSelect'; document.body.appendChild(sel); }
    sel.value = 'TECH_DEV';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sleep(80);
  check('⑤ 生活圈層篩選 change = 12ms', (await J('window.__cbVib')) === 12,
    'lastVib=' + JSON.stringify(await J('window.__cbVib')));

  await evaluate(`(function(){
    var b = document.createElement('button'); b.className = 'cm-ice-pill'; b.textContent = 'ice';
    document.body.appendChild(b); b.click(); return true;
  })()`);
  await sleep(80);
  check('⑤ 破冰任務膠囊 = 12ms', (await J('window.__cbVib')) === 12,
    'lastVib=' + JSON.stringify(await J('window.__cbVib')));

  /* ---- safe no-vibrate path ---- */
  await evaluate(`(function(){
    window.__cbVib = 'unchanged';
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: undefined });
    return true;
  })()`);
  await evaluate(`document.getElementById('__cbTestTap').click()`);
  await sleep(80);
  const noVib = await J(`({vib: window.__cbVib, errs: window.__errs.slice(-5)})`);
  check('② 無 vibrate 時靜默跳過（無錯誤）',
    noVib.vib === 'unchanged' && noVib.errs.length === 0,
    JSON.stringify(noVib));

  /* ---- direct API sanity ---- */
  await evaluate(`(function(){
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: function(p){ window.__cbVib = p; return true; } });
    return { a: window.cbHaptic(12), b: window.cbHaptic([14,30,18]), c: window.cbHaptic(0), d: window.cbHaptic('bad') };
  })()`);
  const direct = await J(`({a: window.__cbVib, b: window.__cbVib, c: window.cbHaptic(0), d: window.cbHaptic('bad')})`);
  check('① cbHaptic 直接工具：12/雙脈衝有效，0/字串無效',
    (await J('window.cbHaptic(12)') === true) && (await J('window.cbHaptic([14,30,18])') === true) &&
    (await J('window.cbHaptic(0)') === false) && (await J('window.cbHaptic("bad")') === false),
    JSON.stringify(direct));

  /* ---- duplicate / cleanup sanity ---- */
  const dup = await J(`({capsules: document.querySelectorAll('#cbSensoryCapsule').length, styles: document.querySelectorAll('#cbSensoryStyle').length, errors: window.__errs.slice(-8)})`);
  check('⑥ 單一膠囊/單一 style 且無殘留錯誤',
    dup.capsules === 1 && dup.styles === 1 && dup.errors.length === 0,
    JSON.stringify({ capsules: dup.capsules, styles: dup.styles, errors: dup.errors }));

  /* ---- 360×800 / 390×844 首頁真實視口：膠囊 28px、四鈕完整落在 tabbar 上方 ---- */
  async function mobileScenario(w, h, label) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await evaluate(`(function(){
      const RealDate = window.__RealDate || Date;
      window.__RealDate = RealDate;
      const fake = new RealDate(2026, 11, 26, 21, 50, 0);
      function FakeDate(...args) { if (args.length === 0) return new RealDate(fake.getTime()); return new RealDate(...args); }
      FakeDate.prototype = RealDate.prototype;
      FakeDate.now = function(){ return fake.getTime(); };
      window.Date = FakeDate;
      window.cbSensoryRefresh && window.cbSensoryRefresh();
      if (typeof window.switchSection === 'function') window.switchSection('swipe');
      var g = document.getElementById('guestView'); if (g) g.classList.add('hidden');
      var t = document.getElementById('tabbar'); if (t) t.classList.remove('hidden');
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      var u = { id:'qa_mobile_01', nickname:'QA 深夜', home_circle:'NIGHT_OWL', bio:'測試卡片',
        photo_gallery:['data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160"><rect width="120" height="160" fill="#1d2b3a"/><text x="60" y="80" font-size="20" fill="#fff" text-anchor="middle">QA</text></svg>')] };
      swipeDeck = [u]; swipeIndex = 0; carouselIndex = 0;
      if (typeof window.renderSwipeCard === 'function') window.renderSwipeCard();
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      return true;
    })()`);
    await sleep(900);
    const d = await J(`(function(){
      const rect = sel => { const el=document.querySelector(sel); if(!el) return null; const r=el.getBoundingClientRect(); return {x:+r.x.toFixed(1),y:+r.y.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1),top:+r.top.toFixed(1),bottom:+r.bottom.toFixed(1)}; };
      const cap=document.querySelector('.cb-sensory-capsule');
      const card=document.querySelector('#swipeCard');
      const row=document.querySelector('#screenSwipe .act-row');
      const tab=document.querySelector('#tabbar');
      const exps=card ? [...card.querySelectorAll('.expand-btn')] : [];
      const buttons=row ? [...row.querySelectorAll('.vn-btn,.circbtn')].map(b=>{const r=b.getBoundingClientRect(); return {cls:b.className, text:b.textContent.trim(), top:+r.top.toFixed(1), bottom:+r.bottom.toFixed(1), h:+r.height.toFixed(1)};}) : [];
      const cs=cap ? getComputedStyle(cap) : null;
      return {
        inner:{w:innerWidth,h:innerHeight},
        capsule: cap ? {rect:rect('.cb-sensory-capsule'), cssHeight:cs.height, text:cap.textContent.trim(), children:cap.childNodes.length} : null,
        card: rect('#swipeCard'),
        actRow: rect('#screenSwipe .act-row'),
        tabbar: rect('#tabbar'),
        buttons,
        expandCount: exps.length,
        errors: window.__errs.slice(-5)
      };
    })()`);
    const fail = [];
    if (!d.capsule) fail.push('no capsule');
    else {
      const ch = Number(String(d.capsule.cssHeight).replace('px',''));
      if (!(ch >= 28 && ch <= 32)) fail.push('capsule height ' + ch + ' not 28–32');
      if (d.capsule.children !== 1) fail.push('capsule childNodes ' + d.capsule.children);
      if (d.capsule.text.indexOf('今日靈感：') < 0) fail.push('capsule missing spotlight');
    }
    if (!d.card) fail.push('no #swipeCard');
    if (!d.actRow) fail.push('no .act-row');
    if (!d.tabbar || d.tabbar.w === 0) fail.push('tabbar not visible');
    if (d.buttons.length !== 4) fail.push('expected 4 act buttons, got ' + d.buttons.length);
    if (d.tabbar && d.tabbar.top > 0) {
      for (const b of d.buttons) if (!(b.bottom < d.tabbar.top - 8)) fail.push('button clipped/overlap: ' + b.cls + ' bottom ' + b.bottom + ' tabbarTop ' + d.tabbar.top);
    }
    if (d.card && d.actRow && d.card.bottom > d.actRow.top) fail.push('card overlaps act row');
    if (d.expandCount !== 1) fail.push('expand-btn count ' + d.expandCount);
    if (d.errors.length) fail.push('page errors: ' + d.errors.join(' | '));
    check('⑦ ' + label + '（' + w + '×' + h + '）：膠囊 28px／4 鈕／8px gap／單一 ↑', fail.length === 0,
      JSON.stringify({ capsule: d.capsule && {height:d.capsule.cssHeight, text:d.capsule.text.slice(0,80)}, card:d.card, actRow:d.actRow, tabbar:d.tabbar, buttons:d.buttons, expandCount:d.expandCount, errors:d.errors }));
  }

  await mobileScenario(360, 800, '360×800 夜間');
  await mobileScenario(390, 844, '390×844 夜間');

  const failed = results.filter(r => !r.pass);
  console.log('\\n=== sensory_context verification ===');
  console.log(`TOTAL ${results.length - failed.length}/${results.length} PASS`);
  if (failed.length) {
    console.log('FAILED:');
    failed.forEach(f => console.log('  ❌ ' + f.name + ' — ' + f.detail));
  }
  try { ws.close(); } catch (e) {}
  try { browser.kill('SIGTERM'); } catch (e) {}
  process.exit(failed.length ? 1 : 0);
}

main().catch(e => {
  console.error('FATAL', e && e.stack || e);
  try { if (browser) browser.kill('SIGTERM'); } catch (x) {}
  process.exit(1);
});