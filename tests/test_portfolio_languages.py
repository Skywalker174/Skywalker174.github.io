"""Browser regression for the room's painted labels and its text-only fallback."""

import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@unittest.skipUnless(sync_playwright, "Requires Python Playwright and Chromium")
class PortfolioLanguages(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        if not Path(playwright.chromium.executable_path).is_file():
            raise unittest.SkipTest("Install Playwright Chromium to run this browser test")
        cls.browser = playwright.chromium.launch(channel="chromium", args=["--use-angle=swiftshader"])
        cls.addClassCleanup(cls.browser.close)
        repo = Path(__file__).resolve().parents[1]
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(repo)))
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        cls.origin = f"http://127.0.0.1:{server.server_port}"

    def test_scroll_portfolio(self):
        for width, lang in [(390, "zh"), (1440, "en")]:
            page = self.browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
            self.addCleanup(page.context.close)
            page.goto(f"{self.origin}/?lang={lang}")
            box = page.locator("#room-invite").bounding_box()
            self.assertAlmostEqual(box["x"] + box["width"] / 2, width / 2, delta=1)
            self.assertAlmostEqual(box["y"] + box["height"] / 2, 425, delta=1)
            self.assertGreaterEqual(box["width"], min(580, width - 40))
            page.locator(".stay-flat").click()
            self.assertEqual(page.locator(".study-row").count(), 5)
            for section in page.locator(".study-row").all():
                section.scroll_into_view_if_needed()
            page.wait_for_function("Array.from(document.querySelectorAll('.folio img')).every(i => i.naturalWidth > 0)")
            self.assertEqual(page.evaluate("document.documentElement.scrollWidth"), width)
            self.assertEqual(page.locator("#scene canvas").count(), 0)
            self.assertTrue(page.locator(".end .study").is_visible())

    def test_optional_invite(self):
        page = self.browser.new_page(viewport={"width": 390, "height": 844})
        self.addCleanup(page.context.close)
        page.goto(self.origin + "/?lang=zh")
        invite = page.locator("#room-invite")
        invite.wait_for()
        self.assertEqual(invite.evaluate("e => getComputedStyle(e).position"), "fixed")
        self.assertEqual(page.locator("#scene canvas").count(), 0)
        for language, title in [("en", "2D portfolio"), ("zh", "二维作品集")]:
            invite.locator(".invite-language").click()
            invite.get_by_text(title).wait_for()
            preview = invite.locator(".portfolio-preview")
            preview.evaluate("img => img.decode()")
            self.assertTrue(preview.get_attribute("src").endswith(f"portfolio-{language}.webp"))
        invite.get_by_text("二维作品集").click()
        self.assertTrue(page.locator(".enter-world").is_visible())
        page.reload()
        self.assertTrue(invite.is_hidden())
        page.locator("#view-picker").click()
        self.assertTrue(invite.is_visible())
        page.keyboard.press("Escape")
        self.assertTrue(invite.is_hidden())
        self.assertTrue(page.locator(".enter-world").is_visible())

    def test_painted_board_and_index_agree(self):
        # Each pair includes a browser default and an explicit opposite-language visit.
        for locale, query, language in [
            ("en-GB", "", "en"), ("zh-TW", "", "zh"),
            ("zh-CN", "?lang=en", "en"), ("en-US", "?lang=zh", "zh"),
        ]:
            with self.subTest(locale=locale, query=query):
                context = self.browser.new_context(locale=locale)
                try:
                    page = context.new_page()
                    # The whiteboard is painted into a shared WebGL texture. Reading
                    # document text alone would pass even with the wrong board title.
                    page.add_init_script("""
                        window.paintedRoomText = [];
                        const paint = CanvasRenderingContext2D.prototype.fillText;
                        CanvasRenderingContext2D.prototype.fillText = function(label, ...args) {
                            window.paintedRoomText.push(String(label));
                            return paint.call(this, label, ...args);
                        };
                    """)
                    page.goto(f"{self.origin}/{query}")
                    page.locator(".stay-flat").click()
                    page.locator("#flat-view").wait_for()
                    heading = page.locator('.study-row[href="projects/stellar-atlas/"] h3')
                    self.assertEqual(heading.inner_text(), "星图" if language == "zh" else "Stellar Atlas")
                    home = page.locator("#flat-view").inner_text()
                    if language == "zh":
                        self.assertNotIn("Software Rasterizer", home)
                        self.assertIn("高斯泼溅查看器", home)
                    else:
                        self.assertNotIn("工作笔记", home)
                    page.locator('.desk-dock [data-exhibit="graphics"]').click()
                    page.locator("#exhibit summary").click()
                    self.assertEqual(page.locator("#exhibit details[open] li").count(), 10)
                    page.locator("#close-exhibit").click()
                    self.assertEqual(page.locator("#scene canvas").count(), 0)
                    assets = page.evaluate("performance.getEntriesByType('resource').map(r => r.name)")
                    self.assertFalse(any('/world.js' in url or '/vendor/three.' in url for url in assets))
                    page.locator(".enter-world").click()
                    expected, other = ("工作笔记", "FIELD NOTES") if language == "zh" else ("FIELD NOTES", "工作笔记")
                    page.wait_for_function("text => window.paintedRoomText.includes(text)", arg=expected)
                    self.assertNotIn(other, page.evaluate("window.paintedRoomText"))
                    page.locator("#menu-toggle").click()
                    page.locator('#menu-panel a[href="#index"]').click()
                    index = page.locator("#index-view")
                    index.wait_for()
                    self.assertEqual(index.locator("h1").inner_text(), "索引" if language == "zh" else "Index")
                    if language == "en":
                        self.assertNotRegex(index.inner_text(), r"[\u3400-\u9fff]")
                    gallery = index.locator('a[href*="projects/"]').first
                    href = gallery.get_attribute("href")
                    self.assertEqual(parse_qs(urlsplit(href).query).get("lang"), [language] if query else None)
                    gallery.click()
                    page.wait_for_url("**/projects/**")
                    self.assertEqual(page.locator('h2 a[href="stellar-atlas/"]').inner_text(),
                                     "星图" if language == "zh" else "Stellar Atlas")
                    self.assertEqual(page.locator("html").get_attribute("lang").split("-")[0], language)
                finally:
                    context.close()

    def test_unavailable_3d_returns_to_interactive_room(self):
        page = self.browser.new_page(locale="en-US")
        self.addCleanup(page.context.close)
        page.route("**/world.js", lambda route: route.abort())
        page.goto(f"{self.origin}/#explore")
        page.locator("#flat-view").wait_for()
        self.assertEqual(urlsplit(page.url).fragment, "home")
        page.locator('#flat-view [data-exhibit="vision"]').click()
        self.assertEqual(page.locator("#exhibit-title").inner_text(), "Sign2Sign")

    def test_switch_rooms_without_reopening_the_package(self):
        page = self.browser.new_page(locale="en-US", viewport={"width": 844, "height": 390}, has_touch=True)
        self.addCleanup(page.context.close)
        page.goto(self.origin)
        self.assertEqual(page.locator("#flat-view img[src$='room.webp']").count(), 0)
        self.assertEqual(page.locator("#scene canvas").count(), 0)
        page.locator('#room-invite a').tap()
        page.locator("#scene canvas").wait_for()
        page.locator("#peel-button").press("Enter")
        page.locator("#peel-assist").click()
        page.locator('body[data-stage="room"]').wait_for(state="attached")
        page.locator("#menu-toggle").tap()
        page.locator('#menu-panel a[href="#home"]').tap()
        page.locator('#flat-view [data-exhibit="work"]').tap()
        page.keyboard.press("ArrowDown")
        self.assertTrue(page.locator("#exhibit").is_visible())
        page.locator("#close-exhibit").tap()
        page.locator(".enter-world").tap()
        page.locator("#world-view").wait_for()
        self.assertEqual(page.locator("body").get_attribute("data-stage"), "room")
        self.assertEqual(page.locator("#scene canvas").count(), 1)


if __name__ == "__main__":
    unittest.main()
