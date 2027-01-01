import {labelPdf} from './label-pdf-f842fd808cd8.js';

// Ship the print rules and controls together so they also work on a cold or offline load.
const styles = document.createElement('style');
styles.textContent = `
.thermal {margin-top:12px; font-size:14px; gap:10px}
.thermal [hidden] {display:none!important}
.thermal fieldset {display:block; padding:0; margin:0; border:0; min-width:0}
.thermal label {display:grid; gap:5px; font-weight:600; min-width:0}
.thermal input,.thermal select {width:100%; min-width:0; padding:9px; font:inherit; font-size:16px; border:1px solid #bbc9db; border-radius:8px; background:white}
.thermal-grid {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:12px 0}
.thermal summary,.thermal button {cursor:pointer; color:var(--brand); font-weight:600}
.thermal button {padding:5px 0; background:none; border:none; font-size:14px}
.thermal p {margin:6px 0; font-weight:600; line-height:1.5}
.thermal small {display:block; color:#475569; line-height:1.5; font-size:13px}
.thermal summary {padding:6px 0}
.thermal-size {align-items:end}
.thermal button.thermal-center {min-height:42px; border:1px solid #c9d7eb; border-radius:8px}
.thermal details[open] {padding-bottom:8px; border-bottom:1px solid #dce3ef}
.thermal [data-invalid] {color:#b2243e}
.compact-label {padding:8px}
.compact-label svg, #thermal-pages {display:none}
.thermal-preview {width:100%;background:#e3eaf4; border-radius:8px; max-width:300px; margin:12px auto 0; overflow:hidden}
.thermal-row {position:relative; width:100%; overflow:hidden}
.thermal-preview .thermal-row > div {position:absolute; background:white; border-radius:6px; box-shadow:0 0 0 1px #cad4df}
.thermal-row svg {position:absolute; display:block; max-width:none; max-height:none; padding:0; margin:0; border:0; transform:none}
.thermal-tools {display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:4px 12px}
.thermal button:disabled {color:#64748b; cursor:default}
.thermal-list {max-height:120px; overflow:auto; overflow-wrap:anywhere; padding:0 0 0 28px; margin:4px 0}
.thermal-list button {margin-left:10px}
@media screen and (max-height:820px) {
  .thermal-preview {max-width:258px}
  .thermal-grid {margin:9px 0}
}
@media print {
  .thermal, body:has(#thermal-pages:not(:empty)) > :not(#thermal-pages),
  body:has(#thermal-pages:not(:empty)) dialog.printable[open] {display:none!important}
  body:has(#thermal-pages:not(:empty)), html:has(#thermal-pages:not(:empty)), #thermal-pages:not(:empty) {
    display:block!important; margin:0!important; padding:0!important; border:0;
    min-height:0; min-width:0; height:auto; width:auto; overflow:visible!important; background:white;
    transform:none; zoom:1; line-height:0;
  }
  #thermal-pages .thermal-row {box-sizing:border-box; margin:0; padding:0; border:0; break-inside:avoid}
  #thermal-pages .thermal-row + .thermal-row {break-before:page}
}
`;
const paper = document.createElement('style');
document.head.append(styles, paper);
const pages = document.createElement('div');
pages.id = 'thermal-pages';
pages.setAttribute('aria-hidden', 'true');
document.body.append(pages);

const stock = {roll: 74, width: 36, height: 22, gap: 1, rowGap: 4, feed: 'sensor'};
const key = 'saogiay.mj809.v2';
const mm = value => Number(value.toFixed(2)).toLocaleString('vi-VN');

function savedStock() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && typeof saved === 'object') return {...stock, ...saved};
    // Replace the first release's automatic 64 mm default, keeping custom stock.
    const old = JSON.parse(localStorage.getItem('saogiay.mj809.v1'));
    if (old && (old.roll !== 64 || old.width !== 30 || old.height !== 20 || old.gap !== 2))
      return {...stock, ...old};
  } catch {} // Printing still works with storage disabled.
  return stock;
}

function clearPages() {
  pages.replaceChildren();
  paper.textContent = '';
}


