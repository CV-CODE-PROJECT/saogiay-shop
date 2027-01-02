import qrcode from './qrcode-v2.0.4.js';
qrcode.stringToBytes = text => Array.from(new TextEncoder().encode(text));
const compactKey = 'saogiay.mj809.compact4.v1';
const compactDefaults = {offset:'2', x:'0', y:'0', format:'bar'};
const compactMode = form => form.elements.layout.value === 'compact4';

// Standalone adapter for the shipped WASM app. Never read or write the shop database.
const API = 'http://127.0.0.1:17809/v1/';
const KEY = 'saogiay.mj809.usb.v1';
const W = 288, H = 176; // 36 × 22 mm at 8 dots/mm
const ROW = 200; // 25 mm pitch
const BAR_TOP = 41; // first black bar on a 176-dot label with a title
const defaults = {offset: '0', x: '0', y: '0'};
let busy = false;

// Code 128 symbol widths, alternating bars/spaces, indexed by symbol value.
// The final seven-width symbol includes the two-module stop bar.
const widths = (`212222 222122 222221 121223 121322 131222 122213 122312 132212 221213
221312 231212 112232 122132 122231 113222 123122 123221 223211 221132
221231 213212 223112 312131 311222 321122 321221 312212 322112 322211
212123 212321 232121 111323 131123 131321 112313 132113 132311 211313
231113 231311 112133 112331 132131 113123 113321 133121 313121 211331
231131 213113 213311 213131 311123 311321 331121 312113 312311 332111
314111 221411 431111 111224 111422 121124 121421 141122 141221 112214
112412 122114 122411 142112 142211 241211 221114 413111 241112 134111
111242 121142 121241 114212 124112 124211 411212 421112 421211 212141
214121 412121 111143 111341 131141 114113 114311 411113 411311 113141
114131 311141 411131 211412 211214 211232 2331112`).split(/\s+/);

function code128(code) {
  if (!/^[ -~]{1,64}$/.test(code))
    throw Error('Code 128 cần mã gồm 1–64 ký tự ASCII in được.');
  // Cheapest suffix in subset B (text) or C (digit pairs).
  const b = [], c = [];
  b[code.length] = c[code.length] = [];
  for (let i = code.length - 1; i >= 0; --i) {
    const text = [code.charCodeAt(i) - 32, ...b[i + 1]];
    const pair = /^\d\d/.test(code.slice(i)) ? [Number(code.slice(i, i + 2)), ...c[i + 2]] : null;
    b[i] = pair && pair.length + 1 < text.length ? [99, ...pair] : text;
    c[i] = pair && pair.length <= text.length + 1 ? pair : [100, ...text];
  }
  const values = c[0].length < b[0].length ? [105, ...c[0]] : [104, ...b[0]];
  const sum = values.reduce((n, value, i) => n + value * (i || 1), 0);
  const pattern = [...values, sum % 103, 106].map(v => widths[v]).join('');
  const modules = Array.from(pattern).reduce((sum, v) => sum + Number(v), 0);
  const unit = Math.floor((W - 8) / (modules + 20)); // >= 10 modules clear on both sides
  if (!unit) throw Error(`Mã ${code} quá dài cho tem rộng 36 mm. Hãy dùng QR.`);
  return {pattern, unit, start: Math.floor((W - unit * modules) / 2)};
}

