#!/usr/bin/env node
/* ============================================================================
   scripts/verify_cold_start_icebreaker.js
   Dating_MVP / CircleMatch — 冷啟動防空 + 雙向點頭開聊 + 圈層破冰卡
   ----------------------------------------------------------------------------
   零外部依賴：Node 內建（vm / fs / child_process）＋ 最小 DOM/Supabase 模擬。
   用法：
     node scripts/verify_cold_start_icebreaker.js
   全過 exit 0；任何斷言失敗 exit 1。

   覆蓋：
     A. static：index 掛載版號、外掛 36 圈×3 句、SQL 私密位址/RLS/RPC/降級碼
     B. pure：CIRCLE_ICEBREAKERS 完整、same/cross 破冰句
     C. pending -> 直接聊天：A 發起後不再卡住，B 直接入室、無彈窗、可自由發送
          D. respond：respond_chat_opt_in 把 pending -> matched
          E. ice：輸入框上方 3 顆膠囊可填入、可換一組、可關閉
          F. empty：#vnEmptyGuidance 動態出現同城/跨城/全部三道備援
          G. list：#messagesList 依 partner_id 去重、無 pending 輔助列、新配對卡保留
          H. sameCity / crossCity fallback
============================================================================ */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN = path.join(ROOT, 'cold_start_icebreaker.js');
const INDEX = path.join(ROOT, 'index.html');
const CI = path.join(ROOT, '.github/workflows/ci_guard.yml');
const SQL = process.env.COLD_SQL || 'C:/AI_Workspace/Founder_Memoir/sql/20261224_chat_opt_ins.sql';

const errors = [];
function ok(cond, msg) {
  if (cond) { console.log('  ✅ ' + msg); return; }
  errors.push(msg);
  console.log('  ❌ ' + msg);
}
function assert(cond, msg) { ok(cond, msg); }
function includes(hay, needle, msg) {
  ok(typeof hay === 'string' && hay.includes(needle), msg);
}
function notIncludes(hay, needle, msg) {
  ok(typeof hay === 'string' && hay.indexOf(needle) < 0, msg);
}

/* ------------------------------------------------------------------ */
/* 最小 DOM                                                          */
/* ------------------------------------------------------------------ */
const allEls = [];
const docListeners = {};

function matches(el, sel) {
  if (!sel) return false;
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
  const m = sel.match(/^\[data-([a-zA-Z0-9_-]+)(?:=["']([^"']*)["'])?\]$/);
  if (m) {
    if (m[2] == null) return el.dataset[m[1]] != null;
    return el.dataset[m[1]] === m[2];
  }
  if (sel.includes(' ')) {
    const parts = sel.split(' ').filter(Boolean);
    let node = el;
    for (let i = parts.length - 1; i >= 0; i--) {
      node = closestMatch(node, parts[i]);
      if (!node) return false;
    }
    return true;
  }
  return false;
}
function closestMatch(el, sel) {
  let n = el;
  while (n) {
    if (matches(n, sel)) return n;
    n = n.parentNode;
  }
  return null;
}

