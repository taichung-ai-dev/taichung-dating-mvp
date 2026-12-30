#!/usr/bin/env python3
"""Verify the fullscreen photo viewer safe-area, fab, and backdrop behavior.

Runs the real index.html in Chromium at four viewports with a simulated
safe area (top 59px / bottom 34px / right 0px).  The safe area is simulated
with a temporary stylesheet because headless Chrome reports env() as 0.

Exit code 0 = all checks passed; non-zero = failure details printed.
"""
from __future__ import annotations

import base64
import functools
import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SIZES = [(390, 844), (430, 932), (360, 800), (1440, 900)]
SAFE_TOP = 59
SAFE_BOTTOM = 34
SAFE_RIGHT = 0
EPS = 0.5

HIDE_OVERLAYS_JS = """(() => {
  for (const id of ['cmSpotlight', 'cmWiz', 'cmPwaBanner']) {
    document.querySelectorAll('[id="' + id + '"]').forEach(el => {
      el.style.setProperty('display', 'none', 'important');
    });
  }
})()"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):  # no request logging
        pass


def start_server() -> tuple[socketserver.TCPServer, str]:
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    srv = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def svg_data(label: str, color: str) -> str:
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">'
        f'<rect width="100%" height="100%" fill="{color}"/>'
        f'<text x="50%" y="50%" font-size="40" fill="white" '
        f'text-anchor="middle" dominant-baseline="middle">{label}</text>'
        "</svg>"
    )
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()


def rect(page, selector: str):
    return page.evaluate(
        """(sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {x:r.x, y:r.y, left:r.x, top:r.y, w:r.width, h:r.height, right:r.right, bottom:r.bottom};
        }""",
        selector,
    )


def check(cond: bool, msg: str, failures: list[str]) -> None:
    if not cond:
        failures.append(msg)


def main() -> int:
    failures: list[str] = []
    rows: list[dict] = []
    srv, base = start_server()
    svg1 = svg_data("1", "#ff6600")
    svg2 = svg_data("2", "#2266ff")

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            for w, h in SIZES:
                page = browser.new_page(viewport={"width": w, "height": h})
                errors: list[str] = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(base + "/index.html", wait_until="domcontentloaded", timeout=30000)
                page.wait_for_timeout(500)

                page.evaluate("([a,b]) => { galleryPhotos = [a,b]; }", [svg1, svg2])
                # Simulate the iPhone safe area.  Headless env() is 0, so these
                # overrides exercise the resulting geometry, not the env() value.
                page.add_style_tag(content=f"""