function makeTile(row, compact, qr) {
  const label = document.createElement('canvas');
  label.width = W;
  label.height = H;
  const ctx = label.getContext('2d', {willReadFrequently: true});
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  function line(text, y, size, weight, crop = false, center = W/2, width = W-12) {
    ctx.font = `${weight} ${size}px "Inter Variable", Arial, sans-serif`;
    if (crop && ctx.measureText(text).width > width) {
      const chars = Array.from(text);
      while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
      text = chars.join('') + '…';
    }
    ctx.fillText(text, center, y, width);
  }
  let unit;
  if (qr) {
    if (new TextEncoder().encode(row.code).length > 128) throw Error('Mã QR quá dài.');
    const symbol = qrcode(0, 'M');
    symbol.addData(row.code, 'Byte');
    symbol.make();
    const n = symbol.getModuleCount();
    unit = Math.floor(92 / (n + 8));
    if (unit < 2) throw Error('Mã quá dài cho QR thu gọn. Hãy dùng mã ngắn hơn.');
    const y0 = Math.floor((92 - n * unit) / 2);
    const x0 = row.title || row.price || row.digits ? y0 + 4 : Math.floor((W - n * unit) / 2);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
      if (symbol.isDark(y,x)) ctx.fillRect(x0+x*unit, y0+y*unit, unit, unit);
    if (row.title) line(row.title, 17, 16, 700, true, 192, 178);
    if (row.digits) line(row.code, 44, 16, 500, false, 192, 178);
    if (row.price) line(row.price, 72, 22, 700, false, 192, 178);
  } else {
    if (row.title) line(row.title, compact ? 12 : 21, compact ? 15 : 17, 700, true);
    if (row.price) line(row.price, compact ? 78 : 151, compact ? 18 : 24, 700,
                        false, compact && row.digits ? 226 : 144, compact && row.digits ? 110 : 276);
    if (row.digits) line(row.code, compact ? 78 : row.price ? 123 : 151, compact ? 15 : 17, 500,
                         false, compact && row.price ? 87 : 144, compact && row.price ? 158 : 276);
    const top = compact ? (row.title ? 25 : 3) : row.title ? BAR_TOP : 12;
    const bottom = compact ? (row.price || row.digits ? 63 : 89) :
      row.digits ? (row.price ? 109 : 136) : (row.price ? 127 : 164);
    const bar = code128(row.code);
    unit = bar.unit;
    let x = bar.start;
    for (let i = 0; i < bar.pattern.length; i++) {
      const w = Number(bar.pattern[i]) * unit;
      if (i % 2 === 0) ctx.fillRect(x, top, w, bottom - top);
      x += w;
    }
  }
  // Preview and job are produced from exactly the same one-bit pixels.
  const image = ctx.getImageData(0, 0, W, H);
  const bytes = new Uint8Array(W * H / 8);
  for (let p = 0; p < W * H; p++) {
    const white = image.data[p * 4] >= 144;
    if (white) bytes[p >> 3] |= 128 >> (p & 7);
    image.data.fill(white ? 255 : 0, p * 4, p * 4 + 3);
  }
  ctx.putImageData(image, 0, 0);
  return {label, bits: btoa(String.fromCharCode(...bytes)), count: row.count, unit};
}

function selection(workspace) {
  const flags = [...workspace.querySelectorAll('.st-flags input')];
  if (flags.length !== 3) throw Error('Không đọc được tùy chọn nội dung tem.');
  const [name, price, digits] = flags.map(box => box.checked);
  const prices = new Map();
  if (price) {
    for (const entry of workspace.querySelectorAll('.st-option[aria-pressed="true"] .st-name')) {
      const text = entry.querySelector('small')?.textContent || '';
      const split = text.lastIndexOf(' · ');
      if (split < 0) continue;
      const key = JSON.stringify([entry.querySelector('strong')?.textContent, text.slice(0, split)]);
      const value = text.slice(split + 3);
      if (prices.has(key) && prices.get(key) !== value) throw Error('Trùng tên và mã nhưng khác giá. Hãy kiểm tra lại.');
      prices.set(key, value);
    }
  }
  const rows = [];
  let total = 0;
  for (const entry of workspace.querySelectorAll('.st-review .st-line')) {
    const input = entry.querySelector('.st-step input');
    const count = Number(input?.value);
    if (!/^\d+$/.test(input?.value) || input.getAttribute('aria-invalid') === 'true' ||
        count < 1 || (total += count) > 500) throw Error('Kiểm tra số tem. Mỗi lần in từ 1 đến 500 tem.');
    const title = entry.querySelector('.st-identity strong')?.textContent;
    // In mixed batches the browser preview adds "QR · " or "EAN-13 · "
    // inline. That prefix belongs to the UI, never to the barcode.
    const field = entry.querySelector('.st-identity small');
    const kind = field?.querySelector('.st-kind');
    const code = kind ? field.textContent.slice(kind.textContent.length).replace(/^ · /, '') : field?.textContent;
    if (!code || !title) throw Error('Không đọc được tên hoặc mã sản phẩm.');
    const value = prices.get(JSON.stringify([title, code]));
    if (price && !value)
      throw Error('Không đọc được giá của ' + title + '. Hãy xóa từ khóa tìm kiếm hoặc bỏ chọn Giá bán.');
    rows.push({title: name ? title : '', code, price: price ? value : '', count, digits});
  }
  if (!rows.length) throw Error('Hãy chọn sản phẩm cần in.');
  return rows;
}

