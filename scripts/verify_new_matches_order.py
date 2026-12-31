#!/usr/bin/env python3
"""Verify newest matches sort to the left of #newMatchesRow.

Runs the real index.html in headless Chromium with a stubbed Supabase backend.
The fixture has five matches with deliberately out-of-order created_at values:
  p2 / p3 chatted, p1 / p4 / p5 fresh
DB order: p2, p3, p1, p4, p5
Expected after fix: new cards p4, p1, p5 (newest first); chatted stays p2, p3.

Also checks the immediate likeCard path adds a new partner to the left, and that
the #vnLikesEntry shortcut remains the first child when likes exist.

Exit 0 = all checks passed; non-zero = failure details printed.
"""
from __future__ import annotations

import functools
import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ME_ID = "qa-user-0001"

HARNESS = r"""
(function() {
  window.__errs = [];
  var oe = console.error.bind(console);
  console.error = function() {
    try { window.__errs.push([].slice.call(arguments).map(String).join(' ')); } catch (e) {}
    return oe.apply(console, arguments);
  };
  window.addEventListener('error', function(e) {
    try { window.__errs.push('ONERROR: ' + (e.message || '')); } catch (x) {}
  });
  window.addEventListener('unhandledrejection', function(e) {
    try { window.__errs.push('REJ: ' + String((e.reason && e.reason.message) || e.reason || '')); } catch (x) {}
  });
  window.alert = function() {};
  window.confirm = function() { return true; };

  function svg(n, color) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">' +
      '<rect width="120" height="120" fill="' + color + '"/>' +
      '<text x="60" y="74" font-size="42" text-anchor="middle" fill="#fff">' + n + '</text></svg>');
  }
  function profile(id, nick, color) {
    return {
      id: id, nickname: nick, avatar_url: svg(nick.charAt(0), color),
      photo_gallery: [svg(nick.charAt(0), color), svg(nick.charAt(0) + '2', color)],
      home_circle: 'NIGHT_OWL', free_meet_quota: 3, bio: 'QA profile'
    };
  }

  var ME = {
    id: '${ME_ID}', nickname: 'QA_Tester', email: 'qa@test.local',
    avatar_url: svg('M', '#0ea5e9'), photo_gallery: [svg('M', '#0ea5e9')],
    home_circle: 'TECH_DEV', free_meet_quota: 3, bio: 'I am the tester.'
  };
  var P = {
    p1: profile('p1', 'OldFresh', '#f97316'),
    p2: profile('p2', 'ChatA', '#22c55e'),
    p3: profile('p3', 'ChatB', '#a855f7'),
    p4: profile('p4', 'Newest', '#ef4444'),
    p5: profile('p5', 'SecondNew', '#06b6d4'),
    p6: profile('p6', 'ImmediateLike', '#f59e0b'),
    p7: profile('p7', 'ImmediateStar', '#ec4899')
  };
  var MATCHES = [
    { match_id: 'm2', user_a: '${ME_ID}', user_b: 'p2', created_at: '2026-12-10T10:00:00Z' },
    { match_id: 'm3', user_a: '${ME_ID}', user_b: 'p3', created_at: '2026-12-05T10:00:00Z' },
    { match_id: 'm1', user_a: '${ME_ID}', user_b: 'p1', created_at: '2026-12-20T10:00:00Z' },
    { match_id: 'm4', user_a: '${ME_ID}', user_b: 'p4', created_at: '2026-12-25T10:00:00Z' },
    { match_id: 'm5', user_a: '${ME_ID}', user_b: 'p5', created_at: '2026-12-15T10:00:00Z' }
  ];
  var MSGS = [
    { message_id: 'm2a', match_id: 'm2', sender_id: 'p2', content: 'chat A older',
      is_read: true, read_at: '2026-12-10T11:00:00Z', created_at: '2026-12-10T11:00:00Z' },
    { message_id: 'm3a', match_id: 'm3', sender_id: 'p3', content: 'chat B newer',
      is_read: true, read_at: '2026-12-05T11:00:00Z', created_at: '2026-12-05T11:00:00Z' }
  ];
  window.__P = P;
  window.__MATCHES = MATCHES;
  window.__MSGS = MSGS;
  window.__likesEnabled = true;

  try { localStorage.clear(); } catch (e) {}
  try {
    localStorage.setItem('sb-kvicwvqjrfygnvqrzhah-auth-token', JSON.stringify({
      access_token: 'qa.token.x', token_type: 'bearer', expires_in: 3600,
      expires_at: 4102444800, refresh_token: 'qa-r',
      user: { id: '${ME_ID}', email: 'qa@test.local', user_metadata: { full_name: 'QA_Tester' } }
    }));
  } catch (e) {}

  var OF = window.fetch;
  function R(b, st) {
    return new Response(JSON.stringify(b), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
  }
  function parseQ(url) {
    var qs = url.indexOf('?') >= 0 ? url.slice(url.indexOf('?') + 1) : '';
    var p = new URLSearchParams(qs);
    var out = { filters: [], order: null, limit: null, select: p.get('select') || '*' };
    p.forEach(function(v, k) {
      if (k === 'select' || k === 'limit' || k === 'order' || k === 'offset') return;
      var m = String(v).match(/^(eq|neq|gt|gte|lt|lte)\./);
      if (m) out.filters.push({ col: k, op: m[1], val: String(v).slice(m[1].length + 1) });
    });
    var o = p.get('order');
    if (o) {
      var om = o.match(/^([A-Za-z0-9_]+)\.(asc|desc)$/);
      if (om) out.order = { col: om[1], dir: om[2] };
    }
    var l = p.get('limit');
    if (l) out.limit = Number(l);
    return out;
  }
  function sv(v) {
    return (v === true ? 'true' : (v === false ? 'false' : (v == null ? '' : String(v))));
  }
  function matchRows(rows, q) {
    return rows.filter(function(r) {
      return q.filters.every(function(f) {
        var s = sv(r[f.col]);
        if (f.op === 'eq') return s === f.val;
        if (f.op === 'neq') return s !== f.val;
        if (f.op === 'gt') return s > f.val;
        if (f.op === 'gte') return s >= f.val;
        if (f.op === 'lt') return s < f.val;
        if (f.op === 'lte') return s <= f.val;
        return true;
      });
    });
  }
  function project(rows, q) {
    if (!q.select || q.select === '*') return rows;
    var cols = q.select.split(',').map(function(s) { return s.trim(); });
    return rows.map(function(r) {
      var o = {};
      cols.forEach(function(c) { o[c] = r[c]; });
      return o;
    });
  }
  function parseBody(b) {
    try { return (typeof b === 'string') ? JSON.parse(b || '{}') : (b || {}); }
    catch (e) { return {}; }
  }

  window.fetch = function(input, init) {
    var url = '', method = 'GET';
    try {
      url = (typeof input === 'string') ? input : ((input && input.url) || '');
      method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

      if (url.indexOf('/auth/v1/user') > -1) return Promise.resolve(R(ME));

      if (url.indexOf('/rest/v1/users_profile') > -1 && method === 'GET') {
        if (url.indexOf('id=in.') > -1) return Promise.resolve(R(Object.keys(P).map(function(k) { return P[k]; })));
        var m = url.match(/id=eq\.([^&]+)/);
        if (m) return Promise.resolve(R(P[decodeURIComponent(m[1])] || null));
        return Promise.resolve(R(Object.keys(P).map(function(k) { return P[k]; })));
      }

      if (url.indexOf('/rest/v1/matches_and_meets') > -1) {
        if (method !== 'GET') return Promise.resolve(R({ match_id: 'match-new', created_at: new Date().toISOString() }, 201));
        var ua = (url.match(/user_a=eq\.([^&]+)/) || [])[1];
        var ub = (url.match(/user_b=eq\.([^&]+)/) || [])[1];
        if (ua && ub) {
          var found = MATCHES.filter(function(x) {
            return (x.user_a === ua && x.user_b === ub) || (x.user_a === ub && x.user_b === ua);
          })[0];
          return Promise.resolve(R(found || null));
        }
        return Promise.resolve(R(MATCHES));
      }

      if (url.indexOf('/rest/v1/private_messages') > -1) {
        if (method === 'GET' || method === 'HEAD') {
          var q = parseQ(url);
          var rows = matchRows(MSGS, q);
          if (q.order) {
            rows = rows.slice().sort(function(a, b) {
              var x = a[q.order.col], y = b[q.order.col];
              var c = (x < y) ? -1 : ((x > y) ? 1 : 0);
              return q.order.dir === 'desc' ? -c : c;
            });
          }
          if (q.limit != null) rows = rows.slice(0, q.limit);
          return Promise.resolve(R(project(rows, q)));
        }
        if (method === 'POST') {
          var nb = parseBody(init && init.body);
          var arr = Array.isArray(nb) ? nb : [nb];
          arr.forEach(function(x, i) {
            MSGS.push(Object.assign({
              message_id: 'new-' + Date.now() + '-' + i, is_read: false, read_at: null,
              created_at: new Date().toISOString()
            }, x));
          });
          return Promise.resolve(R(arr, 201));
        }
        return Promise.resolve(R({}, 201));
      }

      if (url.indexOf('/rest/v1/swipe_likes') > -1) {
        if (method === 'GET') return Promise.resolve(R(window.__likesEnabled ? [{
          from_user: 'someone', to_user: '${ME_ID}', action: 'like',
          created_at: '2026-12-30T00:00:00Z'
        }] : []));
        return Promise.resolve(R([], 201));
      }

      if (url.indexOf('/rest/v1/user_blocks') > -1) return Promise.resolve(R([]));
      if (url.indexOf('/rest/v1/user_reports') > -1) return Promise.resolve(R([]));
      if (url.indexOf('/rest/v1/') > -1 && method === 'GET') return Promise.resolve(R([]));
      if (url.indexOf('/rest/v1/') > -1) return Promise.resolve(R({}, 201));
    } catch (e) {}
    return OF.apply(this, arguments);
  };
})();
"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


def start_server():
    srv = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def main() -> int:
    results = []

    def check(name, ok, detail=""):
        results.append((name, bool(ok)))
        print(f"  {'✅' if ok else '❌'} {name}" + (f" — {detail}" if detail else ""))

    srv, base = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 390, "height": 844})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(HARNESS)
            page.goto(base + "/index.html?nm=" + str(int(__import__("time").time() * 1000)),
                      wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(8000)

            page.evaluate("""(() => {
              try {
                ['cmSpotlight','cmWiz','guestView','circleSelectModal','mandatoryBarrierOverlay']
                  .forEach(id => document.getElementById(id)?.remove());
                document.querySelectorAll('.cm-spot-bg,.cm-wiz-bg,.modal-bg').forEach(e => e.remove());
              } catch (e) {}
              try { currentUser = { id: '${ME_ID}', email: 'qa@test.local', user_metadata: { full_name: 'QA_Tester' } }; } catch (e) {}
              try { currentProfile = window.__P.p1; } catch (e) {}
              try { matchedIds = new Set(); matchedProfiles = {}; matchIdByPartner = {}; matchedAtByPartner = {}; } catch (e) {}
              return 'ok';
            })()""")
            page.wait_for_timeout(500)

            # 1) loadMatchedIds + renderChatList: fresh newest-first, chatted unchanged
            page.evaluate("""(async () => {
              try { await loadMatchedIds(); await renderChatList(); } catch (e) { window.__sortErr = String(e && e.message || e); }
              return 'ok';
            })()""")
            page.wait_for_timeout(1200)

            new_order = page.evaluate("""(() => Array.from(document.querySelectorAll('#newMatchesRow .new-card[data-partner-id]'))
              .map(e => e.getAttribute('data-partner-id')))()""")
            chat_order = page.evaluate("""(() => Array.from(document.querySelectorAll('#messagesList .msg-row[data-partner-id]'))
              .map(e => e.getAttribute('data-partner-id')))()""")
            first_child = page.evaluate("""(() => {
              var nr = document.getElementById('newMatchesRow');
              return nr && nr.firstElementChild ? nr.firstElementChild.id : null;
            })()""")
            timestamps = page.evaluate("""(() => JSON.stringify({
              p1: matchedAtByPartner.p1, p4: matchedAtByPartner.p4, p5: matchedAtByPartner.p5
            }))()""")

            check("loadMatchedIds 建立 created_at 時間戳映射",
                  bool(timestamps) and '"p1"' in timestamps and '"p4"' in timestamps and '"p5"' in timestamps,
                  timestamps)
            check("5 筆不同 created_at：真實新配對最新 p4 排在 #vnLikesEntry 之後第一位",
                  first_child == "vnLikesEntry" and new_order[:1] == ["p4"],
                  f"first={first_child} order={new_order}")
            check("較早的新配對 p1、p5 依序往右",
                  new_order[:3] == ["p4", "p1", "p5"], f"order={new_order}")
            check("已聊過 p2、p3 的 messagesList 順序維持 DB 順序 p2,p3",
                  chat_order[:2] == ["p2", "p3"], f"order={chat_order}")

            # 2) 即時 likeCard：新配對立刻成為第一張真實配對卡
            page.evaluate("""(async () => {
              try {
                window.loadPosts = async function() {};
                swipeDeck = [window.__P.p6];
                swipeIndex = 0;
                await likeCard(window.__P.p6);
              } catch (e) { window.__likeErr = String(e && e.message || e); }
              return 'ok';
            })()""")
            page.wait_for_timeout(1200)
            like_first = page.evaluate("""(() => {
              var cards = Array.from(document.querySelectorAll('#newMatchesRow .new-card[data-partner-id]'));
              return cards.length ? cards[0].getAttribute('data-partner-id') : null;
            })()""")
            check("即時 likeCard：新配對 p6 立刻排在第一張真實配對卡",
                  like_first == "p6", f"first={like_first} err={page.evaluate('window.__likeErr || null')}")

            # 3) 即時 starCard：同樣立刻排第一（openChatRoom 被 stub 掉，避免影響橫排斷言）
            page.evaluate("""(async () => {
              try {
                window.openChatRoom = async function() {};
                swipeDeck = [window.__P.p7];
                swipeIndex = 0;
                await starCard(window.__P.p7);
              } catch (e) { window.__starErr = String(e && e.message || e); }
              return 'ok';
            })()""")
            page.wait_for_timeout(1200)
            star_first = page.evaluate("""(() => {
              var cards = Array.from(document.querySelectorAll('#newMatchesRow .new-card[data-partner-id]'));
              return cards.length ? cards[0].getAttribute('data-partner-id') : null;
            })()""")
            check("即時 starCard：新配對 p7 立刻排在第一張真實配對卡",
                  star_first == "p7", f"first={star_first} err={page.evaluate('window.__starErr || null')}")

            # 4) 移除即時配對、關掉讚數：#vnLikesEntry 消失，p4 回到第一位
            page.evaluate("""(() => {
              try {
                matchedIds.delete('p6'); matchedIds.delete('p7');
                delete matchedAtByPartner.p6; delete matchedAtByPartner.p7;
                window.__likesEnabled = false;
              } catch (e) {}
              return 'ok';
            })()""")
            page.evaluate("""(async () => { try { await renderChatList(); } catch (e) {} return 'ok'; })()""")
            page.wait_for_timeout(800)
            no_likes_first = page.evaluate("""(() => {
              var nr = document.getElementById('newMatchesRow');
              var cards = Array.from(nr.querySelectorAll('.new-card[data-partner-id]'));
              return { firstChild: nr.firstElementChild ? nr.firstElementChild.id : null,
                       first: cards.length ? cards[0].getAttribute('data-partner-id') : null };
            })()""")
            check("讚數 0 時 #vnLikesEntry 消失，最新真實配對 p4 回到最左",
                  no_likes_first["firstChild"] != "vnLikesEntry" and no_likes_first["first"] == "p4",
                  json.dumps(no_likes_first, ensure_ascii=False))

            check("Console 錯誤 = 0", not errors, "; ".join(errors[:2]))
            browser.close()
    finally:
        srv.shutdown()

    passed = sum(1 for _, ok in results if ok)
    print(f"\n{passed}/{len(results)} GREEN")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())