#fullscreenPhotoViewer .fs-close,
#fullscreenPhotoViewer .fs-progress{{top:calc(16px + {SAFE_TOP}px);}}
#fullscreenPhotoViewer .fs-close{{right:calc(16px + {SAFE_RIGHT}px);}}
#fullscreenPhotoViewer .fs-action-btn,
#fullscreenPhotoViewer .fs-close-fab{{bottom:calc(16px + {SAFE_BOTTOM}px);}}
#fullscreenPhotoViewer .fs-close-fab{{right:calc(16px + {SAFE_RIGHT}px);}}
""")
                # Onboarding spotlight/wiz is not part of the viewer and is
                # above it in the global stack; hide it only for this test.
                page.evaluate(HIDE_OVERLAYS_JS)

                page.evaluate("openFullscreenPhoto(0)")
                page.wait_for_timeout(500)

                close = rect(page, "#fullscreenPhotoViewer .fs-close")
                progress = rect(page, "#fullscreenPhotoViewer .fs-progress")
                fab = rect(page, "#fsCloseFab")
                action = rect(page, "#fsActionBtn")
                backdrop = rect(page, "#fsBackdrop")
                prev = rect(page, "#fullscreenPhotoViewer .fs-nav.prev")
                nxt = rect(page, "#fullscreenPhotoViewer .fs-nav.next")
                show = page.evaluate(
                    "document.getElementById('fullscreenPhotoViewer').classList.contains('show')"
                )
                gap = (fab["left"] - action["right"]) if fab and action else None

                check(show, "viewer did not open", failures)
                check(bool(close), "missing .fs-close", failures)
                check(bool(progress), "missing .fs-progress", failures)
                check(bool(fab), "missing #fsCloseFab", failures)
                check(bool(action), "missing #fsActionBtn", failures)
                check(bool(backdrop), "missing #fsBackdrop", failures)
                check(bool(prev) and bool(nxt), "missing nav zones", failures)

                if close:
                    check(
                        close["y"] >= SAFE_TOP + 16 - EPS,
                        f"close top {close['y']:.1f} < safe top + 16 ({SAFE_TOP + 16})",
                        failures,
                    )
                    check(close["h"] >= 44 - EPS, f"close height {close['h']:.1f} < 44", failures)
                if progress:
                    check(
                        progress["y"] >= SAFE_TOP + 16 - EPS,
                        f"progress top {progress['y']:.1f} < safe top + 16",
                        failures,
                    )
                if fab:
                    check(
                        fab["bottom"] <= h - SAFE_BOTTOM - 16 + EPS,
                        f"fab bottom {fab['bottom']:.1f} > safe bottom + 16 ({h - SAFE_BOTTOM - 16})",
                        failures,
                    )
                    check(fab["h"] >= 56 - EPS, f"fab height {fab['h']:.1f} < 56", failures)
                if action:
                    check(
                        action["bottom"] <= h - SAFE_BOTTOM - 16 + EPS,
                        f"action bottom {action['bottom']:.1f} > safe bottom + 16",
                        failures,
                    )
                if fab and action:
                    gap = fab["left"] - action["right"]
                    check(
                        gap >= 8 - EPS,
                        f"fab/action overlap or gap {gap:.1f} < 8",
                        failures,
                    )
                if close:
                    check(
                        close["right"] <= w - SAFE_RIGHT - 16 + EPS,
                        f"close right {close['right']:.1f} exceeds safe right + 16",
                        failures,
                    )
                if fab:
                    check(
                        fab["right"] <= w - SAFE_RIGHT - 16 + EPS,
                        f"fab right {fab['right']:.1f} exceeds safe right + 16",
                        failures,
                    )
                if backdrop:
                    check(
                        abs(backdrop["w"] - w) <= 1 and abs(backdrop["h"] - h) <= 1,
                        "backdrop does not cover the viewport",
                        failures,
                    )
                if prev:
                    check(prev["right"] <= 44 + EPS, f"prev nav too wide: {prev['right']:.1f}", failures)
                if nxt:
                    check(nxt["left"] >= w - 44 - EPS, f"next nav starts too far left: {nxt['left']:.1f}", failures)

                # Backdrop click closes; nav clicks still change photos.
                backdrop_closed = False
                nav_ok = False
                fab_close_ok = False
                top_close_ok = False
                page.mouse.click(w // 2, 40)
                page.wait_for_timeout(200)
                backdrop_closed = not page.evaluate(
                    "document.getElementById('fullscreenPhotoViewer').classList.contains('show')"
                )
                check(
                    backdrop_closed,
                    "backdrop click did not close",
                    failures,
                )

                page.evaluate("openFullscreenPhoto(0)")
                page.wait_for_timeout(450)
                page.mouse.click(20, h // 2)  # prev edge
                page.wait_for_timeout(200)
                idx_prev = page.evaluate("fsIndex")
                check(idx_prev == 1, f"prev nav did not navigate (fsIndex={idx_prev})", failures)
                page.mouse.click(w - 20, h // 2)  # next edge
                page.wait_for_timeout(200)
                idx_next = page.evaluate("fsIndex")
                check(idx_next == 0, f"next nav did not navigate (fsIndex={idx_next})", failures)
                nav_ok = idx_prev == 1 and idx_next == 0

                # Action sheet opens and cancels cleanly while the viewer stays open.
                page.evaluate(HIDE_OVERLAYS_JS)
                page.evaluate("openFullscreenPhoto(0)")
                page.wait_for_timeout(450)
                page.evaluate(HIDE_OVERLAYS_JS)
                page.click("#fsActionBtn")
                page.wait_for_timeout(350)
                page.evaluate(HIDE_OVERLAYS_JS)
                check(
                    page.evaluate(
                        "document.getElementById('photoActionSheet').classList.contains('show')"
                    ),
                    "action sheet did not open",
                    failures,
                )
                page.click("#photoActionSheet .sheet-btn.ghost")
                page.wait_for_timeout(350)
                check(
                    not page.evaluate(
                        "document.getElementById('photoActionSheet').classList.contains('show')"
                    ),
                    "action sheet cancel did not close",
                    failures,
                )
                check(
                    page.evaluate(
                        "document.getElementById('fullscreenPhotoViewer').classList.contains('show')"
                    ),
                    "viewer closed when action sheet cancelled",
                    failures,
                )

                # Close via the 56px fab, then via the top 44px close, then via backdrop.
                page.evaluate("openFullscreenPhoto(0)")
                page.wait_for_timeout(450)
                page.click("#fsCloseFab")
                page.wait_for_timeout(200)
                fab_close_ok = not page.evaluate(
                    "document.getElementById('fullscreenPhotoViewer').classList.contains('show')"
                )
                check(
                    fab_close_ok,
                    "fab click did not close",
                    failures,
                )

                page.evaluate("openFullscreenPhoto(0)")
                page.wait_for_timeout(450)
                page.click("#fullscreenPhotoViewer .fs-close")
                page.wait_for_timeout(200)
                top_close_ok = not page.evaluate(
                    "document.getElementById('fullscreenPhotoViewer').classList.contains('show')"
                )
                check(
                    top_close_ok,
                    "top close click did not close",
                    failures,
                )

                page.evaluate("openFullscreenPhoto(0)")
                page.wait_for_timeout(450)
                page.mouse.click(w // 2, 40)
                page.wait_for_timeout(200)
                backdrop_closed = backdrop_closed and not page.evaluate(
                    "document.getElementById('fullscreenPhotoViewer').classList.contains('show')"
                )
                check(
                    backdrop_closed,
                    "backdrop click did not close on second open",
                    failures,
                )

                rows.append({
                    "viewport": f"{w}x{h}",
                    "close_top": round(close["y"], 2) if close else None,
                    "close_height": round(close["h"], 2) if close else None,
                    "progress_top": round(progress["y"], 2) if progress else None,
                    "fab_bottom": round(fab["bottom"], 2) if fab else None,
                    "action_bottom": round(action["bottom"], 2) if action else None,
                    "fab_action_gap": round(gap, 2) if gap is not None else None,
                    "backdrop_click_closed": backdrop_closed,
                    "nav_prev": idx_prev,
                    "nav_next": idx_next,
                    "fab_close_ok": fab_close_ok,
                    "top_close_ok": top_close_ok,
                })

                if errors:
                    failures.extend(errors)
                page.close()

            browser.close()
    finally:
        srv.shutdown()
        srv.server_close()

    # Static checks: formulas, new nodes, listener, and no !important in the new block.
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    check(
        "env(safe-area-inset-top, 0px)" in index,
        "index.html missing safe-area-inset-top formula",
        failures,
    )
    check(
        "env(safe-area-inset-bottom, 0px)" in index,
        "index.html missing safe-area-inset-bottom formula",
        failures,
    )
    check(
        "env(safe-area-inset-right, 0px)" in index,
        "index.html missing safe-area-inset-right formula",
        failures,
    )
    check(
        "env(safe-area-inset-left, 0px)" in index,
        "index.html missing safe-area-inset-left formula",
        failures,
    )
    check('id="fsBackdrop"' in index, "index.html missing #fsBackdrop", failures)
    check('id="fsCloseFab"' in index, "index.html missing #fsCloseFab", failures)
    check(
        "document.getElementById('fsBackdrop').addEventListener('click', closeFullscreenPhoto);" in index,
        "index.html missing #fsBackdrop click listener",
        failures,
    )
    marker = "#fullscreenPhotoViewer .fs-close-fab"
    end = index.find("/* 底部單手操作抽屜 */")
    new_block = index[index.find(marker):end] if marker in index and end != -1 else ""
    check("!important" not in new_block, "new CSS block contains !important", failures)

    print(json.dumps({
        "sizes": [list(s) for s in SIZES],
        "safe": [SAFE_TOP, SAFE_BOTTOM, SAFE_RIGHT],
        "results": rows,
        "failures": failures,
    }, ensure_ascii=False, indent=2))
    if failures:
        print(f"FAIL: {len(failures)} issue(s)", file=sys.stderr)
        return 1
    print(f"PASS: 4 sizes, safe {SAFE_TOP}/{SAFE_BOTTOM}px, no overlap, backdrop/nav/sheet OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())