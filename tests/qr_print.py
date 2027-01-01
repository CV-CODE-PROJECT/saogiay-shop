"""End-to-end checks using Chrome, Poppler, Pillow and zxing-cpp. No printer access."""
import argparse
import csv
import functools
import http.server
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile
import threading

from PIL import Image
from playwright.sync_api import sync_playwright
import zxingcpp

ROOT = Path(__file__).resolve().parents[1]
HEADERS = json.loads((ROOT / "vercel.json").read_text())["headers"][0]["headers"]
DPI = 203
CASES = {4: 1, 5: 2, 8: 2, 12: 3}
CENTERS = [(18.5, 13), (55.5, 13), (18.5, 39), (55.5, 39)]


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        for h in HEADERS:
            self.send_header(h["key"], h["value"])
        super().end_headers()


def measure(path, expected, rows, *, exact, start=0, dx=0, dy=0, size=20):
    count = math.ceil((start + len(expected)) / 4)
    info = subprocess.check_output(["pdfinfo", "-f", "1", "-l", str(count), str(path)])
    assert int(re.search(rb"Pages:\s+(\d+)", info)[1]) == count
    dimensions = re.findall(rb"size:\s+([.\d]+) x ([.\d]+) pts", info)
    assert len(dimensions) == count, info
    with tempfile.TemporaryDirectory() as tmp:
        prefix = Path(tmp) / "qr"
        subprocess.run(["pdftoppm", "-r", str(DPI), "-png", str(path), str(prefix)], check=True)
        for page, (w, h) in enumerate(dimensions):
            width, height = float(w) * 25.4 / 72, float(h) * 25.4 / 72
            assert max(abs(width - 74), abs(height - 52)) < (0.001 if exact else 0.25)
            file = next(p for p in prefix.parent.glob("qr-*.png") if int(p.stem[3:]) == page + 1)
            im = Image.open(file).convert("L")
            for slot, (cx, cy) in enumerate(CENTERS):
                index = page * 4 + slot - start
                left, top = (slot % 2) * (im.width // 2), (slot // 2) * (im.height // 2)
                right = im.width if slot % 2 else im.width // 2
                bottom = im.height if slot >= 2 else im.height // 2
                crop = im.crop((left, top, right, bottom))
                bounds = crop.point(lambda value: 255 if value < 128 else 0).getbbox()
                if index < 0 or index >= len(expected):
                    assert bounds is None, (path, page, slot, bounds)
                    continue
                assert bounds, (path, page, slot)
                found = zxingcpp.read_barcodes(crop, formats=zxingcpp.BarcodeFormat.QRCode)
                assert [f.text for f in found] == [expected[index]], (path, page, slot, found)
                x1, y1, x2, y2 = bounds
                x = (left + (x1 + x2) / 2) * 25.4 / DPI
                y = (top + (y1 + y2) / 2) * 25.4 / DPI
                error = math.hypot(x - cx - dx, y - cy - dy)
                assert error < 0.5, (path, page, slot, x, y, error)
                # Test codes are version 1 (21 modules plus 4 white modules each side).
                for length in (x2 - x1, y2 - y1):
                    assert abs(length * 25.4 / DPI * 29 / 21 - size) < 0.5
                rows.append([path.name, page + 1, slot + 1, found[0].text,
                             *[round(v, 4) for v in (width, height, x, y, error)]])


def run(ctx, url, out, rows):
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(8000)
    # Count real application invocations without opening any system print dialogs.
    p.add_init_script("window.calls=0; window.print=()=>{window.calls++}")
    p.goto(url)

    def click(text):
        p.get_by_text(text, exact=True).first.click()

    def field(name):
        return p.locator(f'.thermal [name="{name}"]')

    def enter():
        p.get_by_text("Kho trên máy", exact=True).first.wait_for()
        if not p.locator(".warehouse").count():
            click("Kho trên máy")
        p.locator(".warehouse").wait_for()
        for _ in range(100):
            if p.evaluate("!!navigator.serviceWorker.controller"):
                break
            p.wait_for_timeout(100)
        assert p.evaluate("!!navigator.serviceWorker.controller")

    def open_qr(i):
        title = f"Bút mẫu {i}"
        if not p.get_by_text(title, exact=True).count():
            p.locator('button.bare[aria-label="Trang 2"]' if i < 3 else 'button.bare[aria-label="Trang 1"]').click()
        click(title)
        click("Tem QR")
        p.locator(".thermal").wait_for()

    def close_qr():
        click("Quay lại")
        p.locator('dialog[open] [aria-label="Đóng"]').first.click()
        p.locator("dialog[open]").wait_for(state="hidden")
        assert not p.locator("#thermal-pages svg").count()

    def check(label, codes, **opts):
        count = len(codes)
        slots = opts.get("start", 0)
        pages = math.ceil((slots + count) / 4)
        if not slots and count in CASES:
            assert pages == CASES[count]
        assert p.locator("#thermal-pages .thermal-row").count() == pages
        assert p.locator("#thermal-pages svg").count() == count
        preview = p.locator(".thermal-preview .thermal-row").evaluate("""sheet=>{
          const box=sheet.getBoundingClientRect();
          return [...sheet.querySelectorAll('svg')].map(svg=>{
            const r=svg.getBoundingClientRect();
            return [(r.x-box.x+r.width/2)*74/box.width,(r.y-box.y+r.height/2)*52/box.height,
                    r.width*74/box.width,r.height*52/box.height,svg.querySelector('path').getAttribute('d')]
          })
        }""")
        assert len(preview) == min(count, 4 - slots)
        for i, (x, y, w, h, path) in enumerate(preview):
            cx, cy = CENTERS[i + slots]
            assert abs(x - cx - opts.get("dx", 0)) < 0.05 and abs(y - cy - opts.get("dy", 0)) < 0.05
            assert max(abs(w - opts.get("size", 20)), abs(h - opts.get("size", 20))) < 0.05
            assert path == p.locator("#thermal-pages path").nth(i).get_attribute("d")
        for page in range(1, pages):
            p.locator(".thermal-nav button").last.click()
            paths = "els=>els.map(e=>e.getAttribute('d'))"
            assert p.locator(".thermal-preview path").evaluate_all(paths) == (
                p.locator("#thermal-pages .thermal-row").nth(page).locator("path").evaluate_all(paths)
            )
        assert p.locator(".thermal-nav button").last.is_disabled()
        # Separate intentional jobs, then issue a rapid double-click on each.
        p.wait_for_timeout(810)
        before = p.evaluate("calls")
        p.locator("dialog .form-actions .primary").dblclick()
        assert p.evaluate("calls") == before + 1
        printed = out / f"{label}-chrome.pdf"
        p.pdf(path=printed, prefer_css_page_size=True, scale=1, display_header_footer=False)
        measure(printed, codes, rows, exact=False, **opts)
        direct = out / f"{label}-app.pdf"
        with p.expect_download() as download:
            click("Tải PDF")
        download.value.save_as(direct)
        measure(direct, codes, rows, exact=True, **opts)
        print(label, count, "QR /", pages, "pages OK", flush=True)

    enter()
    codes = [f"SG-TEST-{i:03}" for i in range(1, 13)]
    for i, code in enumerate(codes, 1):
        click("Thêm thủ công")
        inputs = p.locator("dialog[open] input")
        for j, value in enumerate([code, f"Bút mẫu {i}", "5000", "15"]):
            inputs.nth(j).fill(value)
        click("Thêm vào kho")
        p.locator("dialog[open]").wait_for(state="hidden")

    for mode in ("online", "offline"):
        if mode == "offline":
            ctx.set_offline(True)
            response = p.reload()
            assert response.from_service_worker and not p.evaluate("navigator.onLine")
            enter()
            p.get_by_text("Bút mẫu 12", exact=True).wait_for()
        else:
            assert p.evaluate("navigator.onLine")
        for i in range(1, 13):
            open_qr(i)
            assert field("mode").input_value() == "quad"
            click("Gom mã này")
            assert p.locator(".thermal-add").is_disabled()
            if i in CASES:
                assert p.locator(".thermal-list li").count() == i
                check(f"{mode}-{i}", codes[:i])
            close_qr()
        open_qr(12)
        field("scope").select_option("single")
        for count in CASES:
            field("qty").fill(str(count))
            check(f"{mode}-copies-{count}", [codes[-1]] * count)
        close_qr()

    open_qr(12)
    field("qty").fill("0")
    assert p.locator(".thermal-pdf").is_disabled()
    assert p.locator(".form-actions .primary").is_disabled()
    assert not p.locator("#thermal-pages svg").count()
    field("qty").fill("5")
    field("start").select_option("3")
    click("Căn vị trí QR (mm)")
    field("dx").fill("-1.5")
    field("dy").fill("0.8")
    check("offset", [codes[-1]] * 5, start=3, dx=-1.5, dy=0.8)
    field("dy").fill("3.1")
    assert p.locator(".form-actions .primary").is_disabled()
    p.reload()
    enter()
    p.get_by_text("Bút mẫu 12", exact=True).wait_for()
    open_qr(12)
    assert field("dx").input_value() == "-1.5" and field("dy").input_value() == "0.8"
    assert not p.locator(".thermal-list li").count()
    click("Căn vị trí QR (mm)")
    click("Đặt lại vị trí")
    assert field("dx").input_value() == field("dy").input_value() == "0"
    field("mode").select_option("pair")
    assert "74 × 22 mm" in p.locator(".thermal p").inner_text()
    click("Kích thước giấy (mm)")
    field("feed").select_option("continuous")
    assert "74 × 26 mm" in p.locator(".thermal p").inner_text()
    field("mode").select_option("original")
    assert not p.locator("#thermal-pages svg").count()
    assert p.locator(".label-print svg").is_visible()
    close_qr()
    click("Bán hàng")
    p.locator("main button").filter(has_text="Bút mẫu 12").first.click()
    p.locator("main button").filter(has_text="Thu tiền").click()
    click("Vừa đủ")
    click("Xác nhận đã thu tiền")
    p.get_by_text("15 → 14", exact=True).wait_for()
    before = p.evaluate("calls")
    click("In")
    assert p.evaluate("calls") == before + 1
    assert not p.locator("#thermal-pages svg").count()
    receipt = p.pdf(prefer_css_page_size=True)
    assert b"/MediaBox [0 0 210 147" not in receipt
    assert not errors, errors
    print("Legacy layouts, correction persistence, stock and POS OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    results = []
    handler = functools.partial(Handler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel="chrome")
        print("Chrome", browser.version, flush=True)
        try:
            run(browser.new_context(), f"http://127.0.0.1:{server.server_port}/", args.output, results)
        finally:
            browser.close()
            server.shutdown()
    with (args.output / "measurements.csv").open("w", newline="", encoding="utf8") as file:
        writer = csv.writer(file)
        writer.writerow(["file", "page", "slot", "decoded", "width_mm", "height_mm", "x_mm", "y_mm", "error_mm"])
        writer.writerows(results)
    print(len(results), "decoded. Max center error (mm)", max(r[-1] for r in results))
