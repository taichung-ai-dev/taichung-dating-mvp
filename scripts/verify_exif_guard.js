#!/usr/bin/env node
/* ============================================================================
   scripts/verify_exif_guard.js
   Dating_MVP — exif_guard.js 行為驗收

   驗收：
     ① 兩個上傳入口（#galleryFileInput / #cmMwFile）在 change capture 階段取證；
     ② JPEG fixture 含 GPS、DateTimeOriginal=2020、Software=Midjourney、
        Make/Model 與另一張不同 Make/Model，驗證 modelMismatch / gpsPresent /
        captureYear / softwareMatched；
     ③ 只存布林/年份/雜湊，不存原始 GPS 座標、原始 Make/Model/Software；
     ④ compressImage（自 index.html 提取的實函式）Canvas 重繪後輸出無 EXIF APP1；
     ⑤ Supabase 寫入 === 0；HEIC/未知格式降級 unknown 不阻塞；
     ⑥ localStorage 上限 200 筆、30 天 TTL 自動淘汰；
     ⑦ index 載入順序與版本。

   用法：
     node scripts/verify_exif_guard.js            # 完整行為驗收（需 Edge/Chrome）
     node scripts/verify_exif_guard.js --static   # 只做靜態/檔案/版本斷言（CI 友好）
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { setTimeout: sleep } = require('timers/promises');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN = path.join(ROOT, 'exif_guard.js');
const INDEX = path.join(ROOT, 'index.html');
const PORT = Number(process.env.CDP_PORT || 9345);
const EDGE = process.env.CHROME ||
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const FIXTURES = {
  A: '/9j/4AAQSkZJRgABAQAAAQABAAD/4QCSRXhpZgAATU0AKgAAAAgABQEPAAIAAAAGAAAASgEQAAIAAAAHAAAAUAExAAIAAAALAAAAWIglAAQAAAABAAAAZJADAAIAAAAUAAAAdgAAAABDYW5vbgBFT1MgUjUAAE1pZGpvdXJuZXkAAAABAAAAAQAAAAMBAgAAAAAAADIwMjA6MDE6MDIgMDM6MDQ6MDUA/9sAQwADAgIDAgIDAwMDBAMDBAUIBQUEBAUKBwcGCAwKDAwLCgsLDQ4SEA0OEQ4LCxAWEBETFBUVFQwPFxgWFBgSFBUU/9sAQwEDBAQFBAUJBQUJFA0LDRQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQU/8AAEQgAEAAQAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/aAAwDAQACEQMRAD8A+X6KKK/os/Dz/9k=',
  B: '/9j/4AAQSkZJRgABAQAAAQABAAD/4QCIRXhpZgAATU0AKgAAAAgABQEPAAIAAAAGAAAASgEQAAIAAAAEWDIwAAExAAIAAAAKAAAAUIglAAQAAAABAAAAWpADAAIAAAAUAAAAbAAAAABOb2tpYQBQaG90b3Nob3AAAAEAAAABAAAAAwECAAAAAAAAMjAyMTowMTowMiAwMzowNDowNQD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD5nooor+hT8cP/2Q==',
  C: '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAuRXhpZgAATU0AKgAAAAgAAgEPAAIAAAABAAAAAAEQAAIAAAABAAAAAAAAAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD5vooor+gD8qP/2Q==',
  D: 'aGVsYmQtaGVpYy1mbGltaXRlZA=='
};

const FIXTURE_HASHES = {};
for (const k of Object.keys(FIXTURES)) {
  FIXTURE_HASHES[k] = crypto.createHash('sha256').update(Buffer.from(FIXTURES[k], 'base64')).digest('hex');
}

const results = [];
let ws = null;
let edge = null;
let server = null;
let seq = 0;
const pending = new Map();

function check(name, pass, detail) {
  const d = detail == null ? '' : String(detail);
  const shown = d.length > 220 ? d.slice(0, 80) + ' …(截斷)… ' + d.slice(-60) : d;
  console.log(`  ${pass ? '✅' : '❌'} ${name}${shown ? ' — ' + shown : ''}`);
  results.push({ name, pass, detail: d });
}
function includes(hay, needle, name) {
  check(name, typeof hay === 'string' && hay.indexOf(needle) >= 0, needle.slice(0, 120));
}
function notIncludes(hay, needle, name) {
  check(name, typeof hay === 'string' && hay.indexOf(needle) < 0, 'absent: ' + needle.slice(0, 120));
}

function send(method, params) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) {
    throw new Error('JS 例外：' + JSON.stringify(r.exceptionDetails).slice(0, 500));
  }
  return r.result.value;
}
async function waitFor(fn, timeout, label) {
  const start = Date.now();
  while (Date.now() - start < (timeout || 10000)) {
    try { if (await fn()) return true; } catch (e) {}
    await sleep(120);
  }
  throw new Error('等待逾時：' + (label || 'condition'));
}

function extractCompressImage() {
  const html = fs.readFileSync(INDEX, 'utf8');
  const start = html.indexOf('function compressImage(file){');
  if (start < 0) throw new Error('index.html 找不到 compressImage 函式');
  let depth = 0;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  throw new Error('compressImage 函式區塊不完整');
}

function jpegExifSegments(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  let off = 2;
  const found = [];
  while (off + 4 <= buf.length) {
    if (buf[off] !== 0xFF) { off++; continue; }
    while (off < buf.length && buf[off] === 0xFF) off++;
    if (off >= buf.length) break;
    const marker = buf[off++];
    if (marker === 0xD8 || marker === 0xD9) continue;
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
    if (off + 2 > buf.length) break;
    const len = buf.readUInt16BE(off);
    if (len < 2) break;
    const start = off + 2;
    const end = off + len;
    if (end > buf.length) break;
    if (marker === 0xE1 && start + 6 <= end &&
        buf[start] === 0x45 && buf[start + 1] === 0x78 && buf[start + 2] === 0x69 &&
        buf[start + 3] === 0x66 && buf[start + 4] === 0 && buf[start + 5] === 0) {
      found.push(start + 6);
    }
    off = end;
    if (marker === 0xDA) break;
  }
  return found.length ? found : null;
}

function startServer() {
  const plugin = fs.readFileSync(PLUGIN, 'utf8');
  const compressSrc = extractCompressImage();
  const fixtures = JSON.stringify(FIXTURES);
  const html = `<!doctype html>
<meta charset="utf-8">
<title>exif_guard verifier</title>
<input id="galleryFileInput" type="file" accept="image/*" multiple>
<input id="cmMwFile" type="file" accept="image/*">
<script>
window.__FIXTURES = ${fixtures};
window.currentUser = { id: 'qa-exif-user', nickname: 'QA EXIF' };
window.__supabaseWrites = [];
</script>
<script>
${compressSrc}
window.compressImage = compressImage;
</script>
<script>
${plugin}
</script>`;
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
}

const PRELUDE = `
(function(){
  window.__supabaseWrites = [];
  var OF = window.fetch;
  window.fetch = function(input, init) {
    try {
      var url = (typeof input === 'string') ? input : ((input && input.url) || '');
      if (url.indexOf('supabase.co') >= 0) {
        window.__supabaseWrites.push(((init && init.method) || (input && input.method) || 'GET').toUpperCase());
      }
    } catch (e) {}
    return OF.apply(this, arguments);
  };
  window.sbClient = {
    from: function() { window.__supabaseWrites.push('sbClient.from'); throw new Error('blocked: no Supabase writes'); },
    storage: { from: function() { window.__supabaseWrites.push('sbClient.storage'); throw new Error('blocked: no Supabase writes'); } }
  };
})();
`;

function b64ToFileExpr() {
  return `(function b64ToFile(b64, name, type) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name, { type: type || 'image/jpeg' });
  })`;
}

async function setFiles(inputId, keys) {
  const expr = `(function() {
    var input = document.getElementById(${JSON.stringify(inputId)});
    if (!input) return -1;
    var dt = new DataTransfer();
    for (var i = 0; i < ${JSON.stringify(keys)}.length; i++) {
      dt.items.add((${b64ToFileExpr()})(window.__FIXTURES[${JSON.stringify(keys)}[i]], ${JSON.stringify(keys)}[i] + '.jpg', 'image/jpeg'));
    }
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.files.length;
  })()`;
  return evaluate(expr);
}

async function snapshot() {
  return JSON.parse(await evaluate(`JSON.stringify({
    list: JSON.parse(localStorage.getItem('cm_exif_evidence_v1') || '[]'),
    summary: window.cbExifGuard.getSummary(),
    writes: window.__supabaseWrites.slice()
  })`));
}

function findEntry(list, sha) {
  for (const e of list) if (e.sha256 === sha) return e;
  return null;
}

async function runFull() {
  console.log('=== exif_guard.js 行為驗收（完整）===');
  if (!fs.existsSync(EDGE)) throw new Error('找不到瀏覽器：' + EDGE);
  if (typeof WebSocket === 'undefined') throw new Error('Node 22+ 需全域 WebSocket');

  const plugin = fs.readFileSync(PLUGIN, 'utf8');
  const index = fs.readFileSync(INDEX, 'utf8');

  /* 靜態 */
  notIncludes(plugin, 'preventDefault', '外掛不呼叫 preventDefault');
  notIncludes(plugin, 'sbClient', '外掛不參考 sbClient');
  notIncludes(plugin, 'supabase', '外掛不提及 Supabase');
  notIncludes(plugin, '.insert(', '外掛不含 Supabase insert');
  notIncludes(plugin, '.update(', '外掛不含 Supabase update');
  notIncludes(plugin, '.upload(', '外掛不含 Supabase upload');
  notIncludes(plugin, 'alert(', '外掛無 alert');
  notIncludes(plugin, 'confirm(', '外掛無 confirm');
  notIncludes(plugin, 'prompt(', '外掛無 prompt');
  includes(plugin, "document.addEventListener('change'", '外掛用 capture change 監聽');
  includes(plugin, 'galleryFileInput', '外掛含 #galleryFileInput');
  includes(plugin, 'cmMwFile', '外掛含 #cmMwFile');
  includes(plugin, 'cm_exif_evidence_v1', '外掛含 localStorage 證據鍵');
  includes(plugin, 'getSummary', '外掛暴露 getSummary');
  includes(plugin, 'gpsPresent', '外掛含 gpsPresent 布林');
  includes(plugin, 'DateTimeOriginal', '外掛含 DateTimeOriginal');
  includes(plugin, 'Midjourney', '外掛含 Midjourney 關鍵字');
  includes(plugin, 'SHA-256', '外掛含 SHA-256');
  includes(index, 'exif_guard.js?v=20261228_1', 'index 載入 exif_guard?v=20261228_1');
  check('index 載入順序：chat_safety_shield < exif_guard < pwa_install',
    index.indexOf('chat_safety_shield.js?v=20261228_2') >= 0 &&
    index.indexOf('exif_guard.js?v=20261228_1') > index.indexOf('chat_safety_shield.js?v=20261228_2') &&
    index.indexOf('exif_guard.js?v=20261228_1') < index.indexOf('pwa_install.js?v=20261224_1'),
    'order=' + [
      index.indexOf('chat_safety_shield.js?v=20261228_2'),
      index.indexOf('exif_guard.js?v=20261228_1'),
      index.indexOf('pwa_install.js?v=20261224_1')
    ].join(' < '));

  await startServer();
  const profileDir = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'exif-guard-'));
  edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, 'about:blank'
  ], { stdio: 'ignore' });

  let page = null;
  for (let i = 0; i < 80 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    } catch (e) {}
    if (!page) await sleep(250);
  }
  if (!page) throw new Error('無法連上 CDP');

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('CDP WebSocket 失敗'));
  });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: PRELUDE });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?t=${Date.now()}` });
  await waitFor(() => evaluate(`!!(window.cbExifGuard && window.compressImage)`), 15000, 'plugin/compress ready');
  await evaluate(`localStorage.clear(); window.__supabaseWrites.length = 0; 'ok'`);

  /* ① 個人相簿：A + B（不同 Make/Model，均有 GPS/AI/修圖） */
  await setFiles('galleryFileInput', ['A', 'B']);
  await waitFor(() => evaluate(`window.cbExifGuard.getSummary().total >= 2`), 10000, 'gallery evidence');

  /* ② 動態牆：C（無 EXIF） */
  await setFiles('cmMwFile', ['C']);
  await waitFor(() => evaluate(`window.cbExifGuard.getSummary().total >= 3`), 10000, 'moments evidence');

  /* ③ HEIC/未知格式降級 unknown，不阻塞 */
  await evaluate(`(function(){
    var input = document.getElementById('cmMwFile');
    var dt = new DataTransfer();
    dt.items.add((${b64ToFileExpr()})(window.__FIXTURES.D, 'fixture.heic', 'image/heic'));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.files.length;
  })()`);
  await waitFor(() => evaluate(`window.cbExifGuard.getSummary().total >= 4`), 10000, 'unknown evidence');

  const snap = await snapshot();
  const list = snap.list || [];
  const a = findEntry(list, FIXTURE_HASHES.A);
  const b = findEntry(list, FIXTURE_HASHES.B);
  const c = findEntry(list, FIXTURE_HASHES.C);
  const d = findEntry(list, FIXTURE_HASHES.D);

  check('evidence 記錄 4 筆（A/B/C/D）', list.length === 4, 'count=' + list.length);
  check('A 記錄 GPS 存在（只布林）', !!a && a.gpsPresent === true, a && JSON.stringify({ gpsPresent: a.gpsPresent, captureYear: a.captureYear }));
  check('A 記錄 2020 年', !!a && a.captureYear === 2020, a && String(a.captureYear));
  check('A 偵測 Midjourney', !!a && a.softwareMatched.indexOf('Midjourney') >= 0, a && JSON.stringify(a.softwareMatched));
  check('A/B 標記 modelMismatch（不同 Make/Model）',
    !!a && !!b && a.modelMismatch === true && b.modelMismatch === true,
    a && b && JSON.stringify({ a: a.modelMismatch, b: b.modelMismatch }));
  check('B 偵測 Photoshop / 2021', !!b && b.softwareMatched.indexOf('Photoshop') >= 0 && b.captureYear === 2021,
    b && JSON.stringify({ software: b.softwareMatched, year: b.captureYear }));
  check('C 無 EXIF / 乾淨 / moments 目標', !!c && c.gpsPresent === false && c.verdict === 'clean' &&
    c.source === 'moments-post' && c.target === 'moments_posts:data-url',
    c && JSON.stringify({ format: c.format, gpsPresent: c.gpsPresent, parseOk: c.parseOk, exifPresent: c.exifPresent, modelMismatch: c.modelMismatch, verdict: c.verdict, target: c.target }));
  check('D 未知格式降級 unknown（不阻塞）', !!d && d.format === 'unknown' && d.verdict === 'unknown',
    d && JSON.stringify({ format: d.format, verdict: d.verdict }));

  check('A sha256 為原始檔案 SHA-256', !!a && a.sha256 === FIXTURE_HASHES.A, 'sha ok');
  check('B sha256 為原始檔案 SHA-256', !!b && b.sha256 === FIXTURE_HASHES.B, 'sha ok');
  check('C sha256 為原始檔案 SHA-256', !!c && c.sha256 === FIXTURE_HASHES.C, 'sha ok');

  /* 禁止原始座標/原始 metadata 儲存 */
  const bannedTop = ['gpsLatitude', 'gpsLongitude', 'latitude', 'longitude', 'gpsLat', 'gpsLon', 'gps', 'software', 'make', 'model', 'exif', 'exifData'];
  let bannedFound = [];
  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    for (const k of bannedTop) {
      if (Object.prototype.hasOwnProperty.call(e, k)) bannedFound.push(k + ':' + (e.sha256 || '?').slice(0, 8));
    }
    if (e.gpsPresent !== undefined && typeof e.gpsPresent !== 'boolean') bannedFound.push('gpsPresent:not-boolean');
  }
  check('未儲存原始 GPS 座標 / Make / Model / Software', bannedFound.length === 0, bannedFound.join(', ') || 'clean');

  check('getSummary 總數=4', snap.summary.total === 4, JSON.stringify(snap.summary.total));
  check('getSummary GPS=2 / 軟體=2 / 模型不一致=2',
    snap.summary.gpsPresent === 2 && snap.summary.softwareMatched === 2 && snap.summary.modelMismatch === 2,
    JSON.stringify({ gps: snap.summary.gpsPresent, sw: snap.summary.softwareMatched, mm: snap.summary.modelMismatch }));
  check('getSummary clean=1 / metadata=2 / unknown=1',
    snap.summary.clean === 1 && snap.summary.metadata === 2 && snap.summary.unknown === 1,
    JSON.stringify({ clean: snap.summary.clean, metadata: snap.summary.metadata, unknown: snap.summary.unknown }));

  const before = await evaluate(`localStorage.getItem('cm_exif_evidence_v1') || ''`);
  await evaluate(`window.cbExifGuard.getSummary(); 'ok'`);
  const after = await evaluate(`localStorage.getItem('cm_exif_evidence_v1') || ''`);
  check('getSummary 唯讀（不改寫 localStorage）', before === after, 'stable');

  check('Supabase 寫入 === 0（evidence 階段）', snap.writes.length === 0, JSON.stringify(snap.writes));

  /* ④ compressImage 實函式：輸出 JPEG 必須無 Exif APP1 */
  const decodeB = JSON.parse(await evaluate(`(function() {
    return new Promise(function(resolve) {
      var img = new Image();
      img.onload = function() { resolve(JSON.stringify({ ok: true, w: img.width, h: img.height })); };
      img.onerror = function() { resolve(JSON.stringify({ ok: false })); };
      img.src = 'data:image/jpeg;base64,' + window.__FIXTURES.B;
    });
  })()`));
  check('fixture B 可由瀏覽器解碼', decodeB.ok === true, JSON.stringify(decodeB));

  const out = JSON.parse(await evaluate(`(async function(){
    var file = (${b64ToFileExpr()})(window.__FIXTURES.B, 'fixture-b.jpg', 'image/jpeg');
    var blob = await compressImage(file);
    var ab = await blob.arrayBuffer();
    var bytes = new Uint8Array(ab);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return JSON.stringify({ b64: btoa(bin), size: bytes.length });
  })()`));
  const outBuf = Buffer.from(out.b64, 'base64');
  const outExif = jpegExifSegments(outBuf);
  check('compressImage 輸出為 JPEG 且非空', outBuf.length > 100 && outBuf[0] === 0xFF && outBuf[1] === 0xD8, 'size=' + outBuf.length);
  check('compressImage 輸出 EXIF APP1 已清空', !outExif, outExif ? 'APP1@' + outExif.join(',') : 'no Exif APP1');
  check('compressImage 階段 Supabase 寫入仍 === 0', (await snapshot()).writes.length === 0, 'writes=0');

  /* ⑤ 上限 200 / 30 天 TTL：舊資料 + 200 筆填充，新輸入應只留 200 且舊資料消失 */
  await evaluate(`(function(){
    var old = {
      v: 1, sha256: 'old-entry-sha', exifHash: null, format: 'jpeg', exifPresent: true,
      gpsPresent: true, captureYear: 2015, isLegacyPhoto: true, softwareMatched: [],
      softwareHash: null, makeModelHash: 'old-model', accountHash: 'qa-exif-user',
      source: 'profile-gallery', target: 'user-photos', size: 1, type: 'image/jpeg',
      capturedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
      duplicate: false, modelMismatch: false, verdict: 'metadata'
    };
    var filler = [];
    for (var i = 0; i < 200; i++) {
      filler.push({
        v: 1, sha256: 'filler-' + i, exifHash: null, format: 'jpeg', exifPresent: false,
        gpsPresent: false, captureYear: null, isLegacyPhoto: false, softwareMatched: [],
        softwareHash: null, makeModelHash: 'same-model', accountHash: 'qa-exif-user',
        source: 'profile-gallery', target: 'user-photos', size: 1, type: 'image/jpeg',
        capturedAt: new Date().toISOString(), duplicate: false, modelMismatch: false, verdict: 'clean'
      });
    }
    localStorage.setItem('cm_exif_evidence_v1', JSON.stringify([old].concat(filler)));
    return 'seeded';
  })()`);
  await setFiles('cmMwFile', ['C']);
  await waitFor(() => evaluate(`(function(){
    var l = JSON.parse(localStorage.getItem('cm_exif_evidence_v1') || '[]');
    return l.length <= 200 && l.every(function(e){ return e.capturedAt && new Date(e.capturedAt).getTime() > Date.now() - 31*24*60*60*1000; });
  })()`), 10000, 'cap/TTL prune');
  const pruned = JSON.parse(await evaluate(`localStorage.getItem('cm_exif_evidence_v1') || '[]'`));
  check('上限 200 筆', pruned.length <= 200, 'count=' + pruned.length);
  check('30 天舊證據被自動淘汰', !pruned.some(e => e.sha256 === 'old-entry-sha'), 'old removed');
  check('新證據仍保留', pruned.some(e => e.sha256 === FIXTURE_HASHES.C), 'C present');

  /* 收尾 */
  const failed = results.filter(r => !r.pass);
  console.log('\\n================ 總結 ================');
  console.log('  斷言總數 : ' + results.length);
  console.log('  通過     : ' + (results.length - failed.length));
  console.log('  失敗     : ' + failed.length);
  if (failed.length) failed.forEach(f => console.log('   ❌ ' + f.name + ' → ' + String(f.detail || '').slice(0, 200)));
  console.log(failed.length ? '\\n❌ exif_guard 行為驗收「未通過」' : '\\n✅ exif_guard 行為驗收「全數通過」');
  return failed.length ? 1 : 0;
}

function runStatic() {
  console.log('=== exif_guard.js 靜態驗收 ===');
  const plugin = fs.readFileSync(PLUGIN, 'utf8');
  const index = fs.readFileSync(INDEX, 'utf8');
  notIncludes(plugin, 'preventDefault', '外掛不呼叫 preventDefault');
  notIncludes(plugin, 'sbClient', '外掛不參考 sbClient');
  notIncludes(plugin, 'supabase', '外掛不提及 Supabase');
  notIncludes(plugin, '.insert(', '外掛不含 Supabase insert');
  notIncludes(plugin, '.update(', '外掛不含 Supabase update');
  notIncludes(plugin, '.upload(', '外掛不含 Supabase upload');
  notIncludes(plugin, 'alert(', '外掛無 alert');
  notIncludes(plugin, 'confirm(', '外掛無 confirm');
  notIncludes(plugin, 'prompt(', '外掛無 prompt');
  includes(plugin, "document.addEventListener('change'", '外掛用 capture change 監聽');
  includes(plugin, 'galleryFileInput', '外掛含 #galleryFileInput');
  includes(plugin, 'cmMwFile', '外掛含 #cmMwFile');
  includes(plugin, 'cm_exif_evidence_v1', '外掛含 localStorage 證據鍵');
  includes(plugin, 'getSummary', '外掛暴露 getSummary');
  includes(plugin, 'gpsPresent', '外掛含 gpsPresent 布林');
  includes(plugin, 'DateTimeOriginal', '外掛含 DateTimeOriginal');
  includes(plugin, 'Midjourney', '外掛含 Midjourney 關鍵字');
  includes(plugin, 'SHA-256', '外掛含 SHA-256');
  includes(index, 'exif_guard.js?v=20261228_1', 'index 載入外掛且版本正確');
  check('index 載入順序：chat_safety_shield < exif_guard < pwa_install',
    index.indexOf('chat_safety_shield.js?v=20261228_2') >= 0 &&
    index.indexOf('exif_guard.js?v=20261228_1') > index.indexOf('chat_safety_shield.js?v=20261228_2') &&
    index.indexOf('exif_guard.js?v=20261228_1') < index.indexOf('pwa_install.js?v=20261224_1'),
    'order=' + [
      index.indexOf('chat_safety_shield.js?v=20261228_2'),
      index.indexOf('exif_guard.js?v=20261228_1'),
      index.indexOf('pwa_install.js?v=20261224_1')
    ].join(' < '));
  const failed = results.filter(r => !r.pass);
  console.log('\\n================ 總結 ================');
  console.log('  斷言總數 : ' + results.length);
  console.log('  通過     : ' + (results.length - failed.length));
  console.log('  失敗     : ' + failed.length);
  if (failed.length) failed.forEach(f => console.log('   ❌ ' + f.name + ' → ' + String(f.detail || '').slice(0, 200)));
  console.log(failed.length ? '\\n❌ exif_guard 靜態驗收「未通過」' : '\\n✅ exif_guard 靜態驗收「全數通過」');
  return failed.length ? 1 : 0;
}

(async () => {
  let code = 1;
  try {
    code = process.argv.includes('--static') ? runStatic() : await runFull();
  } catch (e) {
    console.error('\\n💥 執行失敗：' + (e && e.message || e));
    code = 2;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { edge && edge.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
  process.exit(code);
})();
