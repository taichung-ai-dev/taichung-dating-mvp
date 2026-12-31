#!/usr/bin/env node
/* ============================================================================
   scripts/verify_resonance_rate_guard.js
   Dating_MVP / CircleMatch — 第 64／67 講 + 第 63 講前置的靜態/純 VM 回歸

   覆蓋：
     1 vnext 卡片第 4 切片使用 communication || communication_style
     2 TF-IDF 稀有詞高亮、通用詞不誤亮、最多 2 枚
     3 communication 欄位（非 communication_style）可進共鳴
     4 每秒 5 連點同一對象：Supabase 寫入僅 1 次（in-flight 鎖）
     5 模擬 HTTP Date 偏差 300 秒：cmNow() 自動校正
     6 sw v27 / CI / index 載入順序（v27、new plugins、cold<rate<chat、sensory<clock）

   用法：node scripts/verify_resonance_rate_guard.js
   全過 exit 0；任何斷言失敗 exit 1。
   ========================================================================== */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const results = [];
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function check(name, pass, detail) {
  results.push({ name, pass: !!pass, detail: detail == null ? '' : String(detail) });
  console.log(`  ${pass ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function makeSandbox(extra) {
  const el = {
    setAttribute() {}, appendChild() {},
    classList: { add() {}, remove() {}, contains: () => false },
    style: {}
  };
  const sandbox = Object.assign({
    console, setTimeout, clearTimeout, Date, Math, Map, Set, Promise, Intl,
    document: {
      readyState: 'complete',
      createElement() { return Object.assign({}, el); },
      getElementById() { return null; },
      querySelectorAll() { return []; },
      head: { appendChild() {} },
      body: { appendChild() {} },
      addEventListener() {},
      hidden: false
    },
    addEventListener() {},
    fetch: () => Promise.resolve({ ok: false, status: 500, headers: { get: () => null } })
  }, extra || {});
  sandbox.window = sandbox;
  return sandbox;
}

function load(source, sandbox) {
  vm.runInNewContext(source, sandbox);
  return sandbox.window;
}

async function testStatic() {
  const vnext = fs.readFileSync(path.join(ROOT, 'vnext_v2.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const ci = fs.readFileSync(path.join(ROOT, '.github/workflows/ci_guard.yml'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

  check('1 vnext 第 4 切片 communication fallback',
    vnext.includes('u.communication || u.communication_style') &&
    vnext.indexOf('u.communication || u.communication_style') > vnext.indexOf('if (u.smoking)'),
    'vnext_v2.js');

  check('2 index/CI 載入順序與版本',
    index.includes('resonance_rate_guard.js?v=20261228_1') &&
    index.includes('clock_sync.js?v=20261228_1') &&
    index.indexOf('cold_start_icebreaker.js?v=20261229_2') < index.indexOf('resonance_rate_guard.js?v=20261228_1') &&
    index.indexOf('resonance_rate_guard.js?v=20261228_1') < index.indexOf('chat_safety_shield.js?v=20261228_2') &&
    index.indexOf('sensory_context.js?v=20261227_1') < index.indexOf('clock_sync.js?v=20261228_1') &&
    sw.includes("const CACHE = 'circle-match-v27'") &&
    ci.includes('circle-match-v27') &&
    ci.includes('resonance_rate_guard.js?v=20261228_1') &&
    ci.includes('clock_sync.js?v=20261228_1'),
    'sw.js/CI/index');

  const plugin = fs.readFileSync(path.join(ROOT, 'resonance_rate_guard.js'), 'utf8');
  const clock = fs.readFileSync(path.join(ROOT, 'clock_sync.js'), 'utf8');
  check('3 plugin/clock 語法可載入',
    plugin.includes('function scorePair') && clock.includes('window.cmNow'),
    'VM load');
}

async function testTfIdf() {
  const plugin = fs.readFileSync(path.join(ROOT, 'resonance_rate_guard.js'), 'utf8');
  const sandbox = makeSandbox();
  const win = load(plugin, sandbox);
  const T = win.__cmResonanceTest;
  assert(T && typeof T.scorePair === 'function', 'missing __cmResonanceTest.scorePair');

  const me = { id: 'me', bio: 'I love sourdough baking and ceramics, and I like hiking.' };
  const cand = {
    id: 'c1', bio: 'I love sourdough baking and ceramics too.',
    pets: 'cat', fitness: 'running', drinking: 'wine', smoking: 'no',
    communication: 'direct', love_style: 'words', dating_expect: 'long term'
  };
  const pool = [
    me, cand,
    { id: 'g1', bio: 'I love coffee and music and hiking.' },
    { id: 'g2', bio: 'I love coffee and music and hiking.' },
    { id: 'g3', bio: 'I love coffee and music and hiking.' },
    { id: 'g4', bio: 'I love coffee and music and hiking.' },
    { id: 'g5', bio: 'I love coffee and music and hiking.' }
  ];
  const rare = T.scorePair(me, cand, pool);
  const terms = rare.map(t => t.term);
  check('4 TF-IDF 稀有詞命中且最多 2',
    rare.length > 0 && rare.length <= 2 && terms.includes('sourdough') && terms.includes('baking'),
    JSON.stringify(terms));

  const generic = T.scorePair(me, pool[2], pool);
  check('5 通用詞不誤亮（coffee/music）',
    generic.length === 0,
    JSON.stringify(generic));

  const commMe = { id: 'm2', bio: 'x', communication: 'direct' };
  const commCand = { id: 'c2', bio: 'y', communication: 'direct' };
  const commPool = [commMe, commCand,
    { id: 'g1', bio: 'coffee music' }, { id: 'g2', bio: 'coffee music' },
    { id: 'g3', bio: 'coffee music' }, { id: 'g4', bio: 'coffee music' },
    { id: 'g5', bio: 'coffee music' }
  ];
  const comm = T.scorePair(commMe, commCand, commPool);
  check('6 communication 欄位接入（非 communication_style）',
    comm.some(t => t.term === 'direct'),
    JSON.stringify(comm.map(t => t.term)));
}

async function testRateLimit() {
  const plugin = fs.readFileSync(path.join(ROOT, 'resonance_rate_guard.js'), 'utf8');
  const sandbox = makeSandbox();
  let writes = 0;
  sandbox.likeCard = async function () {
    writes++;
    await new Promise(r => setTimeout(r, 80));
  };
  const win = load(plugin, sandbox);
  win.__cmCurrentUid = 'u1';
  win.__cmRateTest.reset();

  const ps = [];
  for (let i = 0; i < 6; i++) ps.push(win.likeCard());
  await Promise.all(ps);

  check('7 每秒 5 連點同一對象 → 寫入 1 次',
    writes === 1,
    'writes=' + writes + ' stats=' + JSON.stringify(win.__cmRateTest.stats()));

  win.__cmRateTest.reset();
  await win.likeCard();
  await sleep(1700);
  const ps2 = [];
  for (let i = 0; i < 2; i++) ps2.push(win.likeCard());
  await Promise.all(ps2);
  check('8 冷卻結束後可回復（非永久阻斷）',
    writes === 3,
    'writes=' + writes);
}

async function testClock() {
  const clock = fs.readFileSync(path.join(ROOT, 'clock_sync.js'), 'utf8');
  const offsetMs = 300000;
  const sandbox = makeSandbox({
    fetch(url, opts) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: k => String(k).toLowerCase() === 'date' ? new Date(Date.now() + offsetMs).toUTCString() : null }
      });
    }
  });
  const win = load(clock, sandbox);
  await sleep(250); /* boot() 已啟動一次 sync，等它完成，避免 __cmClockSyncing 為 true */
  const ok = await win.__cmClockTest.sync();
  assert(ok, 'clock sync returned false');
  const offset = win.__cmClockOffsetMs;
  check('9 HTTP Date +300s 自動校正',
    ok && Math.abs(offset - offsetMs) < 5000,
    'offset=' + offset + 'ms (expect ~' + offsetMs + ')');
  check('10 cmNow() 使用校準時間',
    Math.abs(win.cmNow().getTime() - Date.now() - offset) < 5000,
    'delta=' + (win.cmNow().getTime() - Date.now()));
}

(async () => {
  console.log('=== resonance_rate_guard / clock_sync verification ===');
  try {
    await testStatic();
    await testTfIdf();
    await testRateLimit();
    await testClock();
  } catch (e) {
    console.error('  ❌ 例外：', e && e.stack || e);
    process.exit(1);
  }
  const failed = results.filter(r => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} GREEN`);
  process.exit(failed.length ? 1 : 0);
})();