function readSettings(compact) {
  const fallback = compact ? compactDefaults : defaults;
  try {
    const saved = JSON.parse(localStorage.getItem(compact ? compactKey : KEY));
    if (saved && Object.keys(fallback).every(k => typeof saved[k] === 'string')) return saved;
  } catch {}
  return fallback;
}

function calibration(form) {
  const settings = {};
  for (const [key, max] of Object.entries({offset: 25.4, x: .5, y: compactMode(form) ? .5 : 1.5})) {
    const input = form.elements[key];
    const raw = input.value.trim().replace(',', '.');
    const value = Number(raw);
    if (!/^-?\d+(?:\.\d)?$/.test(raw) || value < (key === 'offset' ? 0 : -max) || value > max)
      throw Error(`Kiểm tra ${key.toUpperCase()} theo khoảng ghi bên dưới, tối đa 1 chữ số thập phân.`);
    settings[key] = String(value);
  }
  const dots = v => Math.sign(v) * Math.round(Math.abs(v) * 8);
  return {settings, offset: Math.round(Number(settings.offset) * 10),
          x: dots(settings.x), y: dots(settings.y)};
}

// Only compensate a measured phase error once. On a continuous roll, a
// forward movement of one pitch minus d is equivalent to going back d.
function registration(form) {
  const direction = form.elements.misalignment.value;
  if (direction === 'off') return 0;
  if (!['up', 'down'].includes(direction)) throw Error('Chọn hướng lệch trên tem.');
  const raw = form.elements.distance.value.trim().replace(',', '.');
  const d = Math.round(Number(raw) * 8);
  if (!/^\d+(?:\.\d)?$/.test(raw) || d <= 0 || d >= ROW)
    throw Error('Nhập độ lệch lớn hơn 0 và nhỏ hơn 25 mm, tối đa 1 chữ số thập phân.');
  return direction === 'down' ? ROW - d : d;
}

const describeAdvance = dots => (dots / 8).toLocaleString('vi-VN') + ' mm';

// The last strip starts at the previous cut. Measure towards the next gap.
// Moving paper before printing shifts BOTH the artwork and the final cut.
// Only the remaining distance belongs in OFFSET. This trial assumes a
// stationary 25 mm pitch and an initial print with zero offsets.
function printPlan(form, count, hasTitles) {
  const {offset, x, y} = calibration(form);
  const start = Number(form.elements.first.value);
  if (compactMode(form)) return {offset,x,y,start,advance:0,trial:false};
  if (form.elements.misalignment.value !== 'cut')
    return {offset, x, y, start, advance: registration(form), trial: false};
  if (count !== 4 || start !== 0 || !hasTitles)
    throw Error('Để thử đường cắt, chọn đúng 4 tem, Ô 1 và bật Tên hàng.');
  if (offset || x || y)
    throw Error('Chỉ dùng khi bản lỗi đã in với OFFSET, X và Y đều bằng 0.');
  function measurement(field) {
    const raw = field.value.trim().replace(',', '.');
    if (!/^\d+(?:\.\d)?$/.test(raw) || Number(raw) >= ROW / 8)
      throw Error('Nhập số đo từ 0 đến dưới 25 mm, tối đa 1 chữ số thập phân.');
    return Math.round(Number(raw) * 8);
  }
  const advance = BAR_TOP - measurement(form.elements.barInset);
  const remaining = measurement(form.elements.toGap) - advance;
  if (advance < 0 || remaining <= 0)
    throw Error('Kiểm tra hai số đo. Chế độ này dùng khi mã vạch sát mép trên và dao cắt sớm.');
  return {offset: Math.round(remaining * 10 / 8), x, y, start, advance, trial: true};
}

