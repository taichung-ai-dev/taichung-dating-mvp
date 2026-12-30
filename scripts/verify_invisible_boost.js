#!/usr/bin/env node
/* Static guard for invisible_boost.js (CircleMatch, v20261230_1).
   Run: node scripts/verify_invisible_boost.js --static */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const VERSION = '20261230_1';
const SCRIPT = 'invisible_boost.js?v=' + VERSION;
const failures = [];
const ok = (name) => console.log('  ✅ ' + name);
const bad = (name, detail) => {
  failures.push(name + (detail ? ' — ' + detail : ''));
  console.log('::error::' + name + (detail ? ' — ' + detail : ''));
};

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function must(rel, needle, label) {
  if (!read(rel).includes(needle)) bad(label + ' (' + rel + ')', 'missing ' + JSON.stringify(needle));
  else ok(label);
}

function mustNot(rel, needle, label) {
  if (read(rel).includes(needle)) bad(label + ' (' + rel + ')', 'still contains ' + JSON.stringify(needle));
  else ok(label);
}

function main() {
  const plugin = read('invisible_boost.js');
  const index = read('index.html');

  if (!fs.existsSync(path.join(ROOT, 'invisible_boost.js'))) {
    bad('invisible_boost.js exists');
    process.exit(1);
  }
  ok('invisible_boost.js exists');

  const count = index.split(SCRIPT).length - 1;
  if (count !== 1) bad('index.html loads plugin exactly once', 'found ' + count);
  else ok('index.html loads plugin exactly once with v' + VERSION);
  if (index.indexOf(SCRIPT) > index.indexOf('</body>')) bad('plugin loads before </body>', '');
  else ok('plugin is before </body>');

  const supabase = 'https://kvicwvqjrfygnvqrzhah.supabase.co';
  const links = [
    ['preconnect', supabase, 'crossorigin'],
    ['preconnect', 'https://cdn.tailwindcss.com', 'crossorigin'],
    ['preconnect', 'https://cdn.jsdelivr.net', 'crossorigin'],
    ['dns-prefetch', 'https://api.dicebear.com', '']
  ];
  for (const [rel, href, extra] of links) {
    const needle = '<link rel="' + rel + '" href="' + href + '"' + (extra ? ' ' + extra : '') + '>';
    if (!index.includes(needle)) bad('head ' + rel + ' ' + href, 'missing exact tag');
    else ok('head ' + rel + ' ' + href);
  }
  if (index.includes('<link rel="preconnect" href="https://api.dicebear.com"')) bad('no preconnect for api.dicebear.com', 'dns-prefetch only');
  else ok('api.dicebear.com uses dns-prefetch only');

  must('invisible_boost.js', 'cm_draft_v1', 'namespaced storage key prefix');
  must('invisible_boost.js', 'persisted()', 'storage.persisted() probe');
  must('invisible_boost.js', 'storage.persist()', 'storage.persist() request');
  must('invisible_boost.js', 'pointerdown', 'pointerdown gesture');
  must('invisible_boost.js', 'keydown', 'keydown gesture');
  must('invisible_boost.js', 'touchstart', 'touchstart gesture');
  must('invisible_boost.js', 'visibilitychange', 'visibilitychange save/restore');
  must('invisible_boost.js', 'pagehide', 'pagehide flush');
  must('invisible_boost.js', 'pageshow', 'pageshow restore');
  must('invisible_boost.js', '12288', '12KB field cap');
  must('invisible_boost.js', '350', '350ms debounce');
  must('invisible_boost.js', '#chatInput', 'Dating #chatInput whitelist');
  must('invisible_boost.js', '#pBio', 'Dating #pBio whitelist');
  must('invisible_boost.js', 'try', 'try/catch guard');
  must('invisible_boost.js', 'catch', 'try/catch guard');

  for (const needle of [
    'createElement', 'appendChild', 'insertBefore', 'removeChild', 'replaceChild',
    'innerHTML', 'outerHTML', 'document.write', 'textContent =', '.style',
    'setAttribute(\'style', 'setAttribute("style"', 'supabase', '.insert(', '.update(',
    '.upsert(', '.delete(', '.from(', 'alert(', 'prompt(', 'confirm(', 'fetch(',
    'XMLHttpRequest', 'navigator.share', 'signInWithOAuth', 'signInWithPassword'
  ]) {
    mustNot('invisible_boost.js', needle, 'no forbidden API: ' + needle);
  }

  must('settings_hub.js', 'cm:draft:baseline', 'profile load dispatches baseline event');
  must('settings_hub.js', 'cm:draft:cleared', 'profile save dispatches success-clear event');
  must('index.html', 'cm:draft:cleared', 'chat submit dispatches success-clear event');
  must('index.html', 'input.value=\'\';', 'chat clears input after await insert');
  mustNot('index.html', 'w.classList.add(\'hidden\'); input.value=\'\';\n    await sbClient', 'old clear-before-insert pattern removed');
  must('index.html', 'btn.disabled = true', 'send button is locked during send');
  must('index.html', 'aria-busy', 'send button exposes busy state');

  mustNot('index.html', 'invisible_boost.js?v=20261229_1', 'old plugin version absent');
  mustNot('index.html', 'invisible_boost.js?v=20261228_1', 'old plugin version absent');

  for (const wf of ['.github/workflows/ci_guard.yml', '.github/workflows/ci_and_seo_patrol.yml']) {
    if (!fs.existsSync(path.join(ROOT, wf))) {
      bad('workflow exists: ' + wf, '');
      continue;
    }
    const y = read(wf);
    if (!y.includes('invisible_boost.js')) bad('workflow allowlists plugin: ' + wf, '');
    else ok('workflow allowlists plugin: ' + wf);
    if (!y.includes('invisible_boost.js?v=' + VERSION)) bad('workflow pins plugin version: ' + wf, '');
    else ok('workflow pins plugin version: ' + wf);
  }

  if (failures.length) {
    console.error('\n❌ ' + failures.length + ' invisible_boost static check(s) failed');
    process.exit(1);
  }
  console.log('\n✅ invisible_boost static guard passed (CircleMatch, v' + VERSION + ')');
}

main();