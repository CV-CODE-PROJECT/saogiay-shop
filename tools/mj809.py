"""Sao Giấy MJ809. Run on Windows with Python 3.10+, no third-party modules."""
import base64
import ctypes as C
from ctypes import wintypes as W
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import socket
import sys
from threading import Lock, Thread
import time

SITE = "https://saogiay-shop.vercel.app"
PORT = 17809
PRINTER = "MJ809 Series Label Printer"
TITLE = "Sao Giấy · MJ809 USB"
MAX_BYTES = 4_400_000
TILE = 36 * 176  # bitmap width in bytes, height in dots
ROW_DOTS = 200   # 25 mm centre to centre on the 74 × 50 mm roll


class PrintError(Exception):
    """A message safe to display to the operator."""


def integer(value, lo, hi):
    if type(value) is not int or not lo <= value <= hi:
        raise ValueError("range")
    return value


def tspl(job):
    """Accept only fixed-size monochrome tiles, never a caller-supplied command."""
    required = {"start", "offset", "x", "y", "labels"}
    if not isinstance(job, dict) or set(job) not in (required, required | {"advance"}, required | {"profile"}):
        raise ValueError("schema")
    # Optional one-time registration, in dots. Never reuse it on another page.
    advance = integer(job.get("advance", 0), 0, ROW_DOTS - 1)
    start = integer(job["start"], 0, 3)
    offset = integer(job["offset"], 0, 254)  # tenths of a mm
    x = integer(job["x"], -4, 4)
    y = integer(job["y"], -12, 12)
    compact = "profile" in job
    if compact and (job["profile"] != "compact4" or abs(y) > 4):
        raise ValueError("profile")
    labels = job["labels"]
    if type(labels) is not list or not 1 <= len(labels) <= 500:
        raise ValueError("labels")
    slots = [None] * start
    for item in labels:
        if type(item) is not dict or set(item) != {"count", "bits"}:
            raise ValueError("tile")
        count = integer(item["count"], 1, 500)
        if len(slots) - start + count > 500:
            raise ValueError("too many")
        if not isinstance(item["bits"], str) or len(item["bits"]) != TILE * 4 // 3:
            raise ValueError("tile length")
        tile = base64.b64decode(item["bits"], validate=True)
        if len(tile) != TILE or min(tile) == max(tile):
            raise ValueError("empty")
        # Trial 4 adds 88 dots to the 12-dot margin. Only use the remaining
        # half-row. Never rotate a price or code across a product boundary.
        if compact and (tile[92*36:] != b"\xff" * (84*36) or min(tile) == 255):
            raise ValueError("compact height")
        slots.extend([tile] * count)
    # Continuous. No calibration, cutter, tear, sensor-distance or SET commands.
    mm = str(offset // 10) + (f".{offset % 10}" if offset % 10 else "")
    out = bytearray(f"SIZE 74 mm,50 mm\r\nGAP 0,0\r\nOFFSET {mm} mm\r\n", "ascii")
    if advance:
        out.extend(f"FEED {advance}\r\n".encode("ascii"))
    for page in range(0, len(slots), 4):
        out.extend(b"CLS\r\n")
        for i, tile in enumerate(slots[page:page + 4]):
            if tile is not None:
                left = 4 + x + (i % 2) * 296
                top = (ROW_DOTS - 176) // 2 + y + (i // 2) * ROW_DOTS
                height = 176
                if compact:
                    top += 88 + 4  # 4 dots of adjustment space on each side
                    height = 92
                    tile = tile[:36 * height]
                out.extend(f"BITMAP {left},{top},36,{height},0,".encode("ascii"))
                out.extend(tile)
                out.extend(b"\r\n")
        out.extend(b"PRINT 1,1\r\n")
    return bytes(out), len(slots) - start, (len(slots) + 3) // 4


class PrinterInfo(C.Structure):
    _fields_ = [(name, W.LPWSTR) for name in ("server", "name", "share", "port", "driver",
                "comment", "location")] + [("mode", C.c_void_p)] + [
        (name, W.LPWSTR) for name in ("separator", "processor", "datatype", "parameters")
    ] + [("security", C.c_void_p)] + [(name, W.DWORD) for name in (
        "attributes", "priority", "default_priority", "start", "until", "status", "jobs", "ppm")]


class Document(C.Structure):
    _fields_ = [("name", W.LPWSTR), ("output", W.LPWSTR), ("datatype", W.LPWSTR)]


def checked(result):
    if not result:
        raise C.WinError(C.get_last_error())
    return result


def usb_present(port):
    # Match the live USBPRINT child of this MJ809, not just an installed queue.
    cfg = C.WinDLL("cfgmgr32", use_last_error=True)
    size = W.ULONG()
    flags = 0x101  # CM_GETIDLIST_FILTER_ENUMERATOR | CM_GETIDLIST_FILTER_PRESENT
    if cfg.CM_Get_Device_ID_List_SizeW(C.byref(size), "USBPRINT", flags) or not 1 <= size.value < 1000000:
        return False
    devices = C.create_unicode_buffer(size.value)
    if cfg.CM_Get_Device_ID_ListW("USBPRINT", devices, size, flags):
        return False
    return any(device.upper().startswith("USBPRINT\\DATONGSMARTDP320") and
               device.upper().endswith(port.upper()) for device in devices[:].split("\0"))


def spool(data=None):
    """None only inspects the device. A submitted batch is never retried."""
    dll = C.WinDLL("winspool.drv", use_last_error=True)
    ptr, num, handle = C.c_void_p, W.DWORD, W.HANDLE

    def api(name, *args, result=W.BOOL):
        f = getattr(dll, name)
        f.argtypes, f.restype = args, result
        return f

    open_printer = api("OpenPrinterW", W.LPWSTR, ptr, ptr)
    get_printer = api("GetPrinterW", handle, num, ptr, num, ptr)
    start = api("StartDocPrinterW", handle, num, ptr, result=num)
    begin_page = api("StartPagePrinter", handle)
    write = api("WritePrinter", handle, ptr, num, ptr)
    end_page = api("EndPagePrinter", handle)
    finish = api("EndDocPrinter", handle)
    abort = api("AbortPrinter", handle)
    close = api("ClosePrinter", handle)
    h, size = handle(), num()
    checked(open_printer(PRINTER, C.byref(h), None))
    active = False
    try:
        get_printer(h, 2, None, 0, C.byref(size))
        if not C.sizeof(PrinterInfo) <= size.value < 8_000_000:
            raise PrintError("Không đọc được trạng thái MJ809.")
        buf = C.create_string_buffer(size.value)
        checked(get_printer(h, 2, buf, size, C.byref(size)))
        info = PrinterInfo.from_buffer(buf)
        if (info.name != PRINTER or not re.fullmatch(r"USB\d+", info.port or "")
                or info.driver != "TSC TTP-245" or (info.processor or "").lower() != "winprint"
                or info.attributes & 0x400 or not usb_present(info.port)):
            raise PrintError("Không tìm thấy MJ809 ở cổng USB với driver TSC TTP-245.")
        if info.status or info.jobs:
            raise PrintError("MJ809 chưa sẵn sàng. Kiểm tra máy và hàng đợi trước khi in.")
        if data is None:
            return info.port
        doc = Document("Sao Giay - MJ809 74x50", None, "RAW")
        job_id = checked(start(h, 1, C.byref(doc)))
        active = True
        checked(begin_page(h))
        written = num()
        checked(write(h, data, len(data), C.byref(written)))
        if written.value != len(data):
            raise PrintError("Chưa gửi đủ dữ liệu. Kiểm tra máy trước khi thử lại.")
        checked(end_page(h))
        checked(finish(h))
        active = False
        return job_id
    finally:
        if active:
            abort(h)
        close(h)


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def __init__(self, backend, origin=SITE, port=PORT):
        self.backend = backend
        self.origin = origin
        self.lock = Lock()
        self.recent = {}
        self.last = "Chưa gửi lệnh in."
        super().__init__(("127.0.0.1", port), Handler)

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def submit(self, uid, job):
        data, labels, pages = tspl(job)
        if not self.lock.acquire(blocking=False):
            raise PrintError("Đang gửi một lệnh khác. Vui lòng kiểm tra hàng đợi.")
        try:
            now = time.monotonic()
            self.recent = {k: v for k, v in self.recent.items() if v > now}
            key = hashlib.sha256(data).digest()
            if uid in self.recent or key in self.recent:
                raise PrintError("Lệnh trùng. Đã bỏ qua để tránh in hai lần.")
            self.recent[uid] = now + 600
            self.recent[key] = now + 4
            job_id = self.backend(data)
            self.last = f"Đã gửi lệnh #{job_id} · {labels} tem · {pages} trang."
            return dict(job=job_id, labels=labels, pages=pages)
        finally:
            self.lock.release()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Do not log inventory, request bodies or identifiers.

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def reply(self, code, body=None):
        payload = json.dumps(body, ensure_ascii=False).encode() if body else b""
        self.send_response(code)
        if code != 403:
            self.send_header("Access-Control-Allow-Origin", self.server.origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Sao-Giay")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def dispatch(self):
        if (self.headers.get_all("Host") != [f"127.0.0.1:{self.server.server_port}"]
                or self.headers.get_all("Origin") != [self.server.origin]
                or self.path not in ("/v1/status", "/v1/labels")):
            return self.reply(403)
        if self.command == "OPTIONS":
            return self.reply(204)
        if self.headers.get_all("X-Sao-Giay") != ["mj809-v1"]:
            return self.reply(403)
        try:
            if self.command == "GET" and self.path == "/v1/status":
                return self.reply(200, dict(port=self.server.backend(None), version=1,
                                            features=["advance-once", "compact4"]))
            if (self.command != "POST" or self.path != "/v1/labels"
                    or self.headers.get_all("Content-Type") != ["application/json"]
                    or self.headers.get("Transfer-Encoding") is not None
                    or len(self.headers.get_all("Content-Length", [])) != 1):
                return self.reply(400)
            length = integer(int(self.headers["Content-Length"]), 1, MAX_BYTES)
            raw = self.rfile.read(length)
            if len(raw) != length:
                return self.reply(400)
            body = json.loads(raw)
            if (type(body) is not dict or set(body) != {"id", "job"}
                    or not isinstance(body["id"], str)
                    or not re.fullmatch(r"[0-9a-f-]{36}", body["id"])):
                return self.reply(400)
            result = self.server.submit(body["id"], body["job"])
        except (ValueError, TypeError, RecursionError):
            return self.reply(400, dict(error="Dữ liệu tem không hợp lệ."))
        except PrintError as exc:
            return self.reply(409, dict(error=str(exc)))
        except OSError:
            return self.reply(503, dict(error="Lỗi kết nối MJ809. Kiểm tra máy và hàng đợi trước khi in lại."))
        self.reply(200, result)

    do_GET = do_POST = do_OPTIONS = dispatch


def existing_window(minimized):
    """A manual launch restores our Tk window, a login launch leaves it alone."""
    user = C.WinDLL("user32", use_last_error=True)
    user.FindWindowW.argtypes = [W.LPCWSTR, W.LPCWSTR]
    user.FindWindowW.restype = W.HWND
    window = user.FindWindowW("TkTopLevel", TITLE)
    if not window:
        return False
    if not minimized:
        user.ShowWindowAsync.argtypes = [W.HWND, C.c_int]
        user.SetForegroundWindow.argtypes = [W.HWND]
        user.ShowWindowAsync(window, 9)  # SW_RESTORE
        user.SetForegroundWindow(window)
    return True


def main():
    if sys.platform != "win32":
        raise SystemExit("MJ809 cần Windows.")
    minimized = "--minimized" in sys.argv[1:]
    if existing_window(minimized):
        return
    import tkinter as tk
    from tkinter import messagebox, ttk
    root = tk.Tk()
    root.title(TITLE)
    root.resizable(False, False)
    root.withdraw()
    try:
        server = LocalServer(spool)
    except OSError:
        messagebox.showerror("Sao Giấy", "Tiện ích đã mở hoặc cổng 17809 đang được sử dụng.")
        root.destroy()
        return
    frame = ttk.Frame(root, padding=22)
    frame.pack()
    ttk.Label(frame, text="Sao Giấy   ·   MJ809 USB", font=("Segoe UI", 15, "bold")).pack(anchor="w")
    ttk.Label(frame, text="Mở In tem → In USB MJ809 trên saogiay-shop.vercel.app.\n"
              "Thu nhỏ cửa sổ này khi bán hàng. Đóng để dừng kết nối.", padding=(0, 10)).pack(anchor="w")
    message = ttk.Label(frame)
    message.pack(anchor="w")
    controls = ttk.Frame(frame, padding=(0, 16, 0, 0))
    controls.pack(fill="x")

    def stop():
        if server.lock.locked():
            return
        root.destroy()

    def update():
        message.config(text=server.last)
        root.after(750, update)

    root.protocol("WM_DELETE_WINDOW", stop)
    ttk.Button(controls, text="Thu nhỏ", command=root.iconify).pack(side="left")
    ttk.Button(controls, text="Dừng", command=stop).pack(side="right")
    Thread(target=server.serve_forever, daemon=True).start()
    update()
    if minimized:
        root.iconify()
    else:
        root.deiconify()
    root.mainloop()
    server.shutdown()
    server.server_close()


if __name__ == "__main__":
    main()
