#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""edge_resilience.js 四尺寸零 DOM / 零 CSS / 零像素版面檢查。
   載入 fixture -> 快照 -> 注入 edge_resilience.js -> 再快照 -> 比較。
   用法：python3 scripts/verify_edge_resilience_ui.py
"""
from __future__ import annotations

import http.server
import json
import pathlib
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "edge_resilience.js"
VIEWPORTS = [(390, 844), (430, 932), (360, 800), (1440, 900)]

FIXTURE = """<!doctype html>
<html lang="zh-TW"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:#050608;color:#e5e7eb;font-family:system-ui,Segoe UI,sans-serif}
  #app{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;padding:16px;max-width:1200px;margin:0 auto}
  .card{background:#16181f;border:1px solid #2a2d38;border-radius:14px;padding:16px;min-height:120px}
  .card h3{margin:0 0 8px;font-size:1rem}
  .card p{margin:0;color:#9ca3af;font-size:.85rem;line-height:1.5}
  #action{position:fixed;left:16px;bottom:16px;padding:12px 18px;border-radius:999px;border:1px solid #f97316;background:#111827;color:#fb923c;font-weight:700}
</style></head><body>
<div id="app">
""" + "\n".join(
    f'  <div class="card" id="card-{i}"><h3>卡片 {i}</h3><p>這是一個用於版面穩定性的固定尺寸內容，測試外掛不得新增/刪除 DOM 或改動任何盒子模型。</p></div>'
    for i in range(1, 13)
) + """
  <button id="action" type="button">Action</button>
</div>
<script>window.__fixtureReady = true;</script>
</body></html>
"""


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/fixture.html"):
            body = FIXTURE.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.startswith("/edge_resilience.js"):
            body = PLUGIN.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(404)
        self.end_headers()

    def log_message(self, *args):
        pass


def snapshot(page) -> str:
    return page.evaluate("""() => {
      const rect = el => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.x * 100) / 100, Math.round(r.y * 100) / 100, Math.round(r.width * 100) / 100, Math.round(r.height * 100) / 100];
      };
      const rootClone = document.documentElement.cloneNode(true);
      rootClone.querySelectorAll('script').forEach(el => el.remove());
      const bodyClone = document.body.cloneNode(true);
      bodyClone.querySelectorAll('script').forEach(el => el.remove());
      return {
        url: location.href,
        title: document.title,
        head: rootClone.outerHTML,
        body: bodyClone.innerHTML,
        scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, window.innerWidth, window.innerHeight],
        boxes: Array.from(document.querySelectorAll('*'))
          .filter(el => el.tagName !== 'SCRIPT')
          .map(el => ({
          tag: el.tagName,
          id: el.id || '',
          cls: typeof el.className === 'string' ? el.className : '',
          rect: rect(el)
        }))
      };
    }""")


def main() -> int:
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    passed = 0
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            for w, h in VIEWPORTS:
                context = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
                page = context.new_page()
                errors: list[str] = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"{base}/fixture.html", wait_until="load")
                page.wait_for_function("window.__fixtureReady === true")
                before = snapshot(page)
                page.add_script_tag(path=str(PLUGIN))
                page.wait_for_timeout(150)
                after = snapshot(page)
                ok = (before == after) and not errors
                print(f"  {'✅' if ok else '❌'} {w}x{h} 零 DOM / 零 CSS / 零像素版面變動"
                      + ("" if ok else " — snapshot mismatch"))
                if not ok:
                    # 只印第一個差異，方便除錯
                    for key in before:
                        if before.get(key) != after.get(key):
                            print(f"     差異欄位：{key}")
                            break
                passed += 1 if ok else 0
                context.close()

            # URL allowlist 實際淨化：保留 circle/hash，刪除 fbclid
            page = browser.new_page(viewport={"width": 390, "height": 844})
            page.goto(f"{base}/fixture.html?fbclid=1&circle=TECH_AI#top", wait_until="load")
            page.add_script_tag(path=str(PLUGIN))
            page.evaluate("window.EdgeResilience.sanitizeTrackingParams()")
            page.wait_for_timeout(50)
            url = page.evaluate("location.href")
            ok = ("?circle=TECH_AI" in url) and ("fbclid" not in url) and url.endswith("#top")
            print(f"  {'✅' if ok else '❌'} URL allowlist: {url}")
            passed += 1 if ok else 0
            page.close()
            browser.close()
    finally:
        srv.shutdown()

    print(f"\n{passed}/{len(VIEWPORTS) + 1} GREEN")
    return 0 if passed == len(VIEWPORTS) + 1 else 1


if __name__ == "__main__":
    raise SystemExit(main())