function describeTrial(plan) {
  return `Đẩy trước ${describeAdvance(plan.advance)} một lần · OFFSET thử ${(plan.offset / 10).toLocaleString('vi-VN')} mm.`;
}

async function request(path, body) {
  const headers = {'X-Sao-Giay': 'mj809-v1'};
  if (body) headers['Content-Type'] = 'application/json';
  let response, data;
  try {
    response = await fetch(API + path, {
      method: body ? 'POST' : 'GET', headers,
      body: body ? JSON.stringify(body) : undefined,
      mode: 'cors', cache: 'no-store', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(body ? 25000 : 6000)
    });
    data = await response.json();
  } catch {
    throw Error(body ? 'Chưa rõ máy đã nhận lệnh chưa. Kiểm tra hàng đợi trước khi in lại.'
      : 'Chưa kết nối. Mở tiện ích Sao Giấy MJ809 trên Windows và cho phép Chrome kết nối cục bộ.');
  }
  if (!response.ok) throw Error(data.error || 'Tiện ích từ chối yêu cầu.');
  if (body ? !Number.isInteger(data.job) : data.version !== 1 || !/^USB\d+$/.test(data.port))
    throw Error('Phản hồi không hợp lệ. Kiểm tra tiện ích và hàng đợi MJ809.');
  return data;
}

