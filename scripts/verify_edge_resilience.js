#!/usr/bin/env node
'use strict';

/**
 * Circle Board — edge_resilience.js 靜態 + 純 VM 驗收
 * 覆蓋：URL allowlist 清理、1.5s in-flight、60s read cache、TTL=0 DM、GET-only retry、
 *        Zero DOM/CSS/DB/Auth、index/CI 版本與載入順序。
 * 用法：node scripts/verify_edge_resilience.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const VERSION = '20270101_1';
const SCRIPT = 'edge_resilience.js?v=' + VERSION;
let pass = 0;
let fail = 0;

function check(name, cond, detail) {
  if (cond) {
    pass++;
    console.log('  ✅ ' + name + (detail ? ' — ' + detail : ''));
  } else {
    fail++;
    console.error('  ❌ ' + name + (detail ? ' — ' + detail : ''));
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function loadPlugin(href) {
  const calls = [];
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Promise,
    Map,
    Set,
    URL,
    AbortController,
    window: {
      location: { href: href || 'https://example.test/' },
      history: {
        state: null,
        replaceState(state, unused, next) { calls.push(next); }
      }
    }
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(read('edge_resilience.js'), sandbox);
  return { api: sandbox.window.EdgeResilience, calls, window: sandbox.window };
}

async function testUrlAllowlist() {
  const a = loadPlugin('https://example.test/path?fbclid=1&circle=TECH_AI#top');
  check('URL: ?fbclid=1&circle=TECH_AI#top -> ?circle=TECH_AI#top',
    a.calls[0] === '/path?circle=TECH_AI#top', a.calls[0]);

  const b = loadPlugin('https://example.test/p?fbclid=1&gclid=2&msclkid=3&utm_source=s&utm_medium=m&utm_campaign=c&utm_term=t&utm_content=co&utm_id=i&igshid=x&mc_cid=y&mc_eid=z&access_token=TOKEN&code=CODE&cb_handoff=H&circle=TECH_AI&c=C&post=P&comment=CM&ref=R#hash');
  const expected = '/p?access_token=TOKEN&code=CODE&cb_handoff=H&circle=TECH_AI&c=C&post=P&comment=CM&ref=R#hash';
  check('URL: 保留 code/access_token/cb_handoff/circle/c/post/comment/ref 與 hash', b.calls[0] === expected, b.calls[0]);

  const c = loadPlugin('https://example.test/p?circle=TECH_AI#top');
  c.api.sanitizeTrackingParams();
  check('URL: 無追蹤參數時不改寫網址', c.calls.length === 0, 'calls=' + c.calls.length);
}

async function testInFlight() {
  const { api } = loadPlugin('https://example.test/');
  let writes = 0;
  const fn = async () => {
    writes++;
    await sleep(60);
    return 'ok';
  };
  const ps = [];
  for (let i = 0; i < 10; i++) ps.push(api.withInFlight('k:post', fn, { cooldownMs: 1500 }));
  const results = await Promise.all(ps);
  check('in-flight: 連按 10 次僅 1 個 request', writes === 1, 'writes=' + writes);
  check('in-flight: 10 個呼叫皆拿到同一成功結果', results.length === 10 && results.every(r => r === 'ok'));

  await sleep(1600);
  await api.withInFlight('k:post', fn, { cooldownMs: 1500 });
  check('in-flight: cooldown 1500ms 後可回復', writes === 2, 'writes=' + writes);
}

async function testCache() {
  const { api } = loadPlugin('https://example.test/');
  let reads = 0;
  const fn = async () => { reads++; return { ok: true }; };

  const a = await api.cachedRead('cache:k', fn, 60000);
  const b = await api.cachedRead('cache:k', fn, 60000);
  await api.cachedRead('cache:k', fn, 60000);
  check('cachedRead: 60s 內重複命中記憶體（1 次 request）', reads === 1, 'reads=' + reads);
  check('cachedRead: 同一資料物件被重用', a === b);

  api.clearReadCache();
  await api.cachedRead('cache:k', fn, 60000);
  check('cachedRead: clearReadCache 後重新 fetch', reads === 2, 'reads=' + reads);

  reads = 0;
  await api.cachedRead('dm:k', fn, 0);
  await api.cachedRead('dm:k', fn, 0);
  check('cachedRead TTL=0：私訊不快取（2 次 fetch）', reads === 2, 'reads=' + reads);

  reads = 0;
  await api.cachedRead('inv:k', fn, 60000);
  api.invalidateRead('inv:k');
  await api.cachedRead('inv:k', fn, 60000);
  check('cachedRead: invalidateRead 使對應 key 失效', reads === 2, 'reads=' + reads);
}

async function testRetry() {
  const { api } = loadPlugin('https://example.test/');
  let attempts = 0;
  const flaky = async () => {
    attempts++;
    if (attempts < 3) throw Object.assign(new Error('temporary'), { status: 503 });
    return 'ok';
  };
  const out = await api.withRetry(flaky, { retries: 2, baseMs: 1, factor: 1, maxMs: 5 });
  check('withRetry: 5xx 2 次退避後成功（3 attempts）', out === 'ok' && attempts === 3, 'attempts=' + attempts);

  attempts = 0;
  const bad = async () => {
    attempts++;
    throw Object.assign(new Error('bad'), { status: 400 });
  };
  let threw = false;
  try { await api.withRetry(bad, { retries: 2, baseMs: 1, factor: 1, maxMs: 5 }); }
  catch (e) { threw = e.status === 400; }
  check('withRetry: 4xx 不重試（1 attempt）', threw && attempts === 1, 'attempts=' + attempts);

  attempts = 0;
  const post = async () => { attempts++; throw Object.assign(new Error('network'), { status: 503 }); };
  let postThrew = false;
  try { await api.withRetry(post, { retries: 2, method: 'POST', baseMs: 1, factor: 1, maxMs: 5 }); }
  catch (e) { postThrew = true; }
  check('withRetry: 寫入 POST 不自動重試（1 attempt）', postThrew && attempts === 1, 'attempts=' + attempts);
}

function testStatic() {
  const plugin = read('edge_resilience.js');
  const index = read('index.html');
  const circleCi = read('.github/workflows/ci_guard.yml');
  const patrolCi = read('.github/workflows/ci_and_seo_patrol.yml');
  const datingCi = path.join(ROOT, '..', 'Dating_MVP', '.github/workflows/ci_guard.yml');
  const datingPatrol = path.join(ROOT, '..', 'Dating_MVP', '.github/workflows/ci_and_seo_patrol.yml');
  const datingIndex = path.join(ROOT, '..', 'Dating_MVP', 'index.html');

  check('plugin 存在且版號正確', plugin.includes("VERSION = '" + VERSION + "'"));
  check('plugin 零 DOM API', !/document\.(getElementById|querySelector|createElement|body|head)|innerHTML|outerHTML|createElement|appendChild|insertBefore|removeChild|replaceChild/.test(plugin));
  check('plugin 零 CSS API', !/\.style\s*=|setAttribute\(['"]style|cssText/.test(plugin));
  check('plugin 零 Supabase/DB/Auth/write', !/supabase|\.from\s*\(\s*['"]|\.insert\s*\(|\.update\s*\(|\.upsert\s*\(|signInWithOAuth|signInWithPassword|getSession/.test(plugin));
  check('plugin 零 fetch/XHR/localStorage/alert', !/fetch\s*\(|XMLHttpRequest|localStorage|alert\s*\(|prompt\s*\(|confirm\s*\(/.test(plugin));
  check('plugin 不直接讀寫 location.hash', !plugin.includes('location.hash'));

  check('index 載入 plugin 唯一且版本正確', index.split(SCRIPT).length - 1 === 1);
  check('index 含 referrer meta', index.includes('<meta name="referrer" content="strict-origin-when-cross-origin">'));
  check('index 早於 settings_hub.js 載入', index.indexOf(SCRIPT) >= 0 && index.indexOf(SCRIPT) < index.indexOf('settings_hub.js'));
  check('CI guard 納入 plugin/版本/語法', circleCi.includes(SCRIPT) && circleCi.includes('node --check edge_resilience.js'));
  check('CI patrol 納入 plugin/版本/語法', patrolCi.includes(SCRIPT) && patrolCi.includes('node --check edge_resilience.js'));

  if (fs.existsSync(datingIndex)) {
    const dindex = read(path.join('..', 'Dating_MVP', 'index.html'));
    check('Dating index 載入 plugin/版本/referrrer', dindex.includes(SCRIPT) && dindex.includes('<meta name="referrer" content="strict-origin-when-cross-origin">'));
    check('Dating index 早於 settings_hub.js', dindex.indexOf(SCRIPT) >= 0 && dindex.indexOf(SCRIPT) < dindex.indexOf('settings_hub.js'));
    check('Dating clearUrlParams 改用 allowlist', dindex.includes('EdgeResilience.sanitizeTrackingParams'));
  }
  if (fs.existsSync(datingCi)) {
    const dg = fs.readFileSync(datingCi, 'utf8');
    const dp = fs.readFileSync(datingPatrol, 'utf8');
    check('Dating CI guard 納入 plugin/版本', dg.includes(SCRIPT) && dg.includes('node --check edge_resilience.js'));
    check('Dating CI patrol 納入 plugin/版本', dp.includes(SCRIPT) && dp.includes('node --check edge_resilience.js'));
  }
}

(async () => {
  console.log('=== edge_resilience.js verification ===');
  try {
    await testUrlAllowlist();
    await testInFlight();
    await testCache();
    await testRetry();
    testStatic();
  } catch (e) {
    fail++;
    console.error('  ❌ 例外：', e && e.stack || e);
  }
  console.log(`\n${pass}/${pass + fail} GREEN`);
  process.exit(fail ? 1 : 0);
})();