class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.dataset = {};
    this.attrs = {};
    this.value = '';
    this.textContent = '';
    this.id = '';
    this._classes = new Set();
    this._listeners = {};
    this._innerHTML = '';
  }
  get classList() {
    const self = this;
    return {
      add: (...cs) => cs.forEach((c) => self._classes.add(c)),
      remove: (...cs) => cs.forEach((c) => self._classes.delete(c)),
      contains: (c) => self._classes.has(c),
      toggle: (c, force) => {
        const on = force == null ? !self._classes.has(c) : !!force;
        if (on) self._classes.add(c); else self._classes.delete(c);
        return on;
      }
    };
  }
  appendChild(c) {
    if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c);
    c.parentNode = this;
    this.children.push(c);
    return c;
  }
  insertBefore(c, ref) {
    if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c);
    c.parentNode = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i >= 0) this.children.splice(i, 0, c);
    else this.children.push(c);
    return c;
  }
  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
      this.parentNode = null;
    }
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  click() {
    (this._listeners.click || []).forEach((fn) => fn({ target: this, currentTarget: this, key: '' }));
    if (this.onclick) this.onclick({ target: this, currentTarget: this, key: '' });
  }
  focus() { document.activeElement = this; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => {
      for (const c of n.children) {
        if (matches(c, sel)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  closest(sel) { return closestMatch(this, sel); }
  contains(node) {
    let n = node;
    while (n) { if (n === this) return true; n = n.parentNode; }
    return false;
  }
  set innerHTML(v) {
    this._innerHTML = String(v == null ? '' : v);
    this.textContent = this._innerHTML.replace(/<[^>]+>/g, '');
    this.children = [];
    if (this.id === 'cmIceBar') {
              const re = /<button\b([^>]*)>([\s\S]*?)<\/button>/g;
              const wrap = this._innerHTML.match(/<div class="cm-ice-left">([\s\S]*?)<\/div>/);
              const left = new El('div');
              left.classList.add('cm-ice-left');
              this.appendChild(left);
              const source = wrap ? wrap[1] : this._innerHTML;
              let m;
              while ((m = re.exec(source))) {
                const attrs = m[1] || '';
                const b = new El('button');
                b.textContent = m[2];
                const ice = attrs.match(/data-ice="(\d)"/);
                if (ice) b.dataset.ice = ice[1];
                const action = attrs.match(/data-ice-action="([^"]+)"/);
                if (action) b.dataset['ice-action'] = action[1];
                if (/cm-ice-pill/.test(attrs)) b.classList.add('cm-ice-pill');
                left.appendChild(b);
              }
              if (wrap) {
                const rest = this._innerHTML.slice(this._innerHTML.indexOf('</div>') + 6);
                const re2 = /<button\b([^>]*)>([\s\S]*?)<\/button>/g;
                let m2;
                while ((m2 = re2.exec(rest))) {
                  const attrs = m2[1] || '';
                  const b = new El('button');
                  b.textContent = m2[2];
                  const action = attrs.match(/data-ice-action="([^"]+)"/);
                  if (action) b.dataset['ice-action'] = action[1];
                  if (/cm-ice-refresh|cm-ice-close/.test(attrs)) b.classList.add(attrs.indexOf('cm-ice-refresh') >= 0 ? 'cm-ice-refresh' : 'cm-ice-close');
                  this.appendChild(b);
                }
              }
            } else if (this.id === 'vnEmptyGuidance' || this.id === 'swipeCard' || this.id === 'vnEmptyCard') {
      const re = /<button[^>]*data-cold="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g;
      let m;
      while ((m = re.exec(this._innerHTML))) {
        const b = new El('button');
        b.dataset.cold = m[1];
        b.textContent = m[2];
        if (/disabled/.test(m[0])) b.disabled = true;
        this.appendChild(b);
      }
    }
  }
  get innerHTML() { return this._innerHTML; }
}

const document = {
  readyState: 'complete',
  activeElement: null,
  body: new El('body'),
  head: new El('head'),
  documentElement: new El('html'),
  all: allEls,
  createElement(tag) { const e = new El(tag); allEls.push(e); return e; },
  getElementById(id) {
    const walk = (n) => {
      if (n.id === id) return n;
      for (const c of n.children) {
        const r = walk(c);
        if (r) return r;
      }
      return null;
    };
    return walk(this.body) || allEls.find((e) => e.id === id) || null;
  },
  querySelector(sel) {
    if (sel === '#vnFilter .vn-chip.on') return null;
    if (sel === '#newMatchesRow .new-card') return null;
    if (sel === '.vn-avs img:last-child') return null;
    return this.getElementById(sel.replace(/^#/, '')) || null;
  },
  querySelectorAll() { return []; },
  addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); }
};

class MutationObserver {
  observe() {}
  disconnect() {}
}
const localStorage = (() => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
  };
})();

/* ------------------------------------------------------------------ */
/* Supabase 模擬                                                      */
/* ------------------------------------------------------------------ */
function makeDb(state) {
  function makeChain(table) {
    const filters = [];
    let limit = null;
    const obj = {
      select() { return obj; },
      eq(col, val) { filters.push([col, 'eq', val]); return obj; },
      neq(col, val) { filters.push([col, 'neq', val]); return obj; },
      in(col, vals) { filters.push([col, 'in', vals]); return obj; },
      or(expr) { filters.push(['or', expr]); return obj; },
      limit(n) { limit = n; return obj; },
      maybeSingle() { return Promise.resolve(result(table, filters, limit, true)); },
      single() { return Promise.resolve(result(table, filters, limit, false)); },
      then(resolve, reject) { return Promise.resolve(result(table, filters, limit, false)).then(resolve, reject); }
    };
    return obj;
  }

  function result(table, filters, limit, maybe) {
    if (table === 'matches_and_meets') {
      const ids = [];
      filters.forEach(([col, op, val]) => {
        if (col === 'user_a' || col === 'user_b') ids.push(val);
        if (col === 'or') {
          const expr = val || op;
          const re = /user_[ab]\.eq\.([^,)\s]+)/g;
          let m;
          while ((m = re.exec(String(expr)))) ids.push(m[1]);
        }
      });
      if (!ids.length) return { data: [], error: null };
      const rows = state.matches.filter((m) => ids.includes(m.user_a) || ids.includes(m.user_b));
      return { data: maybe ? rows.slice(0, 1) : rows, error: null };
    }
    if (table === 'chat_opt_ins') {
      if (state.missingChatTable) return { data: null, error: { code: '42P01', message: 'relation "chat_opt_ins" does not exist' } };
      const rows = state.chatRows.filter((r) => {
        return filters.every(([col, op, val]) => {
          if (op === 'eq') return r[col] === val;
          if (op === 'neq') return r[col] !== val;
          if (op === 'in') return val.includes(r[col]);
          return true;
        });
      });
      if (filters.some(([c]) => c === 'match_id')) {
        const one = rows.find((r) => r.match_id === filters.find(([c]) => c === 'match_id')[2]);
        return { data: maybe ? one || null : rows, error: null };
      }
      return { data: maybe ? rows.slice(0, 1) : rows, error: null };
    }
    if (table === 'user_blocks') {
      const rows = state.blocks.filter((b) => b.owner_id === (filters.find(([c]) => c === 'owner_id') || [])[2]);
      return { data: rows, error: null };
    }
    if (table === 'users_profile') {
      let rows = state.profiles.filter((p) => p.id !== state.currentUser.id);
      filters.forEach(([col, op, val]) => {
        if (col === 'id' && op === 'neq') rows = rows.filter((p) => p.id !== val);
        if (col === 'city' && op === 'eq') rows = rows.filter((p) => p.city === val);
        if (col === 'home_circle' && op === 'neq') rows = rows.filter((p) => p.home_circle !== val);
        if (col === 'home_circle' && op === 'eq') rows = rows.filter((p) => p.home_circle === val);
      });
      return { data: rows.slice(0, limit || 120), error: null };
    }
    return { data: [], error: null };
  }

  return {
    from(table) { return makeChain(table); },
    rpc(name, args) {
      if (name === 'request_chat_opt_in') {
        const existing = state.chatRows.find((r) => r.match_id === args.p_match_id && r.status === 'pending');
        if (existing) return Promise.resolve({ data: existing, error: null });
        const row = {
          id: 'opt-' + state.chatRows.length,
          match_id: args.p_match_id,
          user_a: state.currentUser.id === state.matches.find((m) => m.match_id === args.p_match_id).user_a
            ? state.matches.find((m) => m.match_id === args.p_match_id).user_a
            : state.matches.find((m) => m.match_id === args.p_match_id).user_b,
          user_b: state.currentUser.id === state.matches.find((m) => m.match_id === args.p_match_id).user_a
            ? state.matches.find((m) => m.match_id === args.p_match_id).user_b
            : state.matches.find((m) => m.match_id === args.p_match_id).user_a,
          initiator_id: state.currentUser.id,
          status: 'pending',
          first_message: args.p_message,
          reply_message: null,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString()
        };
        state.chatRows.push(row);
        return Promise.resolve({ data: row, error: null });
      }
      if (name === 'respond_chat_opt_in') {
        const row = state.chatRows.find((r) => r.match_id === args.p_match_id);
        if (!row) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'not found' } });
        if (row.status === 'pending' && row.initiator_id !== state.currentUser.id) {
          row.status = 'matched';
          row.reply_message = args.p_reply || '';
        }
        return Promise.resolve({ data: row, error: null });
      }
      return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'function not found' } });
    }
  };
}

