"""Run with Python, Playwright/Chrome, Pillow and zxing-cpp. No actual printing."""
import base64
import functools
from http.client import HTTPConnection
import json
import sys
import threading
from pathlib import Path

import qr_print as qa
from PIL import Image
import zxingcpp as zx

sys.path.insert(0, str(qa.ROOT))
from tools import mj809

SKU = "SG-47H03K080045"
NAME = "Sản phẩm mẫu có dấu"
KEY = 'saogiay.mj809.usb.v1'


def inspect(data, expected, offset="0", start=0, dx=0, dy=0, advance=0, compact=None, references=None):
    header = f"SIZE 74 mm,50 mm\r\nGAP 0,0\r\nOFFSET {offset} mm\r\n".encode()
    if advance:
        header += f"FEED {advance}\r\n".encode()
    assert data.startswith(header)
    data = data[len(header):]
    slots = [None] * start + expected
    pages = (len(slots) + 3) // 4
    for page in range(pages):
        assert data.startswith(b"CLS\r\n")
        data = data[5:]
        for i, code in enumerate(slots[page * 4:page * 4 + 4]):
            if code is None:
                continue
            x, y = 4 + (i % 2) * 296 + dx, 12 + (i // 2) * 200 + dy
            height = 92 if compact else 176
            if compact:
                y += 92
                assert 100 <= y % 200 <= 108
            prefix = f"BITMAP {x},{y},36,{height},0,".encode()
            assert data.startswith(prefix), data[:30]
            data = data[len(prefix):]
            size = height * 36
            if references is not None:
                assert data[:size] == references[code], (page, i, code)
            image = Image.frombytes("1", (288, height), data[:size]).convert("L")
            decoded = zx.read_barcodes(image, formats=zx.BarcodeFormat.QRCode if compact == "qr" else zx.BarcodeFormat.Code128)
            assert [v.text for v in decoded if v.valid] == [code], (page, i, decoded)
            assert data[size:size+2] == b"\r\n"
            data = data[size+2:]
        assert data.startswith(b"PRINT 1,1\r\n")
        data = data[len(b"PRINT 1,1\r\n"):]
    assert data == b""
    print(len(expected), "labels,", pages, "pages, decoded all 203 dpi, OFFSET", offset, "advance", advance, flush=True)


def restricted(server, origin):
    headers = {"Origin": origin, "X-Sao-Giay": "mj809-v1", "Content-Type": "application/json"}

    def post(payload, **change):
        conn = HTTPConnection("127.0.0.1", server.server_port, timeout=4)
        conn.request("POST", "/v1/labels", json.dumps({"job": payload, "id": "a"*36}),
                     {**headers, **change})
        status = conn.getresponse().status
        conn.close()
        return status

    job = {"offset": 0, "x": 0, "y": 0, "start": 0, "labels": [
        {"bits": base64.b64encode(b"\xfe\xff"*3168).decode(), "count": 1}]}
    assert post(job, Origin="null") == 403
    assert post(job, Host="example.org") == 403
    assert post(job, Origin="https://saogiay-shop.vercel.app.invalid") == 403
    assert post(job, **{"X-Sao-Giay": ""}) == 403
    for bad in ({"profile": "compact4", "advance": 10}, {"profile": "compact4"}, {"profile": "unknown"},
                {"raw": "FEED 100"}, {"offset": "12\r\nPRINT 1,1"}, {"offset": -1},
                {"advance": True}, {"advance": -1}, {"advance": 200}, {"advance": "100\r\nPRINT 1,1"},
                {"x": 5}, {"y": 13}, {"start": 4}, {"labels": []},
                {"labels": [{"bits": "raw", "count": 4}]},
                {"labels": [dict(job["labels"][0], count=501)]}):
        assert post(dict(job, **bad)) == 400
    print("Origin, host, protocol, command injection, bounds OK")


def test_page(p, url, jobs, site, test_port):
    p.set_default_timeout(6000)
    # Never bind the real bridge port or contact a running print service.
    p.add_init_script("""
        const originalFetch = window.fetch.bind(window);
        window.fetch = (url, options) => {
          if (typeof url === 'string' && url.startsWith('http://127.0.0.1:17809/'))
            url = url.replace(':17809/', ':%d/');
          return originalFetch(url, options);
        };
    """ % test_port)
    p.add_init_script("window.printCount=0;window.print=()=>{window.printCount++}")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    # Pair each rendered text string with the exact monochrome pixels sent to the spooler.
    p.add_init_script("""{
      const proto = CanvasRenderingContext2D.prototype;
      const text = proto.fillText, put = proto.putImageData;
      window.proofs = [];
      proto.fillText = function(...a) {
        (this.lines ||= []).push(a[0]);
        return text.apply(this,a);
      };
      proto.putImageData = function(img,...args) {
        if (this.lines && img.width === 288 && img.height === 176) {
          const bytes = new Uint8Array(36*92);
          for (let i=0;i<288*92;i++) if (img.data[i*4]) bytes[i>>3] |= 128>>(i%8);
          proofs.push([this.lines,btoa(String.fromCharCode(...bytes))]);
        }
        return put.call(this,img,...args);
      };
    }""")
    p.goto(url)
    click = lambda t: p.get_by_text(t, exact=True).first.click()
    click("Kho trên máy")

    def add(sku, name):
        click("Thêm thủ công")
        inputs = p.locator("dialog[open] input")
        for i, value in enumerate([sku, name, "20000" if sku == SKU else "35000", "20"]):
            inputs.nth(i).fill(value)
        click("Thêm vào kho")
        p.locator("dialog[open]").wait_for(state="hidden")
    add(SKU, NAME)
    click("In tem")
    click("Chọn tất cả")

    def open_preview(count, compact=False):
        p.locator('.st-line input').first.fill(str(count))
        p.locator('.mj-open').click()
        p.locator('#mj-usb[open]').wait_for()
        if not compact:
            p.locator('#mj-usb [name=layout]').select_option('legacy')
        assert p.locator('#mj-usb [data-send]').is_enabled(), p.locator('#mj-usb').inner_text()

    def close():
        p.locator('#mj-usb [data-close]').click()
        p.locator('#mj-usb').wait_for(state='detached')

    def send():
        before = len(jobs)
        p.locator('#mj-usb [data-send]').evaluate("b=>{b.click();b.click()}")
        try:
            p.locator('#mj-usb [data-message]').filter(has_text="Đã gửi").wait_for()
        except Exception:
            print(p.locator('#mj-usb').inner_text())
            raise
        assert len(jobs) == before + 1
        assert p.locator('#mj-usb [data-send]').is_disabled()
        assert p.evaluate("window.printCount") == 0
        close()
        return jobs[-1]

    click("Mã vạch")  # legacy renderer rejects this SKU, USB must still work
    open_preview(4)
    p.locator('#mj-usb [data-check]').click()
    p.locator('#mj-usb [data-message]').filter(has_text="Đã kết nối").wait_for()
    assert not jobs
    inspect(send(), [SKU] * 4)
    click("Tự động")
    field = lambda key: p.locator(f'#mj-usb [name="{key}"]')
    open_preview(4)
    field("misalignment").select_option("down")
    for invalid in ("0", "25", "-1", "1.25"):
        field("distance").fill(invalid)
        assert p.locator("#mj-usb [data-send]").is_disabled()
    field("distance").fill("10,5")
    assert "14,5 mm" in p.locator("#mj-usb [data-advance]").inner_text()
    p.locator('#mj-usb [data-save]').click()
    assert len(jobs) == 1
    inspect(send(), [SKU]*4, advance=116)
    # A cut through a barcode needs both an artwork correction and a
    # separate stop position. The pre-feed must not be counted twice.
    def cut_trial():
        field("misalignment").select_option("cut")
        assert p.locator("#mj-usb [data-save]").is_disabled()
        assert not field("distance").is_visible()
    def check_trial():
        note = p.locator("#mj-usb [data-advance]").inner_text()
        assert "4,5 mm" in note and "OFFSET thử 12,5 mm" in note, note
        assert p.locator("#mj-usb [data-send]").is_enabled()
    disabled = lambda: p.locator("#mj-usb [data-send]").is_disabled()
    saved = p.evaluate('k=>localStorage.getItem(k)', KEY)
    open_preview(4)
    field("misalignment").select_option("up")
    field("distance").fill("10,5")
    cut_trial()
    assert field("distance").input_value() == ""
    check_trial()
    for key, invalid in (("toGap", ("", "25", "2.5", "4,5", "3.01", "-1")),
                         ("barInset", ("", "6", "0.01", "-1")),
                         ("offset", ("1",)), ("x", ("0.5",)), ("y", ("-1",))):
        old = field(key).input_value()
        for val in invalid:
            field(key).fill(val)
            assert disabled(), (key, val)
        field(key).fill(old)
        check_trial()
    field("first").select_option("1")
    assert disabled()
    field("first").select_option("0")
    check_trial()
    assert len(jobs) == 2
    inspect(send(), [SKU]*4, "12.5", advance=36)
    assert p.evaluate('k=>localStorage.getItem(k)', KEY) == saved
    open_preview(4)
    assert field("misalignment").input_value() == "off"
    assert field("offset").input_value() == "0"
    cut_trial()
    field("barInset").fill("1,1")
    field("toGap").fill("16")
    inspect(send(), [SKU]*4, "12", advance=32)
    open_preview(5)
    cut_trial()
    assert disabled()
    close()
    p.locator('.st-flags input').first.uncheck()
    open_preview(4)
    cut_trial()
    assert disabled()
    close()
    p.locator('.st-flags input').first.check()
    print("One sheet only, cutter trial, rounding and original settings OK", flush=True)
    open_preview(9)
    assert field("misalignment").input_value() == "off" and field("distance").input_value() == ""
    field("misalignment").select_option("up")
    field("distance").fill("2.5")
    inspect(send(), [SKU]*9, advance=20)
    open_preview(5)
    assert field("misalignment").input_value() == "off"
    field("offset").fill("25.5")
    assert p.locator('#mj-usb [data-send]').is_disabled()
    field("offset").fill("12,5")
    field("x").fill("-0,5")
    field("y").fill("1")
    p.locator('#mj-usb [data-save]').click()
    assert json.loads(p.evaluate('k=>localStorage.getItem(k)', KEY)) == {"x":"-0.5","y":"1","offset":"12.5"}
    p.locator('#mj-usb [data-next]').click()
    assert "2/2" in p.locator('#mj-usb [data-count]').inner_text()
    inspect(send(), [SKU] * 5, "12.5", dx=-4, dy=8)
    open_preview(8)
    assert field("offset").input_value() == "12.5"
    field("x").fill("0")
    field("y").fill("0")
    inspect(send(), [SKU] * 8, "12.5")
    open_preview(12)
    inspect(send(), [SKU] * 12, "12.5")
    open_preview(4)
    field("first").select_option("3")
    inspect(send(), [SKU] * 4, "12.5", start=3)
    # The USB dialog must not change the warehouse or the Chrome print flow.
    p.get_by_text("Kho hàng", exact=True).first.click()
    add("4006381333931", "Túi quà")
    click("In tem")
    p.locator('.st-option', has_text="4006381333931").wait_for()
    if p.locator('.st-line').count():
        for _ in range(p.locator('.st-line').count()):
            p.locator('.st-remove').first.click()
    p.locator(".st-line").wait_for(state="detached")
    click("Chọn tất cả")
    p.locator(".st-line").nth(1).wait_for()
    codes = [s.split(" · ")[-1] for s in p.locator(".st-line .st-identity small").all_text_contents()]
    assert set(codes) == {SKU, "4006381333931"}, codes
    open_preview(1)
    field("offset").fill("0")
    inspect(send(), codes)
    for fmt in ("bar", "qr"):
        for count, start in [(2, 0), (3, 0), (6, 0), (10, 0), (3, 1), (3, 2), (3, 3)]:
            p.locator('.st-line input').nth(1).fill("2")
            open_preview(count, True)
            assert field("offset").input_value() == "2"
            field("format").select_option(fmt)
            field("first").select_option(str(start))
            refs = {}
            for lines, bits in p.evaluate("proofs.slice(-2)"):
                code = next(c for c in codes if c in lines)
                assert (NAME if code == SKU else "Túi quà") in lines, lines
                assert ("20.000" if code == SKU else "35.000") in " ".join(lines), lines
                refs[code] = base64.b64decode(bits)
            inspect(send(), [codes[0]]*count + [codes[1]]*2, "2", start=start,
                    compact=fmt, references=refs)
    p.locator('.st-line', has_text="Túi quà").locator('.st-remove').click()
    open_preview(1)
    field("offset").fill("12.5")
    p.locator('#mj-usb [data-save]').click()
    close()
    # Once installed, remove the web origin. Leave only the local test spooler up.
    for _ in range(100):
        if p.evaluate("!!navigator.serviceWorker.controller"):
            break
        p.wait_for_timeout(100)
    assert p.evaluate("!!navigator.serviceWorker.controller")
    site.shutdown()
    site.server_close()
    response = p.reload()
    assert response.from_service_worker
    if not p.locator(".st-review").count():
        click('In tem')
    p.locator('.st-option').first.wait_for()
    if not p.locator('.st-line').count():
        p.locator('.st-option', has_text=SKU).click()
    open_preview(2)
    assert field("offset").input_value() == "12.5"
    inspect(send(), [SKU] * 2, "12.5")
    open_preview(4)
    field("offset").fill("0")
    cut_trial()
    check_trial()
    inspect(send(), [SKU]*4, "12.5", advance=36)
    open_preview(4)
    assert field("offset").input_value() == "12.5"
    assert field("misalignment").input_value() == "off"
    close()
    open_preview(4, True)
    assert field("format").input_value() == "qr"
    inspect(send(), [SKU]*4, "2", compact="qr")
    open_preview(4, True)
    field("format").select_option("bar")
    inspect(send(), [SKU]*4, "2", compact="bar")
    assert not errors, errors
    assert p.locator('.st-option', has_text=SKU).count() == 1
    assert p.locator('.st-option', has_text="4006381333931").count() == 1
    print("Offline reload, retention and simulated local queue OK", flush=True)


def main():
    handler = functools.partial(qa.Handler, directory=str(qa.ROOT))
    jobs = []

    def fake_spool(data):
        if data is None:
            return "USB003"
        jobs.append(data)
        return len(jobs)

    with qa.http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as site:
        origin = f"http://127.0.0.1:{site.server_port}"
        with mj809.LocalServer(fake_spool, origin, port=0) as usb, qa.sync_playwright() as pw:
            qa.HEADERS = [dict(h, value=h["value"].replace(":17809", f":{usb.server_port}"))
                          for h in qa.HEADERS]
            for server in (site, usb):
                threading.Thread(target=server.serve_forever, daemon=True).start()
            restricted(usb, origin)
            assert not jobs
            browser = pw.chromium.launch(channel="chrome")
            try:
                test_page(browser.new_page(), origin + "/", jobs, site, usb.server_port)
            finally:
                browser.close()
                usb.shutdown()
                site.shutdown()


if __name__ == "__main__":
    main()