// Keep single-row stock settings separate from this fixed 74 mm roll.
const layoutKey = 'saogiay.mj809.layout';
const quad = {roll: 74, width: 36, height: 22, gap: 1, rowGap: 4, feed: 'continuous'};
function getLayout(saved) {
  const defaultRoll = ['roll','width','height','gap','rowGap'].every(k => saved[k] === quad[k]);
  const layout = {mode: defaultRoll ? 'quad' : 'pair', dx: 0, dy: 0, size: 20};
  try {
    const stored = JSON.parse(localStorage.getItem(layoutKey));
    if (stored?.mode === 'pair' || stored?.mode === 'quad') layout.mode = stored.mode;
    if ([20,18,16,14].includes(stored?.size)) layout.size = stored.size;
    for (const key of ['dx','dy']) {
      const limit = key === 'dx' ? 8 : (quad.height + quad.rowGap - layout.size) / 2;
      if (Number.isFinite(stored?.[key]) && Math.abs(stored[key]) <= limit)
        layout[key] = Number(stored[key].toFixed(1));
    }
  } catch {}
  return layout;
}
// Only retain explicitly collected codes in this open warehouse. No inventory writes.
const batch = new Map();
let owner, account;

function setup(label) {
  const button = label.closest('dialog').querySelector('.form-actions .primary');
  const source = label.querySelector('svg');
  if (!source || !button) return;
  const code = label.querySelector('.break-code')?.textContent;
  const form = document.createElement('form');
  form.className = 'thermal';
  form.innerHTML = `
    <label>Mẫu in<select name="mode">

      <option value="quad">MJ809 · 2 hàng × 2 tem</option>
      <option value="pair">MJ809 · 1 hàng × 2 tem</option>
      <option value="original">Tem đơn có tên và giá (mẫu cũ)</option>
    </select></label>
    <fieldset>
      <div class="thermal-preview" role="img"></div>
      <div class="thermal-tools thermal-nav" hidden>
        <button type="button">Trang trước</button>
        <span aria-live="polite"></span>
        <button type="button">Trang sau</button>
      </div>
      <div class="thermal-grid">
        <label>Số tem của mã này<input type="number" name="qty" min="1" max="500" value="4" required></label>
        <label>Bắt đầu từ<select name="start"></select></label>
      </div>
      <p role="status"></p>
      <div class="thermal-tools">
        <button type="button" class="thermal-pdf">Tải PDF</button>
        <button type="button" class="thermal-add">Gom mã này</button>
      </div>
      <fieldset class="thermal-batch" hidden>
        <label>In theo<select name="scope">
          <option value="single">Chỉ mã sản phẩm đang mở</option>
          <option value="batch">Danh sách đã gom · mỗi mã 1 tem</option>
        </select></label>
        <details><summary></summary>
          <small>Mở Tem QR của sản phẩm khác để gom thêm. Danh sách tạm mất khi tải lại trang.</small>
          <ol class="thermal-list"></ol>
          <button type="button" class="thermal-clear">Bỏ toàn bộ danh sách</button>
        </details>
      </fieldset>
      <fieldset class="thermal-position">
        <details><summary>Căn vị trí QR (mm)</summary>
          <small>Tem 36 × 22 mm · Khe ngang 1 mm · Khe giữa hai hàng 4 mm.</small>
          <div class="thermal-grid">
            <label>Dịch ngang<input name="dx" type="number" min="-8" max="8" step="0.1" required>
              <small>− sang trái, + sang phải</small></label>
            <label>Dịch dọc<input name="dy" type="number" min="-6" max="6" step="0.1" required>
              <small>− lên trên, + xuống dưới</small></label>
          </div>
          <div class="thermal-grid thermal-size">
            <label>Cạnh QR<select name="size">
              <option value="20">20 mm</option><option value="18">18 mm</option><option value="16">16 mm</option><option value="14">14 mm</option>
            </select></label>
            <button type="button" class="thermal-center">Đặt lại vị trí</button>
          </div>
          <small>Cạnh QR gồm cả viền trắng. Nếu mã in lệch phải 2 mm, nhập −2 ở ô Dịch ngang.</small>
        </details>
      </fieldset>
      <fieldset class="thermal-stock">
      <details><summary>Kích thước giấy (mm)</summary>
        <div class="thermal-grid">
          <label>Rộng cả cuộn<input name="roll" type="number" min="20" max="220" step="0.1" required></label>
          <label>Rộng mỗi tem<input name="width" type="number" min="10" max="100" step="0.1" required></label>
          <label>Cao mỗi tem<input name="height" type="number" min="10" max="100" step="0.1" required></label>
          <label>Khe giữa 2 cột<input name="gap" type="number" min="0" max="20" step="0.1" required></label>
          <label>Khe giữa 2 hàng<input name="rowGap" type="number" min="0" max="20" step="0.1" required></label>
          <label>Chế độ giấy<select name="feed">
            <option value="sensor">Dò khe (Gap)</option>
            <option value="continuous">Liên tục</option>
          </select></label>
        </div>
        <small class="thermal-measures"></small>
        <button type="button">Dùng mẫu 74 mm · Tem 36 × 22 mm</button>
      </details>

      </fieldset>
      <small class="thermal-guide"></small>
    </fieldset>`;
  label.after(form);
  const fields = form.elements;
  const preview = form.querySelector('.thermal-preview');
  const nav = form.querySelector('.thermal-nav');
  const [prev, next] = nav.querySelectorAll('button');
  const status = form.querySelector('p');
  const guide = form.querySelector('.thermal-guide');
  const measures = form.querySelector('.thermal-measures');
  const settings = form.querySelector('fieldset');
  const correction = form.querySelector('.thermal-position');
  const dimensions = form.querySelector('.thermal-stock');
  const download = form.querySelector('.thermal-pdf');
  const add = form.querySelector('.thermal-add');
  const group = form.querySelector('.thermal-batch');
  const list = group.querySelector('ol');
  let job;
  function updateBatch() {
    group.hidden = !batch.size;
    if (!batch.size) fields.scope.value = 'single';
    add.hidden = !code;
    add.disabled = batch.has(code) || batch.size >= 500;
    add.textContent = batch.has(code) ? 'Đã gom mã này' : 'Gom mã này';
    group.querySelector('summary').textContent = 'Đã gom ' + batch.size + ' mã';
    list.replaceChildren();
    for (const value of batch.keys()) {
      const item = document.createElement('li');
      item.textContent = value;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Bỏ';
      remove.onclick = () => { batch.delete(value); updateBatch(); render(); };
      item.append(remove);
      list.append(item);
    }
  }
  add.onclick = () => {
    batch.set(code, source.cloneNode(true));
    fields.scope.value = 'batch';
    updateBatch();
    render();
  };
  group.querySelector('.thermal-clear').onclick = () => { batch.clear(); updateBatch(); render(); };
  updateBatch();
  const saved = savedStock();
  const layout = getLayout(saved);
  fields.mode.value = layout.mode;

  function setStock(values) {
    for (const [name, fallback] of Object.entries(stock)) {
      fields[name].value = values[name] ?? fallback;
    }
  }

  function setMode() {
    const four = fields.mode.value === 'quad';
    const active = fields.mode.value !== 'original';
    settings.hidden = settings.disabled = !active;
    correction.hidden = correction.disabled = !four;
    dimensions.hidden = dimensions.disabled = four;
    label.classList.toggle('compact-label', active);
    const positions = four ? ['Trên trái', 'Trên phải', 'Dưới trái', 'Dưới phải'] : ['Tem trái', 'Tem phải'];
    fields.start.replaceChildren(...positions.map((name, index) => new Option(name, index)));
    fields.qty.value = positions.length;
  }

  function render() {
    job = null;
    const mode = fields.mode.value;
    const four = mode === 'quad';
    clearPages();
    preview.replaceChildren();
    nav.hidden = true;
    prev.onclick = next.onclick = null;
    button.disabled = download.disabled = false;
    if (mode === 'original') return;
    const codes = fields.scope.value === 'batch' && batch.size ? [...batch.values()] : null;
    fields.qty.disabled = fields.qty.parentElement.hidden = !!codes;

    const number = name => fields[name].valueAsNumber;
    const media = four ? quad : {
      width: number('width'), height: number('height'), gap: number('gap'),
      roll: number('roll'), rowGap: number('rowGap'), feed: fields.feed.value
    };
    const {width, height, gap, roll, rowGap, feed} = media;
    const margin = (roll - 2 * width - gap) / 2;
    const qty = codes ? codes.length : number('qty'), start = Number(fields.start.value);
    const columns = 2, rows = four ? 2 : 1;
    const slots = columns * rows;
    const pageCount = Math.ceil((qty + start) / slots);
    const pitch = Number((height + rowGap).toFixed(1));
    const sensor = feed === 'sensor';
    // Continuous paper includes a half-gap above & below the label grid.
    // With sensor feed, the driver advances across the trailing gap.
    const pageHeight = sensor ? height : pitch * rows;
    const size = four ? Number(fields.size.value) : Math.min(width, height) - 2;
    const dx = four ? number('dx') : 0, dy = four ? number('dy') : 0;
    const maxY = Math.min(6, (pitch - size) / 2);
    let error = '';
    if (!codes && !fields.qty.validity.valid) error = 'Nhập số tem từ 1 đến 500.';
    else if (four && !fields.dx.validity.valid) error = 'Dịch ngang tối đa 8 mm, mỗi bước 0,1 mm.';
    else if (four && (!fields.dy.validity.valid || Math.abs(dy) > maxY))
      error = `Dịch dọc tối đa ${mm(maxY)} mm. Chọn cạnh QR nhỏ hơn nếu cần dịch thêm.`;
    else if (!form.checkValidity() || !size) error = 'Kiểm tra lại kích thước giấy và mã QR.';
    else if (margin < -0.0001) error = 'Cuộn giấy cần rộng ít nhất ' + mm(2 * width + gap) + ' mm.';
    status.toggleAttribute('data-invalid', !!error);
    if (error) {
      button.disabled = download.disabled = true;
      status.textContent = error;
      measures.textContent = guide.textContent = '';
      return;
    }

    if (four) Object.assign(layout, {dx, dy, size});
    layout.mode = mode;
    try {
      if (!four) localStorage.setItem(key, JSON.stringify(media));
      localStorage.setItem(layoutKey, JSON.stringify(layout));
    } catch {}

    measures.textContent = `Lề mỗi bên ${mm(Math.max(0, margin))} mm · Đầu và cuối hàng ${mm(rowGap / 2)} mm · Bước giấy ${mm(pitch)} mm.`;
    const paperSize = `${mm(roll)} × ${mm(pageHeight)} mm`;
    status.textContent = `${qty} tem${codes ? ' từ danh sách' : ''} · ${pageCount} trang · Khổ ${paperSize}`;
    const instructions = sensor
      ? `Chọn Gap, đặt khe ${mm(rowGap)} mm trong trình điều khiển.`
      : 'Continuous · không cộng thêm khe · Feed Offset 0 mm · Post-Print Action None.';
    guide.textContent = `${instructions} Chọn ${paperSize}, 100%, 1 bản, không lề, tắt đầu và chân trang.`;
    if (Math.abs(dy) > (height - size) / 2)
      guide.textContent += ' Viền trắng vượt mép tem. Chỉ dùng để bù lệch máy đã đo.';
    if ((codes || [source]).some(svg => size * 203 / 25.4 < svg.viewBox.baseVal.width * 3))
      guide.textContent += ' Mã dày, hãy quét thử một tem trước khi in nhiều.';
    paper.textContent = `@page {size: ${roll}mm ${pageHeight}mm; margin: 0}`;

    // Millimetres from the top left, in row-major order. No filled placeholders.
    const sheets = Array.from({length: pageCount}, () => []);
    const cells = Array.from({length: slots}, (_, slot) => ({
      x: margin + width / 2 + (slot % columns) * (width + gap),
      y: (sensor ? height : pitch) / 2 + Math.floor(slot / columns) * pitch,
    }));
    for (let i = 0; i < qty; i++) {
      const slot = i + start;
      const cell = cells[slot % slots];
      sheets[Math.floor(slot / slots)].push({
        svg: codes ? codes[i] : source, x: cell.x + dx, y: cell.y + dy
      });
    }
    job = {roll, pageHeight, size, sheets};

    function makePage(marks, sample) {
      const sheet = document.createElement('div');
      sheet.className = 'thermal-row';
      const horizontal = n => sample ? (n / roll * 100) + '%' : n + 'mm';
      const vertical = n => sample ? (n / pageHeight * 100) + '%' : n + 'mm';
      if (sample) {
        sheet.style.aspectRatio = roll + ' / ' + pageHeight;
        for (const {x, y} of cells) {
          const outline = document.createElement('div');
          Object.assign(outline.style, {
            left: horizontal(x - width / 2), top: vertical(y - height / 2),
            width: horizontal(width), height: vertical(height)
          });
          sheet.append(outline);
        }
      } else {
        sheet.style.width = horizontal(roll);
        sheet.style.height = vertical(pageHeight);
      }
      for (const {svg, x, y} of marks) {
        const qr = svg.cloneNode(true);
        qr.setAttribute('aria-hidden', 'true');
        Object.assign(qr.style, {
          left: horizontal(x - size / 2), top: vertical(y - size / 2),
          width: horizontal(size), height: vertical(size)
        });
        sheet.append(qr);
      }
      return sheet;
    }
    function showPage(index) {
      preview.replaceChildren(makePage(sheets[index], true));
      preview.setAttribute('aria-label', 'Xem trước trang tem ' + (index + 1));
      nav.hidden = pageCount === 1;
      nav.querySelector('span').textContent = (index + 1) + ' / ' + pageCount;
      prev.disabled = index === 0;
      next.disabled = index === pageCount - 1;
      prev.onclick = () => showPage(index - 1);
      next.onclick = () => showPage(index + 1);
    }
    showPage(0);
    pages.replaceChildren(...sheets.map(sheet => makePage(sheet, false)));
  }

  download.onclick = () => {
    if (!job) return;
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(labelPdf(job));
      link.download = 'SaoGiay-QR-' + job.roll + 'x' + job.pageHeight + 'mm.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      guide.textContent = 'Không thể tạo PDF trực tiếp. Dùng In tem QR và chọn Lưu dưới dạng PDF.';
    }
  };

  activePrint = {button, valid: () => !!job || fields.mode.value === 'original', last: -Infinity};

  form.oninput = event => {
    if (event.target === fields.mode) setMode();
    render();
  };
  form.onsubmit = event => event.preventDefault();
  dimensions.querySelector('button').onclick = () => { setStock(stock); render(); };
  correction.querySelector('button').onclick = () => {
    fields.dx.value = fields.dy.value = 0;
    render();
  };
  fields.dx.value = layout.dx;
  fields.dy.value = layout.dy;
  fields.size.value = layout.size;
  setStock(saved);
  setMode();
  render();
}

// The static release mounts and removes its product dialog dynamically.
let current, activePrint;
// The WASM app handles clicks during capture on #root, before the target button.
// Let that handler call print once, and leave all non-label actions alone.
document.addEventListener('click', event => {
  if (!activePrint?.button.contains(event.target)) return;
  const now = performance.now();
  if (!activePrint.valid() || now - activePrint.last < 800) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  activePrint.last = now;
}, true);
document.addEventListener('keydown', event => {
  if (activePrint && !activePrint.valid() && (event.ctrlKey || event.metaKey) && event.key?.toLowerCase() === 'p') {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
function syncDialog() {
  const warehouse = document.querySelector('#root .warehouse');
  const identity = warehouse?.querySelector('.account-copy')?.textContent;
  if (warehouse !== owner || identity !== account) {
    batch.clear();
    owner = warehouse;
    account = identity;
  }
  const label = document.querySelector('dialog.printable .label-print');
  if (label === current) return;
  current = label;
  activePrint = null;
  clearPages();
  if (label) setup(label);
}
new MutationObserver(syncDialog).observe(document.querySelector('#root'), {childList:true, subtree:true});
syncDialog();
