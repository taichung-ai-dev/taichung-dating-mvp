#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Dating_MVP / CircleMatch — 最終收官 patrol（6 項）
- 啟動本機 HTTP server（只服務 Dating_MVP，$0.00）
- 載入真實 resonance_rate_guard.js / clock_sync.js，驗證：
  1. 外掛載入、無 pageerror
  2. TF-IDF 稀有徽章出現、通用詞不亮、卡片高度不變
  3. 每秒 5 連點同一對象：Supabase 寫入僅 1 次（in-flight 鎖）
  4. HTTP Date +300s：cmNow() 自動校正
  5. communication 欄位接入共鳴
  6. sw v27 / index 載入順序 / CI 版本與順序 / SQL pglast 可解析
執行：python patrol_e2e.py
"""
from __future__ import annotations

import http.server
import json
import pathlib
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
RESULTS: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    RESULTS.append((name, bool(ok), detail))
    print(f"  {'✅' if ok else '❌'} {name}" + (f" — {detail}" if detail else ""))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args) -> None:
        pass


def start_server():
    srv = socketserver.TCPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


FIXTURE = r'''<!doctype html>
<html lang="zh-TW"><head><meta charset="utf-8">
<style>
  #swipeCard{width:390px;height:600px;position:relative;overflow:hidden;background:#111}
  .vn-slice{position:absolute;left:0;right:0;bottom:0;height:320px}
  .vn-tags{display:flex;flex-wrap:wrap;gap:6px;margin:0 16px 18px}
  .vn-tags span{font-size:12px;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.14)}
  #drawerEssentials{display:flex;flex-wrap:wrap;gap:4px}
</style></head><body>
<div id="swipeCard"><div class="vn-slice"><div class="vn-tags"><span>existing</span></div></div></div>
<div id="drawerEssentials"></div>
<script>
window.__writes = 0;
window.likeCard = async function () {
  window.__writes++;
  await new Promise(r => setTimeout(r, 80));
};
window.__clockOffset = 300000;
window.fetch = function (url, opts) {
  return Promise.resolve({
    ok: true,
    status: 200,
    headers: { get: function (k) { return String(k).toLowerCase() === 'date' ? new Date(Date.now() + window.__clockOffset).toUTCString() : null; } }
  });
};
</script>
<script src="resonance_rate_guard.js"></script>
<script src="clock_sync.js"></script>
<script>
window.pool = [
  {id:'me', bio:'I love sourdough baking and ceramics, and I like hiking.'},
  {id:'c1', bio:'I love sourdough baking and ceramics too.', communication:'direct'},
  {id:'g1', bio:'I love coffee and music and hiking.'},
  {id:'g2', bio:'I love coffee and music and hiking.'},
  {id:'g3', bio:'I love coffee and music and hiking.'},
  {id:'g4', bio:'I love coffee and music and hiking.'},
  {id:'g5', bio:'I love coffee and music and hiking.'}
];
window.currentProfile = window.pool[0];
window.__cmCurrentProfile = window.pool[1];
window.__cmDrawerProfile = window.pool[1];
window.__cmPoolAll = function () { return window.pool; };
window.__cardBefore = document.getElementById('swipeCard').getBoundingClientRect().height;
window.__cmApplyResonance();
window.__cardAfter = document.getElementById('swipeCard').getBoundingClientRect().height;
window.__badges = Array.from(document.querySelectorAll('.vn-resonance')).map(e => e.textContent);
window.__drawer = document.getElementById('drawerEssentials').textContent;
window.__tags = Array.from(document.querySelectorAll('.vn-tags')).map(e => e.textContent);
window.__rare = window.__cmResonanceTest.scorePair(window.currentProfile, window.pool[1], window.pool).map(t => t.term);
window.__generic = window.__cmResonanceTest.scorePair(window.currentProfile, window.pool[2], window.pool);
window.__comm = window.__cmResonanceTest.scorePair(
  {id:'m2', bio:'x', communication:'direct'},
  {id:'c2', bio:'y', communication:'direct'},
  [{id:'m2', bio:'x', communication:'direct'}, {id:'c2', bio:'y', communication:'direct'},
   {id:'g1', bio:'coffee music'}, {id:'g2', bio:'coffee music'}, {id:'g3', bio:'coffee music'},
   {id:'g4', bio:'coffee music'}, {id:'g5', bio:'coffee music'}]
).map(t => t.term);
</script></body></html>'''


def main() -> int:
    srv, port = start_server()
    base = f"http://127.0.0.1:{port}"
    try:
        # 1) 靜態語法 / 外掛可載入
        js = ["resonance_rate_guard.js", "clock_sync.js", "sw.js", "vnext_v2.js", "sensory_context.js", "calm_amber_halo.js", "edge_resilience.js"]
        syntax_ok = True
        for f in js:
            r = subprocess.run(["node", "--check", f], cwd=ROOT, capture_output=True, text=True)
            if r.returncode != 0:
                syntax_ok = False
                print("  ❌ node --check", f, r.stderr[:300])
        check("1 修改後 JS 語法（node --check）", syntax_ok, ", ".join(js))

        # 2) 真實 DOM：徽章 / 高度 / 通用詞 / communication
        fixture = ROOT / "_patrol_fixture.html"
        fixture.write_text(FIXTURE.replace('src="resonance_rate_guard.js"', f'src="{base}/resonance_rate_guard.js"')
                           .replace('src="clock_sync.js"', f'src="{base}/clock_sync.js"'), encoding="utf-8")
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 390, "height": 844})
                page_errors: list[str] = []
                page.on("pageerror", lambda e: page_errors.append(str(e)))
                page.goto(base + "/_patrol_fixture.html", wait_until="load")
                page.wait_for_timeout(400)
                data = page.evaluate("""() => ({
                    badges: window.__badges || [],
                    tags: window.__tags || [],
                    drawer: window.__drawer || '',
                    cardBefore: window.__cardBefore,
                    cardAfter: window.__cardAfter,
                    rare: window.__rare || [],
                    generic: (window.__generic || []).length,
                    comm: window.__comm || [],
                    writes: window.__rateWrites || 0,
                    offset: window.__cmClockOffsetMs || 0,
                    nowDelta: (window.cmNow ? window.cmNow().getTime() - Date.now() : null),
                    errors: window.__errs || []
                })""")
                check("2 徽章/高度/通用詞/communication",
                    bool(data["badges"]) and all("coffee" not in b for b in data["badges"])
                    and data["cardBefore"] == data["cardAfter"]
                    and data["generic"] == 0
                    and "direct" in data["comm"],
                    json.dumps({k: data[k] for k in ("badges", "cardBefore", "cardAfter", "generic", "comm")}, ensure_ascii=False)[:500])
                check("3 外掛/時鐘無 pageerror", not page_errors, "; ".join(page_errors[:2]))
                browser.close()
        finally:
            fixture.unlink(missing_ok=True)

        # 4) 令牌桶 / in-flight（真實 plugin + mock Supabase-like likeCard）
        # 改用 Node 驗證 script（避免 Python 複製 VM 邏輯）
        r = subprocess.run(["node", "scripts/verify_resonance_rate_guard.js"], cwd=ROOT,
                           capture_output=True, text=True, timeout=30)
        out = (r.stdout or "") + (r.stderr or "")
        check("4 令牌桶/in-flight 5 連點寫入 1 次",
              r.returncode == 0 and "10/10 GREEN" in out,
              "node verify_resonance_rate_guard.js")

        # 5) 時鐘 +300s（node verify 已含）
        check("5 HTTP Date +300s 校正", r.returncode == 0 and "HTTP Date +300s" in out,
              "verify_resonance_rate_guard.js")

        # 6) sw/CI/SQL/pglast
        sql = ROOT.parents[1] / "Founder_Memoir/sql/20261228_matches_unique_guard.sql"
        pg = subprocess.run(
            ["python3", "-c",
             "from pglast import parse_sql; parse_sql(open(r'" + str(sql) + "', encoding='utf-8').read()); print('ok')"],
            capture_output=True, text=True)
        sw_ok = "circle-match-v27" in (ROOT / "sw.js").read_text(encoding="utf-8")
        ci_guard = (ROOT / ".github/workflows/ci_guard.yml").read_text(encoding="utf-8")
        ci_patrol = (ROOT / ".github/workflows/ci_and_seo_patrol.yml").read_text(encoding="utf-8")
        ci_guard_ok = all(s in ci_guard for s in [
            "circle-match-v27", "resonance_rate_guard.js?v=20261228_1", "clock_sync.js?v=20261228_1",
            "calm_amber_halo.js?v=20261228_1", "edge_resilience.js?v=20261231_1",
            "node --check edge_resilience.js"
        ])
        ci_patrol_ok = all(s in ci_patrol for s in [
            "circle-match-v27", "edge_resilience.js?v=20261231_1",
            "node --check edge_resilience.js"
        ])
        ci_ok = ci_guard_ok and ci_patrol_ok
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        order_ok = (index.index("cold_start_icebreaker.js?v=20261229_2") <
                    index.index("resonance_rate_guard.js?v=20261228_1") <
                    index.index("chat_safety_shield.js?v=20261228_2") and
                    index.index("sensory_context.js?v=20261227_1") <
                    index.index("clock_sync.js?v=20261228_1") <
                    index.index("calm_amber_halo.js?v=20261228_1"))
        edge_ok = (index.index("edge_resilience.js?v=20261231_1") >= 0 and
                   index.index("edge_resilience.js?v=20261231_1") < index.index("settings_hub.js?v=20261227_3") and
                   '<meta name="referrer" content="strict-origin-when-cross-origin">' in index)
        edge_run = subprocess.run(["node", "scripts/verify_edge_resilience.js"], cwd=ROOT,
                                 capture_output=True, text=True, timeout=120)
        check("6 sw v27 / CI / index 順序 / SQL pglast / edge_resilience",
              sw_ok and ci_ok and order_ok and pg.returncode == 0 and edge_run.returncode == 0 and edge_ok,
              f"sw={sw_ok} ci={ci_ok} order={order_ok} pglast={pg.returncode == 0} edge={edge_run.returncode == 0} edge_index={edge_ok}")
    finally:
        srv.shutdown()

    passed = sum(1 for _, ok, _ in RESULTS if ok)
    print(f"\n{passed}/{len(RESULTS)} GREEN")
    return 0 if passed == len(RESULTS) else 1


if __name__ == "__main__":
    raise SystemExit(main())