/* ------------------------------------------------------------------ */
/* 載入 plugin 到最小沙箱                                            */
/* ------------------------------------------------------------------ */
function makeSandbox(opts) {
  opts = opts || {};
  /* 每個沙箱獨立 DOM / localStorage，避免跨 test 殘留元素 */
  allEls.length = 0;
  document.body = new El('body');
  document.head = new El('head');
  document.documentElement = new El('html');
  document.activeElement = null;
  localStorage.clear();
  const state = opts.state || {
    currentUser: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中', avatar_url: '' },
    profile: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中', avatar_url: '' },
    matches: [
      { match_id: 'match-1', user_a: 'u-a', user_b: 'u-b' }
    ],
    chatRows: [],
    blocks: [],
    profiles: [
      { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中', avatar_url: '' },
      { id: 'u-b', nickname: 'B', home_circle: 'NIGHT_OWL', city: '台中', avatar_url: '' }
    ],
    missingChatTable: false,
    ...(opts.state || {})
  };
  state.currentUser = state.currentUser || { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' };
  state.profile = state.profile || state.currentUser;

  const ctx = {
    console,
    setTimeout,
    clearTimeout,
    Map,
    Set,
    Promise,
    Date,
    JSON,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Error,
    document,
    localStorage,
    MutationObserver,
    window: null,
    currentUser: state.currentUser,
    currentProfile: state.profile,
    matchedIds: new Set(['u-b']),
    matchedProfiles: {
      'u-a': state.profiles.find((p) => p.id === 'u-a'),
      'u-b': state.profiles.find((p) => p.id === 'u-b')
    },
    swipeDeck: [],
    swipeIndex: 0,
    carouselIndex: 0,
    activeMatchId: null,
    roomPartnerId: null,
    sbClient: makeDb(state),
    photosOf(u) { return (u && u.photos) || []; },
    avatarOf(u) { return (u && u.avatar_url) || 'https://api.dicebear.com/7.x/notionists/svg?seed=User'; },
    circleLabel(c) { return c || '圈友'; },
    openChatRoom: opts.openChatRoom || (async () => { state.openCalls = (state.openCalls || 0) + 1; }),
    sendMessage: opts.sendMessage || (async () => { state.sendCalls = (state.sendCalls || 0) + 1; }),
    renderChatList: opts.renderChatList || (async () => {}),
    loadSwipeDeck: opts.loadSwipeDeck || (async () => {}),
    renderSwipeCard: opts.renderSwipeCard || (() => {}),
    toast: opts.toast || (() => {})
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(PLUGIN, 'utf8'), ctx, { filename: PLUGIN });
  return { ctx, state };
}

/* ------------------------------------------------------------------ */
/* 測試                                                               */
/* ------------------------------------------------------------------ */
function testStatic() {
  console.log('\n[A] static');
  const plugin = fs.readFileSync(PLUGIN, 'utf8');
  const index = fs.readFileSync(INDEX, 'utf8');
  const ci = fs.readFileSync(CI, 'utf8');
  const sqlExists = fs.existsSync(SQL);
  const sql = sqlExists ? fs.readFileSync(SQL, 'utf8') : '';

  includes(index, 'cold_start_icebreaker.js?v=20261228_3', 'index 載入外掛且版號 20261228_3');
  includes(index, 'vnext_v2.js?v=20261227_2', 'index 載入 vnext_v2 20261227_2');
  includes(index, 'resonance_rate_guard.js?v=20261228_1', 'index 載入 TF-IDF/令牌桶外掛 20261228_1');
  includes(index, 'clock_sync.js?v=20261228_1', 'index 載入 HTTP Date 校時外掛 20261228_1');
  includes(index, 'chat_safety_shield.js?v=20261228_2', 'index 載入聊天安全護盾 20261228_2');
  includes(index, 'geo_distance.js?v=20261227_3', 'index 載入 geo_distance 20261227_3');
  includes(index, 'pwa_install.js?v=20261224_1', 'index 仍載入 pwa_install');
  includes(index, 'sensory_context.js?v=20261227_1', 'index 載入感官/時鐘外掛且版號 20261227_1');
  includes(index, 'exif_guard.js?v=20261228_1', 'index 載入 exif_guard 20261228_1');
  ok(index.indexOf('chat_safety_shield.js?v=20261228_2') < index.indexOf('exif_guard.js?v=20261228_1'), 'exif_guard 載於護盾之後');
  ok(index.indexOf('exif_guard.js?v=20261228_1') < index.indexOf('pwa_install.js?v=20261224_1'), 'exif_guard 載於 pwa_install 之前');
  ok(index.indexOf('cold_start_icebreaker.js?v=20261228_3') > index.indexOf('vnext_v2.js?v=20261227_2'), '掛載位置在 vnext 之後');
  ok(index.indexOf('resonance_rate_guard.js?v=20261228_1') > index.indexOf('cold_start_icebreaker.js?v=20261228_3'), '令牌桶外掛載於 cold 之後');
  ok(index.indexOf('chat_safety_shield.js?v=20261228_2') > index.indexOf('resonance_rate_guard.js?v=20261228_1'), '聊天護盾載於令牌桶之後');
  ok(index.indexOf('cold_start_icebreaker.js?v=20261228_3') < index.indexOf('pwa_install.js?v=20261224_1'), '掛載位置在 pwa_install 之前');
  ok(index.indexOf('sensory_context.js?v=20261227_1') > index.indexOf('meetup_pulse_realtime.js?v=20261228_2'), '掛載位置在 meetup 之後');
  ok(index.indexOf('clock_sync.js?v=20261228_1') > index.indexOf('sensory_context.js?v=20261227_1'), 'clock_sync 載於 sensory_context 之後');
  notIncludes(index, '已滑完所有候選', 'index 無舊空卡文案');
  notIncludes(index, 'onclick="loadSwipeDeck()"', 'index 無舊重新載入 onclick');
  includes(index, 'Array.from(new Set(Array.from(matchedIds)', 'renderChatList 依 partner_id 去重');
  includes(plugin, 'iceBarDismissedFor', '靈感膠囊可關閉');

  includes(plugin, 'CIRCLE_ICEBREAKERS', '外掛含 CIRCLE_ICEBREAKERS');
    includes(plugin, 'warmAvatar', '外掛含暖色首字 fallback');
    includes(plugin, 'cm-ice-refresh', '外掛含「換一組」控制');
        includes(plugin, 'cm-ice-close', '外掛含「關閉」控制');
        includes(plugin, 'cm-ice-left', '外掛含左側膠囊內層容器');
        includes(plugin, 'flex:1 1 auto;min-width:0;overflow-x:auto', '左側容器可橫向滑動且不壓縮');
        includes(plugin, 'flex-shrink:0', '右側按鈕固定寬度');
        includes(plugin, '42P01', '42P01 降級偵測');
    includes(plugin, 'PGRST205', 'PGRST205 降級偵測');
    includes(plugin, 'request_chat_opt_in', 'request_chat_opt_in RPC');
    includes(plugin, 'respond_chat_opt_in', 'respond_chat_opt_in RPC');
    notIncludes(plugin, 'api.dicebear', '外掛不使用 DiceBear');
    notIncludes(index, 'api.dicebear', 'index 不使用 DiceBear');
  includes(plugin, '✨ 暫時滑完這一輪的同頻夥伴了', '新主標題');
  includes(plugin, '別擔心，我們幫你從「同城相近氣質」到「全台同頻生活圈」繼續尋找有緣人', '新副標題');
  includes(plugin, '🌐 探索全部生活圈', '按鈕1 新文案');
  includes(plugin, '🏙️ 看看同城市的其他生活圈', '按鈕2 新文案');
  includes(plugin, '🧭 尋找其他城市的同頻夥伴', '按鈕3 新文案');
  includes(plugin, '🔄 重新整理推薦名單', '次要重新整理連結');
  includes(plugin, '💡 還沒設定生活圈或城市嗎？點此設定，推薦會更懂你', '溫暖設定膠囊');
  includes(plugin, "card.dataset.cmEmpty = '1'", '空卡標記');
  includes(plugin, 'openEmptySettings', '缺設定時開啟設定面板');
  notIncludes(plugin, '已滑完所有候選', '外掛無舊空卡文案');
  notIncludes(plugin, '（清 f.circle）', '外掛無舊 f.circle 按鈕');
  notIncludes(plugin, '（同 city 不同圈層）', '外掛無舊 city 變數按鈕');
  notIncludes(plugin, '（同 home_circle 其他城市）', '外掛無舊 home_circle 變數按鈕');
  notIncludes(plugin, '🔄 重新載入', '外掛無舊重新載入按鈕');

  // 36 圈 × 3 句（只解析外掛內的 object 區塊）
  const start = plugin.indexOf('var CIRCLE_ICEBREAKERS = {');
  const end = plugin.indexOf('\n  };', start);
  const block = plugin.slice(start, end + 5);
  const keys = [...block.matchAll(/"([A-Z0-9_]+)":\s*\[/g)].map((m) => m[1]);
  assert(keys.length === 36, 'CIRCLE_ICEBREAKERS 有 36 圈（實測 ' + keys.length + '）');
  assert(new Set(keys).size === 36, '36 圈 key 唯一');
  for (const k of keys) {
    const re = new RegExp('"' + k + '":\\s*\\[([\\s\\S]*?)\\n    \\],');
    const m = block.match(re);
    assert(m && (m[1].match(/"/g) || []).length === 6, '圈 ' + k + ' 剛好 3 句');
  }

  includes(ci, 'cold_start_icebreaker.js', 'CI 檔案清單含外掛');
  includes(ci, 'cold_start_icebreaker.js?v=20261228_3', 'CI 含外掛版號');
  includes(ci, 'resonance_rate_guard.js?v=20261228_1', 'CI 含令牌桶外掛版號');
  includes(ci, 'clock_sync.js?v=20261228_1', 'CI 含 HTTP Date 校時外掛版號');
  includes(ci, 'sensory_context.js', 'CI 檔案清單含感官/時鐘外掛');
  includes(ci, 'sensory_context.js?v=20261227_1', 'CI 含感官/時鐘外掛版號 20261227_1');
  includes(ci, 'circle-match-v25', 'CI 含 sw v25');
  includes(ci, 'exif_guard.js', 'CI 檔案清單含 exif_guard');
  includes(ci, 'exif_guard.js?v=20261228_1', 'CI 含 exif_guard 版號');
  includes(ci, '⑰ exif_guard', 'CI 含 exif_guard ⑰ 防呆');
  includes(ci, 'node scripts/verify_exif_guard.js --static', 'CI 執行 exif_guard static 驗收');
    includes(ci, '⑮ 夜間情境膠囊 28–32px', 'CI 含 28px 膠囊/卡片高度檢查');
  includes(ci, '⑭ 空牌堆單一居中卡', 'CI 含空牌堆靜態檢查');
  includes(ci, '🔄 重新整理推薦名單', 'CI 含新重新整理文案');
  includes(ci, 'ng cold_start_icebreaker.js \'🔄 重新載入\'', 'CI 禁止舊重新載入');
  includes(ci, 'ng index.html \'已滑完所有候選\'', 'CI 禁止舊 index 空卡');
  includes(ci, 'verify_cold_start_icebreaker.js', 'CI 含新驗證腳本');
    includes(ci, 'cold_start_icebreaker.js?v=20261228_3', 'CI 含冷啟動版號 20261228_3');
    includes(ci, 'chat_safety_shield.js?v=20261228_2', 'CI 含護盾版號 20261228_2');
    includes(ci, 'var CHAT_FOG_ENABLED = false', 'CI 含霧關閉旗標');
    includes(ci, 'cm-ice-left', 'CI 含冰條內層容器');
    includes(ci, 'node --check', 'CI 保留 node --check');

  if (sqlExists) {
    includes(sql, 'create table if not exists public.chat_opt_ins', 'SQL 建 chat_opt_ins');
    includes(sql, 'enable row level security', 'SQL 啟用 RLS');
    includes(sql, 'chat_opt_ins_select_pair', 'SQL 配對讀取政策');
    includes(sql, 'request_chat_opt_in', 'SQL request RPC');
    includes(sql, 'respond_chat_opt_in', 'SQL respond RPC');
    includes(sql, '42P01', 'SQL/降級碼參考');
    includes(sql, 'insert into public.private_messages', 'SQL accept 時寫入聊天');
  } else {
    console.log('  ⏭ SQL 私密檔案不在 CI 工作區（outside repo）— 略過內容斷言');
  }
  ok(!fs.existsSync(path.join(ROOT, '20261224_chat_opt_ins.sql')), 'SQL 未放入 Dating_MVP 公開倉庫');

  // git 追蹤/狀態不得包含 SQL 或私密資料
  let tracked = '';
  let status = '';
  try {
    tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
    status = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  } catch (e) { /* 不是 git repo：略過 */ }
  if (tracked) {
    ok(!tracked.split(/\r?\n/).some((f) => f.includes('Founder_Memoir/sql') || f.includes('20261224_chat_opt_ins.sql')), 'git 未追蹤 SQL 檔');
    ok(!status.split(/\r?\n/).some((f) => f.includes('Founder_Memoir/sql') || f.includes('20261224_chat_opt_ins.sql')), 'git status 未出現 SQL 檔');
  }
}

function testPure() {
  console.log('\n[B] pure / icebreakers');
  const { ctx } = makeSandbox();
  const T = ctx.__cmColdStartTest;
  assert(T, 'plugin boot 並暴露測試 hook');
  assert(T.version === '20261228_3', '版本號 20261228_3');
  const keys = Object.keys(T.CIRCLE_ICEBREAKERS);
  assert(keys.length === 36, '36 圈 key');
  assert(keys.every((k) => T.CIRCLE_ICEBREAKERS[k].length === 3), '每圈 3 句');
  assert(T.pickIcebreakers('FOOD_COFFEE', 'FOOD_COFFEE').length === 3, '同圈取同圈 3 句');
  assert(T.pickIcebreakers('FOOD_COFFEE', 'NIGHT_OWL').length === 3, '跨圈仍 3 句');
  const cross = T.pickIcebreakers('FOOD_COFFEE', 'NIGHT_OWL');
  assert(cross[0].includes('FOOD_COFFEE') && cross[0].includes('NIGHT_OWL'), '跨圈破冰含雙方圈層');
}

function testPendingAndRespond() {
  console.log('\n[C] pending -> direct chat');
  const state = {
    currentUser: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    profile: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    matches: [{ match_id: 'match-1', user_a: 'u-a', user_b: 'u-b' }],
    chatRows: [{
      id: 'opt-1', match_id: 'match-1', user_a: 'u-a', user_b: 'u-b',
      initiator_id: 'u-a', status: 'pending', first_message: '嗨，想約個咖啡',
      reply_message: null, created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3600e3).toISOString()
    }],
    blocks: [], profiles: [
      { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
      { id: 'u-b', nickname: 'B', home_circle: 'NIGHT_OWL', city: '台中' }
    ]
  };
  const { ctx } = makeSandbox({ state });
  const T = ctx.__cmColdStartTest;
  assert(T, 'pending 沙箱 hook');

  return Promise.resolve()
    .then(async () => {
      ctx.activeMatchId = 'match-1';
      ctx.roomPartnerId = 'u-b';
      ctx.swipeDeck = [];

      // A 仍是 pending 發起方：也不彈窗，直接開房與自由送訊
      await ctx.openChatRoom('u-b', 'B');
      assert((state.openCalls || 0) === 1, 'pending 匹配仍直接開聊舊入口');
      assert(!(document.getElementById('cmColdModal') && document.getElementById('cmColdModal').classList.contains('on')), 'pending 不再顯示破冰彈窗');

      await ctx.sendMessage();
      assert((state.sendCalls || 0) === 1, 'A 發起 pending 也可自由送出（1 次）');

      // 切換 B：接收方同樣直接開/送，不卡在等點頭
      ctx.currentUser = { id: 'u-b', nickname: 'B', home_circle: 'NIGHT_OWL', city: '台中' };
      ctx.currentProfile = ctx.currentUser;
      state.currentUser = ctx.currentUser;
      state.profile = ctx.currentProfile;
      await ctx.sendMessage();
      assert((state.sendCalls || 0) === 2, 'B 接收 pending 也可自由送出（2 次）');
      assert(!(document.getElementById('cmColdModal') && document.getElementById('cmColdModal').classList.contains('on')), '接收方也不彈窗');

      // 保留舊 RPC 的 paired 行為測試（不影響新前端鎖）
      const r = await T.respondOptIn('match-1', '好的，七點');
      assert(r && r.row && r.row.status === 'matched', 'respond_chat_opt_in 轉 matched');
      assert(state.chatRows[0].status === 'matched', '狀態已在模擬 DB 更新 matched');

      await ctx.sendMessage();
      assert((state.sendCalls || 0) === 3, 'matched 後 sendMessage 仍放行舊入口（3 次）');
    })
    .catch((e) => errors.push('pending/respond 例外：' + e.message));
}

function testDegrade() {
  console.log('\n[D] degrade');
  const state = {
    currentUser: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    profile: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    matches: [{ match_id: 'match-1', user_a: 'u-a', user_b: 'u-b' }],
    chatRows: [],
    blocks: [],
    missingChatTable: true,
    profiles: [
      { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
      { id: 'u-b', nickname: 'B', home_circle: 'NIGHT_OWL', city: '台中' }
    ]
  };
  const { ctx } = makeSandbox({ state });
  const T = ctx.__cmColdStartTest;
  assert(T, 'degrade 沙箱 hook');
  ctx.activeMatchId = 'match-1';
  ctx.roomPartnerId = 'u-b';
  return T.getOpenState('u-b')
    .then(async (st) => {
      assert(st && st.missing === true, '42P01 被偵測為 missing');
      return T.isDegraded();
    })
    .then((degraded) => {
      assert(degraded === false, '尚未呼叫 openChatRoom 前未降級');
      return ctx.openChatRoom('u-b', 'B');
    })
    .then(() => {
      assert((state.openCalls || 0) === 1, '降級時呼叫舊 openChatRoom');
      assert(T.isDegraded() === true, '遠端 42P01 自動安全降級');
      assert(String(T.degradeReason()).includes('42P01') || T.degradeReason() !== '', '記錄降級原因');
    })
    .catch((e) => errors.push('degrade 例外：' + e.message));
}

function testIce() {
  console.log('\n[E] ice capsules');
  const state = {
    currentUser: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    profile: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    matches: [], chatRows: [], blocks: [],
    profiles: [
      { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
      { id: 'u-b', nickname: 'B', home_circle: 'NIGHT_OWL', city: '台中' }
    ]
  };
  const { ctx } = makeSandbox({ state });
  const T = ctx.__cmColdStartTest;
  assert(T, 'ice 沙箱 hook');
  const input = document.createElement('input');
  input.id = 'chatInput';
  const room = document.createElement('div');
  room.id = 'screenChatRoom';
  const host = document.createElement('div');
  host.className = 'chat-input-row';
  host.appendChild(input);
  document.body.appendChild(host);
  ctx.roomPartnerId = 'u-b';
  ctx.matchedProfiles['u-b'] = state.profiles.find((p) => p.id === 'u-b');
  ctx.matchedIds.add('u-b');
  T.refreshIceBar();
    const bar = document.getElementById('cmIceBar');
    assert(bar, '輸入框上出現 #cmIceBar');
    const pills = bar ? bar.querySelectorAll('.cm-ice-pill') : [];
    assert(pills.length === 3, '顯示 3 顆破冰靈感膠囊');
        assert(bar && bar.querySelector('.cm-ice-left'), '3 顆膠囊被包入 .cm-ice-left 內層容器');
            const left = bar ? bar.querySelector('.cm-ice-left') : null;
            const pillsInLeft = left ? left.querySelectorAll('.cm-ice-pill') : [];
            assert(pillsInLeft.length === 3, '內層容器內正好 3 顆膠囊（不含右側按鈕）；實際 ' + pillsInLeft.length);
            assert(left && !left.contains(bar.querySelector('[data-ice-action="shuffle"]')), '「✨ 換一組」在左側容器外（右側固定）');
            assert(left && !left.contains(bar.querySelector('[data-ice-action="close"]')), '「✕」在左側容器外（右側固定）');
            assert(bar && bar.querySelector('[data-ice-action="shuffle"]'), '存在「換一組」控制');
            assert(bar && bar.querySelector('[data-ice-action="close"]'), '存在「關閉」控制');
    if (pills[0]) {
      const expected = T.pickIcebreakers('FOOD_COFFEE', 'NIGHT_OWL')[0];
      pills[0].click();
      assert(input.value === expected, '點擊膠囊只填入輸入框');
      assert(document.activeElement === input, '點擊後聚焦 input');
    }
    assert((state.sendCalls || 0) === 0, '膠囊點擊不自動送出');
    if (bar) {
      bar.querySelector('[data-ice-action="shuffle"]').click();
          assert(bar.dataset.cmShuffle === '1', '換一組會重新洗牌');
          assert(bar.querySelectorAll('.cm-ice-pill').length === 3, '換一組後仍 3 顆膠囊');
          bar.querySelector('[data-ice-action="close"]').click();
          assert(bar.parentNode === null, '關閉後移除靈感膠囊');
    }
  }

function testEmptyGuidance() {
  console.log('\n[F] empty guidance');
  const state = {
    currentUser: { id: 'u-a', nickname: 'A', home_circle: '', city: '' },
    profile: { id: 'u-a', nickname: 'A', home_circle: '', city: '' },
    matches: [], chatRows: [], blocks: [],
    profiles: [
      { id: 'u-a', nickname: 'A', home_circle: '', city: '' }
    ]
  };
  const { ctx } = makeSandbox({ state });
  const T = ctx.__cmColdStartTest;
  assert(T, 'empty 沙箱 hook');
  const card = document.createElement('div');
  card.id = 'swipeCard';
  document.body.appendChild(card);
  ctx.swipeDeck = [];
  ctx.swipeIndex = 0;
  ctx.currentProfile = state.profile;
  if (ctx.window) ctx.window.currentProfile = state.profile;
  localStorage.setItem('cm_vn_filters', '{}');
  T.paintEmptyGuidance();
  const empty = document.getElementById('vnEmptyCard');
  assert(empty, '單一空卡 #vnEmptyCard');
  assert(empty && /cm-empty-card/.test(empty.className), '空卡在 #swipeCard 內且帶 cm-empty-card');
  includes(empty.innerHTML, '✨ 暫時滑完這一輪的同頻夥伴了', '主標題');
  includes(empty.innerHTML, '別擔心，我們幫你從「同城相近氣質」到「全台同頻生活圈」繼續尋找有緣人', '副標題');
  includes(empty.innerHTML, '🌐 探索全部生活圈', '按鈕1');
  includes(empty.innerHTML, '🏙️ 看看同城市的其他生活圈', '按鈕2');
  includes(empty.innerHTML, '🧭 尋找其他城市的同頻夥伴', '按鈕3');
  includes(empty.innerHTML, '🔄 重新整理推薦名單', '次要重新整理連結');
  includes(empty.innerHTML, '💡 還沒設定生活圈或城市嗎？點此設定，推薦會更懂你', '溫暖設定膠囊');
  const labels = Array.from(empty.querySelectorAll('[data-cold]')).map((b) => b.textContent);
  includes(labels.join('|'), '🌐 探索全部生活圈', '可查到按鈕1');
  includes(labels.join('|'), '🏙️ 看看同城市的其他生活圈', '可查到按鈕2');
  includes(labels.join('|'), '🧭 尋找其他城市的同頻夥伴', '可查到按鈕3');
  ok(labels.filter((t) => t.includes('重新整理')).length === 1, '僅一顆重新整理鈕');
  ok(labels.filter((t) => t.includes('重新載入')).length === 0, '無舊重新載入按鈕');
  ok(empty.innerHTML.indexOf('已滑完所有候選') < 0, '無舊空畫面文案');
  ok(empty.innerHTML.indexOf('f.circle') < 0, '無 f.circle 變數文案');
  ok(empty.innerHTML.indexOf('home_circle') < 0, '無 home_circle 變數文案');
  ok(empty.innerHTML.indexOf('city') < 0, '無 city 變數文案');

  /* 有設定時改為溫暖狀態，不再顯示未設定膠囊 */
  state.profile.home_circle = 'FOOD_COFFEE';
  state.profile.city = '台中';
  localStorage.setItem('cm_vn_filters', '{}');
  T.paintEmptyGuidance();
  const empty2 = document.getElementById('vnEmptyCard');
  assert(empty2, '雙設定後仍有單一空卡');
  includes(empty2.innerHTML, '☀️ 目前生活圈：', '雙設定狀態');
  ok(empty2.innerHTML.indexOf('還沒設定') < 0, '雙設定不顯示未設定膠囊');
}

function testFallback() {
  console.log('\n[H] sameCity / crossCity fallback');
  const base = {
    currentUser: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    profile: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    matches: [],
    chatRows: [],
    blocks: [{ owner_id: 'u-a', blocked_id: 'u-d' }],
    profiles: [
      { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
      { id: 'u-b', nickname: 'B', home_circle: 'NIGHT_OWL', city: '台中' },
      { id: 'u-c', nickname: 'C', home_circle: 'FOOD_COFFEE', city: '高雄' },
      { id: 'u-d', nickname: 'D', home_circle: 'FOOD_COFFEE', city: '台中' }
    ]
  };
  return (async () => {
    const { ctx } = makeSandbox({ state: JSON.parse(JSON.stringify(base)) });
    const T = ctx.__cmColdStartTest;
    assert(T, 'fallback 沙箱 hook');
    ctx.matchedIds.clear();
    ctx.swipeDeck = [];
        await T.loadFallback('sameCity');
        assert(ctx.swipeDeck.length === 1 && ctx.swipeDeck[0].id === 'u-b',
          '同城同 city 不同圈層只保留 B（C 跨城、D 黑名單）');
        /* crossCity 只測圈層，不被 40km 距離門檻遮住；距離規則另有 Playwright 驗收。 */
        localStorage.setItem('cm_vn_filters', JSON.stringify({ ageMin:18, ageMax:110, expandAge:false, maxDistKm:999, expandDist:false, lookingFor:'all' }));
        ctx.swipeDeck = [];
        await T.loadFallback('crossCity');
    assert(ctx.swipeDeck.length === 1 && ctx.swipeDeck[0].id === 'u-c',
      '跨城同 home_circle 只保留 C（B 不同圈層、D 黑名單）');
  })();
}

function testPendingList() {
  console.log('\n[G] pending list disabled / dedupe');
  const state = {
    currentUser: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    profile: { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
    matches: [{ match_id: 'match-1', user_a: 'u-a', user_b: 'u-b' }],
    chatRows: [{
      id: 'opt-1', match_id: 'match-1', user_a: 'u-a', user_b: 'u-b',
      initiator_id: 'u-a', status: 'pending', first_message: '想約個咖啡',
      reply_message: null, created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3600e3).toISOString()
    }],
    blocks: [],
    profiles: [
      { id: 'u-a', nickname: 'A', home_circle: 'FOOD_COFFEE', city: '台中' },
      { id: 'u-b', nickname: 'B', home_circle: 'NIGHT_OWL', city: '台中' }
    ]
  };
  const { ctx } = makeSandbox({ state });
  const T = ctx.__cmColdStartTest;
  assert(T, 'list 沙箱 hook');
  const ml = document.createElement('div');
  ml.id = 'messagesList';
  document.body.appendChild(ml);
  const nr = document.createElement('div');
    nr.id = 'newMatchesRow';
    const card = document.createElement('div');
      card.classList.add('new-card');
      card.setAttribute('data-partner-id', 'u-b');
      card.textContent = 'B';
    nr.appendChild(card);
    document.body.appendChild(nr);
  return T.decoratePendingRows().then(() => {
    assert(!document.getElementById('cmPendingRows'), '不插入 pending 區塊');
    assert(ml.querySelectorAll('.cm-pending-row').length === 0, 'messagesList 無 pending 列');
        const kept = nr.querySelector('.new-card');
                assert(kept && kept.getAttribute('data-partner-id') === 'u-b', '新配對卡仍保留，不被刪除');
  }).catch((e) => errors.push('pending list 例外：' + e.message));
}

/* ------------------------------------------------------------------ */
/* main                                                               */
/* ------------------------------------------------------------------ */
(async () => {
  console.log('=== cold_start_icebreaker verification ===');
  testStatic();
  testPure();
  await testPendingAndRespond().catch((e) => errors.push('pending 例外：' + e.message));
  await testDegrade().catch((e) => errors.push('degrade 例外：' + e.message));
  testIce();
  testEmptyGuidance();
  await testPendingList().catch((e) => errors.push('list 例外：' + e.message));
  await testFallback().catch((e) => errors.push('fallback 例外：' + e.message));

  console.log('\n=== summary ===');
  if (errors.length) {
    console.log('FAILED ' + errors.length + ' 項');
    errors.forEach((e) => console.log(' - ' + e));
    process.exit(1);
  }
  console.log('ALL PASS');
  process.exit(0);
})();