function openUSB(workspace) {
  if (busy || document.getElementById('mj-usb')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'mj-usb';
  dialog.setAttribute('aria-labelledby', 'mj-title');
  dialog.innerHTML = `
    <form autocomplete="off">
      <header><div><h2 id="mj-title">In USB MJ809</h2>
        <span>4 tem · 74 × 50 mm · Continuous</span></div>
        <button type="button" data-close aria-label="Đóng cửa sổ in USB">×</button></header>
      <div class="mj-content">
        <div class="mj-layout">
          <label>Bố cục<select name="layout"><option value="compact4">Lần 4 · Thu gọn</option><option value="legacy">Cũ · Code 128</option></select></label>
          <label>Loại mã<select name="format"><option value="bar">Code 128</option><option value="qr">QR</option></select></label>
        </div>
        <div class="mj-proof">
          <canvas width="592" height="400" aria-label="Trang in gồm hai cột và hai hàng"></canvas>
          <div class="mj-pages"><button type="button" data-prev aria-label="Trang trước">‹</button>
            <strong data-count></strong><button type="button" data-next aria-label="Trang sau">›</button></div>
        </div>
        <div class="mj-controls">
          <label>Ô đầu<select name="first"><option value="0">Ô 1</option><option value="1">Ô 2</option>
            <option value="2">Ô 3</option><option value="3">Ô 4</option></select></label>
          <label><span data-offset-label>OFFSET (mm)</span><input name="offset" inputmode="decimal" maxlength="5"></label>
          <label>Dịch X (mm)<input name="x" inputmode="decimal" maxlength="5"></label>
          <label>Bù Y (mm)<input name="y" inputmode="decimal" maxlength="5"></label>
        </div>
        <p>OFFSET từ 0 đến 25,4 mm điều chỉnh điểm dừng giấy. X ±0,5 mm. <span data-range></span> Số dương dịch sang phải hoặc xuống dưới.</p>
        <div class="mj-register">
          <label>Căn giấy một lần
            <select name="misalignment">
              <option value="off">Không đẩy bù</option>
              <option value="cut">Máy cắt ngang mã vạch</option>
              <option value="down">Nội dung đang lệch xuống</option>
              <option value="up">Nội dung đang lệch lên</option>
            </select>
          </label>
          <label data-distance hidden>Độ lệch (mm)
            <input name="distance" inputmode="decimal" maxlength="4" placeholder="0" autocomplete="off">
          </label>
          <div data-cut hidden>
            <p>Chỉ thử khi vạch sát mép trên, tên hàng bị mất và dao cắt xuyên qua mã. Giữ nguyên giấy sau bản lỗi. Không nhấn FEED.</p>
            <label>Mép trên tem → đầu vạch (mm)
              <input name="barInset" inputmode="decimal" maxlength="4" value="0,6">
            </label>
            <label>Mép cắt trên → giữa khe đầu tiên (mm)
              <input name="toGap" inputmode="decimal" maxlength="4" value="17">
            </label>
            <p>Đo theo chiều đọc chữ. Dùng tem nguyên ở giữa cho số đo đầu. Hai số điền sẵn là ước lượng. Chỉ thử 1 trang, không lưu cấu hình.</p>
          </div>
          <p data-advance aria-live="polite"></p>
        </div>
        <p data-tip></p>
        <button type="button" data-check>Kiểm tra kết nối USB</button>
        <details><summary>Kết nối lần đầu trên Windows</summary>
          <p>Mở tiện ích Sao Giấy MJ809 trên máy cắm USB. Nếu Chrome hỏi, cho phép truy cập mạng cục bộ. Giữ cửa sổ tiện ích chạy khi in. Cần driver TSC TTP-245.</p>
          <a href="https://github.com/CV-CODE-PROJECT/saogiay-shop/blob/main/tools/MJ809.md" target="_blank" rel="noopener noreferrer">Hướng dẫn mở tiện ích</a>
        </details>
        <p role="status" aria-live="polite" data-message></p>
      </div>
      <footer><button type="button" class="button secondary" data-save>Lưu cấu hình</button>
        <button type="button" class="button primary" data-send disabled>In qua USB</button></footer>
    </form>`;
  document.body.append(dialog);
  const find = sel => dialog.querySelector(sel);
  const form = find('form'), send = find('[data-send]'), message = find('[data-message]');
  const paper = find('canvas'), g = paper.getContext('2d');
  const previous = find('[data-prev]'), next = find('[data-next]');
  function restore() {
    const saved = readSettings(compactMode(form));
    for (const k of Object.keys(defaults)) form.elements[k].value = saved[k];
    form.elements.format.value = compactMode(form) && saved.format === 'qr' ? 'qr' : 'bar';
    form.elements.misalignment.value = 'off';
  }
  restore();
  const initial = workspace.querySelector('#st-start')?.value;
  form.elements.first.value = ['0','1','2','3'].includes(initial) ? initial : '0';
  let snapshot, tiles = [], slots = [], page = 0, ready = false, sent = false, hasTitles = false;
  const plan = () => printPlan(form, slots.length, hasTitles);
  const say = (text, error = false) => {
    message.textContent = text;
    message.classList.toggle('mj-error', error);
    if (text) message.scrollIntoView({block:'nearest'});
  };
  function draw() {
    send.disabled = true;
    const compact = compactMode(form);
    form.elements.format.disabled = !compact || busy || sent;
    find('.mj-register').hidden = compact;
    find('[data-range]').textContent = compact ? 'Bù Y ±0,5 mm trên nền +11 mm. Không đẩy bù trước. Xem trước đã tính bù vị trí giấy.' : 'Y ±1,5 mm.';
    const correcting = form.elements.misalignment.value !== 'off';
    const trial = form.elements.misalignment.value === 'cut';
    find('[data-distance]').hidden = !correcting || trial;
    find('[data-cut]').hidden = !trial;
    find('[data-save]').disabled = trial || busy || sent;
    find('[data-offset-label]').textContent = trial ? 'OFFSET gốc' : 'OFFSET (mm)';
    const note = find('[data-advance]');
    note.textContent = '';
    g.fillStyle = '#e3ebf8';
    g.fillRect(0, 0, paper.width, paper.height);
    const start = Number(form.elements.first.value);
    const pages = Math.ceil((slots.length + start) / 4);
    page = Math.max(0, Math.min(page, pages - 1));
    previous.disabled = !page;
    next.disabled = page + 1 >= pages;
    find('[data-count]').textContent = ready ? `${slots.length} tem · Trang ${page + 1}/${pages}` : 'Xem trước';
    if (!ready) return;
    try {
      const {x,y} = calibration(form);
      for (let i = 0; i < 4; i++) {
        const tile = slots[page * 4 + i - start];
        const x0 = 4 + (i % 2) * 296, y0 = (ROW - H) / 2 + (i >> 1) * ROW;
        g.fillStyle = 'white';
        g.fillRect(x0, y0, W, H);
        if (tile) {
          g.save();
          g.beginPath();
          g.rect(x0, y0, W, H);
          g.clip();
          if (compact) g.drawImage(tile.label, 0,0,W,92, x0+x, y0+4+y, W,92);
          else g.drawImage(tile.label, x0 + x, y0 + y);
          g.restore();
        }
      }
      if (!busy && !sent)
        send.textContent = trial ? 'Thử cắt · In 4 tem' :
          correcting ? `Căn & in ${slots.length} tem` : `In ${slots.length} tem USB`;
      if (correcting && !sent) {
        try {
          const job = plan();
          note.textContent = trial ? describeTrial(job) :
            `Đẩy trước ${describeAdvance(job.advance)} một lần khi in. Có thể bỏ qua một hàng. Không lưu mức bù này.`;
        } catch (error) {
          note.textContent = error.message;
          return;
        }
      }
      send.disabled = busy || sent || find('[data-check]').disabled;
    } catch (error) { say(error.message, true); }
  }
  function save() {
    const {settings} = calibration(form);
    if (compactMode(form)) settings.format = form.elements.format.value;
    try { localStorage.setItem(compactMode(form) ? compactKey : KEY, JSON.stringify(settings)); }
    catch { throw Error('Chrome không cho lưu cấu hình. Hãy kiểm tra dung lượng lưu trữ trên máy.'); }
  }
  find('[data-close]').onclick = () => { if (!busy) dialog.close(); };
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => dialog.remove();
  form.onsubmit = e => e.preventDefault();
  previous.onclick = () => { page--; draw(); };
  next.onclick = () => { page++; draw(); };
  form.oninput = event => {
    if (event.target === form.elements.layout) restore();
    if (event.target === form.elements.layout || event.target === form.elements.format) {
      refresh();
      return;
    }
    const changedMode = event.target === form.elements.misalignment;
    if (changedMode) form.elements.distance.value = '';
    if (ready && !sent) say('');
    draw();
    if (changedMode && form.elements.misalignment.value === 'cut')
      find('.mj-register').scrollIntoView({block:'nearest'});
  };
  find('[data-check]').onclick = async event => {
    if (!ready || sent || busy) return;
    const button = event.currentTarget;
    button.disabled = true;
    send.disabled = true;
    say('Đang kiểm tra MJ809…');
    try {
      const {port,features} = await request('status');
      if (compactMode(form) && !features?.includes('compact4'))
        throw Error('Cần mở lại tiện ích MJ809 phiên bản mới. Chưa gửi lệnh in.');
      say(`Đã kết nối MJ809 · ${port}. Chưa gửi lệnh in.`);
    } catch (error) { say(error.message, true); }
    finally {
      button.disabled = false;
      draw();
    }
  };
  find('[data-save]').onclick = () => {
    try {
      save();
      if (ready && !sent) say('Đã lưu cấu hình riêng cho bố cục này.');
    } catch (error) { say(error.message, true); }
  };
  send.onclick = async () => {
    if (busy || sent || !ready || send.disabled) return;
    busy = true;
    let posted = false;
    const controls = [...form.querySelectorAll('button, input, select')];
    try {
      const current = plan();
      const {offset,x,y,start,advance,trial} = current;
      const job = {offset,x,y,start,labels: tiles.map(({bits,count}) => ({bits,count}))};
      if (compactMode(form)) job.profile = 'compact4';
      if (advance) job.advance = advance;
      const id = crypto.randomUUID();
      if (!trial) save();
      for (const ctl of controls) ctl.disabled = true;
      say('Đang kiểm tra kết nối USB…');
      const {port,features} = await request('status');
      if (job.profile && !features?.includes(job.profile))
        throw Error('Cần mở lại tiện ích MJ809 phiên bản mới. Chưa gửi lệnh in.');
      if (advance && !features?.includes('advance-once'))
        throw Error('Hãy mở lại tiện ích MJ809 đã cập nhật trước khi căn giấy. Chưa gửi lệnh in.');
      if (!dialog.isConnected || !workspace.isConnected || JSON.stringify(selection(workspace)) !== snapshot)
        throw Error('Danh sách đã thay đổi. Đóng và mở lại bản xem trước.');
      say('Đang gửi đến MJ809…');
      posted = true;
      const result = await request('labels', {id, job});
      const extra = trial ? ' ' + describeTrial(current) + ' Chưa lưu. Kiểm tra cả hai hàng và đường cắt trước khi in tiếp.' :
        advance ? ` Đã yêu cầu đẩy trước ${describeAdvance(advance)} một lần.` : '';
      say(`Đã gửi ${result.labels} tem · ${result.pages} trang đến ${port}. Lệnh #${result.job}.` + extra);
    } catch (error) {
      say(error.message, true);
    } finally {
      busy = false;
      // After POST the outcome may be ambiguous. Never automatically repeat it.
      sent = posted;
      for (const ctl of controls) ctl.disabled = false;
      if (posted) {
        form.elements.misalignment.value = 'off';
        form.elements.distance.value = '';
        send.textContent = 'Đã gửi yêu cầu';
        for (const ctl of form.querySelectorAll('input,select,[data-save],[data-check]')) ctl.disabled = true;
      }
      draw();
    }
  };
  dialog.showModal();
  function refresh() {
    ready = false;
    slots = [];
    say('');
    try {
      const rows = selection(workspace);
      snapshot = JSON.stringify(rows);
      hasTitles = rows.every(row => !!row.title);
      tiles = rows.map(row => makeTile(row, compactMode(form), form.elements.format.value === 'qr'));
      slots = tiles.flatMap(t => Array(t.count).fill(t));
      find('[data-tip]').textContent = tiles.some(t => t.unit === 1)
        ? 'Mã dài dùng vạch rộng tối thiểu 1 chấm. Hãy quét thử trước khi in nhiều.' : '';
      ready = true;
    } catch (error) { say(error.message, true); }
    find('[data-check]').hidden = !ready;
    draw();
  }
  refresh();
}

function attach() {
  const workspace = document.querySelector('.st-workspace');
  const actions = workspace?.querySelector('.st-review .st-actions');
  if (!actions || actions.querySelector('.mj-open')) return;
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'button mj-open';
  open.textContent = 'In USB MJ809 · Code 128 / QR · 74 × 50';
  open.setAttribute('aria-haspopup', 'dialog');
  open.onclick = () => openUSB(workspace);
  actions.append(open);
}

const root = document.getElementById('root');
if (root) {
  new MutationObserver(attach).observe(root, {childList: true, subtree: true});
  attach();
}
