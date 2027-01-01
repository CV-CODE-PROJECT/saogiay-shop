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
.thermal-row > div {position:absolute; background:white}
.thermal-preview .thermal-row > div {border-radius:6px; box-shadow:0 0 0 1px #cad4df}
.thermal-row svg {position:absolute; display:block; height:auto; transform:translate(-50%,-50%)}
@media screen and (max-height:820px) {
  .thermal-preview {max-width:258px}
  .thermal-grid {margin:9px 0}
}
@media print {
  .thermal, body:has(#thermal-pages:not(:empty)) > :not(#thermal-pages),
  body:has(#thermal-pages:not(:empty)) dialog.printable[open] {display:none!important}
  body:has(#thermal-pages:not(:empty)), html:has(#thermal-pages:not(:empty)) {
    margin:0; padding:0; min-height:0; height:auto; overflow:visible; background:white;
  }
  #thermal-pages {display:block}
  #thermal-pages .thermal-row {height:100vh; break-inside:avoid}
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
    if (saved) return saved;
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
    for (const key of ['dx','dy','size']) {
      if (Number.isFinite(stored?.[key])) layout[key] = stored[key];
    }
  } catch {}
  return layout;
}
function setup(label) {
  const button = label.closest('dialog').querySelector('.form-actions .primary');
  const source = label.querySelector('svg');
  if (!source || !button) return;
  const form = document.createElement('form');
  form.className = 'thermal';
  form.innerHTML = `
    <label>Mẫu in<select name="mode">

      <option value="quad">MJ809 · 2 hàng × 2 tem</option>
      <option value="pair">MJ809 · 1 hàng × 2 tem</option>
      <option value="original">Tem đơn có tên và giá (mẫu cũ)</option>
    </select></label>
    <fieldset>
      <div class="thermal-preview" role="img" aria-label="Xem trước trang tem đầu tiên"></div>
      <div class="thermal-grid">
        <label>Số tem<input type="number" name="qty" min="1" max="500" value="4" required></label>
        <label>Bắt đầu từ<select name="start"></select></label>
      </div>
      <p role="status"></p>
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
  const status = form.querySelector('p');
  const guide = form.querySelector('.thermal-guide');
  const measures = form.querySelector('.thermal-measures');
  const settings = form.querySelector('fieldset');
  const correction = form.querySelector('.thermal-position');
  const dimensions = form.querySelector('.thermal-stock');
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
    const mode = fields.mode.value;
    const four = mode === 'quad';
    clearPages();
    preview.replaceChildren();
    button.disabled = false;
    if (mode === 'original') return;

    const number = name => fields[name].valueAsNumber;
    const media = four ? quad : {
      width: number('width'), height: number('height'), gap: number('gap'),
      roll: number('roll'), rowGap: number('rowGap'), feed: fields.feed.value
    };
    const {width, height, gap, roll, rowGap, feed} = media;
    const margin = (roll - 2 * width - gap) / 2;
    const qty = number('qty'), start = Number(fields.start.value);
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
    if (!fields.qty.validity.valid) error = 'Nhập số tem từ 1 đến 500.';
    else if (four && !fields.dx.validity.valid) error = 'Dịch ngang tối đa 8 mm, mỗi bước 0,1 mm.';
    else if (four && (!fields.dy.validity.valid || Math.abs(dy) > maxY))
      error = `Dịch dọc tối đa ${mm(maxY)} mm. Chọn cạnh QR nhỏ hơn nếu cần dịch thêm.`;
    else if (!form.checkValidity() || !size) error = 'Kiểm tra lại kích thước giấy và mã QR.';
    else if (margin < -0.0001) error = 'Cuộn giấy cần rộng ít nhất ' + mm(2 * width + gap) + ' mm.';
    status.toggleAttribute('data-invalid', !!error);
    if (error) {
      button.disabled = true;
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
    status.textContent = `${qty} tem · ${pageCount} trang · Khổ ${paperSize}`;
    const instructions = sensor
      ? `Chọn Gap, đặt khe ${mm(rowGap)} mm trong trình điều khiển.`
      : 'Chọn giấy liên tục (Continuous). Khe đã tính trong khổ in.';
    guide.textContent = `${instructions} In 100%, không lề, tắt đầu và chân trang.`;
    if (size * 8 < source.viewBox.baseVal.width * 3)
      guide.textContent += ' Mã dày, hãy quét thử một tem trước khi in nhiều.';
    paper.textContent = `@page {size: ${roll}mm ${pageHeight}mm; margin: 0}`;

    // The preview includes the stock outline. Print only the QR codes.
    function makePage(page, sample) {
      const sheet = document.createElement('div');
      sheet.className = 'thermal-row';
      const span = sample ? rows * pitch : pageHeight;
      if (sample) sheet.style.aspectRatio = roll + ' / ' + span;
      for (let slot = 0; slot < slots; slot++) {
        const index = page * slots + slot - start;
        const occupied = index >= 0 && index < qty;
        if (!occupied && !sample) continue;
        const cell = document.createElement('div');
        const x = margin + (slot % columns) * (width + gap);
        const y = (span - (rows - 1) * pitch - height) / 2 + Math.floor(slot / columns) * pitch;
        cell.style.left = x / roll * 100 + '%';
        cell.style.top = y / span * 100 + '%';
        cell.style.width = width / roll * 100 + '%';
        cell.style.height = height / span * 100 + '%';
        if (occupied) {
          const qr = source.cloneNode(true);
          qr.setAttribute('aria-hidden', 'true');
          qr.style.width = size / width * 100 + '%';
          // Offset the mark in mm while preserving its square shape and quiet zone.
          qr.style.left = (width / 2 + dx) / width * 100 + '%';
          qr.style.top = (height / 2 + dy) / height * 100 + '%';
          cell.append(qr);
        }
        sheet.append(cell);
      }
      return sheet;
    }
    preview.append(makePage(0, true));
    const printPages = document.createDocumentFragment();
    for (let i = 0; i < pageCount; i++) printPages.append(makePage(i, false));
    pages.append(printPages);
  }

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
  fields.size.value = [20,18,16,14].includes(layout.size) ? layout.size : 20;
  setStock(saved);
  setMode();
  render();
}

// The static release mounts and removes its product dialog dynamically.
let current;
new MutationObserver(() => {
  const label = document.querySelector('dialog.printable .label-print');
  if (label === current) return;
  current = label;
  clearPages();
  if (label) setup(label);
}).observe(document.querySelector('#root'), {childList:true, subtree:true});
