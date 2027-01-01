// Ship the print rules and controls together so they also work on a cold or offline load.
const styles = document.createElement('style');
styles.textContent = `
.thermal {margin-top:14px; font-size:14px}
.thermal fieldset {padding:0; margin:0; border:0; min-width:0}
.thermal label {display:grid; gap:5px; font-weight:600; min-width:0}
.thermal input,.thermal select {width:100%; min-width:0; padding:9px; font:inherit; font-size:16px; border:1px solid #bbc9db; border-radius:8px; background:white}
.thermal-grid {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:12px 0}
.thermal summary,.thermal button {cursor:pointer; color:var(--brand); font-weight:600}
.thermal button {padding:5px 0; background:none; border:none; font-size:14px}
.thermal p {margin:10px 0 4px; font-weight:600; line-height:1.5}
.thermal small {display:block; color:#475569; line-height:1.5; font-size:13px}
.thermal details[open] {padding-bottom:8px; border-bottom:1px solid #dce3ef}
.thermal [data-invalid] {color:#b2243e}
.compact-label {padding:10px}
.compact-label svg, #thermal-pages {display:none}
.thermal-preview {background:#e3eaf4; border-radius:8px; margin-top:12px; overflow:hidden}
.thermal-row {position:relative; width:100%; overflow:hidden}
.thermal-row > div {position:absolute; display:grid; place-items:center; grid-template-columns:100%; grid-template-rows:100%; background:white}
.thermal-preview .thermal-row > div {border-radius:6px; box-shadow:0 0 0 1px #cad4df}
.thermal-row svg {display:block; height:auto; max-height:100%}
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

function setup(label) {
  const button = label.closest('dialog').querySelector('.form-actions .primary');
  const source = label.querySelector('svg');
  if (!source || !button) return;
  const form = document.createElement('form');
  form.className = 'thermal';
  form.innerHTML = `
    <label>Mẫu in<select name="mode">
      <option value="pair">MJ809 · 2 tem QR mỗi hàng</option>
      <option value="original">Tem đơn có tên và giá (mẫu cũ)</option>
    </select></label>
    <fieldset>
      <div class="thermal-preview" role="img" aria-label="Xem trước hàng tem đầu tiên"></div>
      <div class="thermal-grid">
        <label>Số tem<input type="number" name="qty" min="1" max="500" value="2" required></label>
        <label>Bắt đầu từ<select name="start"><option value="0">Tem trái</option><option value="1">Tem phải</option></select></label>
      </div>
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
      <p role="status"></p>
      <small class="thermal-guide"></small>
    </fieldset>`;
  label.after(form);
  const fields = form.elements;
  const preview = form.querySelector('.thermal-preview');
  const status = form.querySelector('p');
  const guide = form.querySelector('.thermal-guide');
  const measures = form.querySelector('.thermal-measures');
  const settings = form.querySelector('fieldset');
  function setStock(values) {
    for (const [name, fallback] of Object.entries(stock)) {
      fields[name].value = values[name] ?? fallback;
    }
    render();
  }

  function render() {
    const active = fields.mode.value === 'pair';
    settings.hidden = settings.disabled = !active;
    label.classList.toggle('compact-label', active);
    clearPages();
    preview.replaceChildren();
    button.disabled = false;
    if (!active) return;

    const number = name => fields[name].valueAsNumber;
    const width = number('width'), height = number('height');
    const gap = number('gap'), roll = number('roll'), rowGap = number('rowGap');
    const margin = (roll - 2 * width - gap) / 2;
    const qty = number('qty'), start = Number(fields.start.value);
    const feed = fields.feed.value;
    const invalid = !form.checkValidity() || margin < -0.0001;
    status.toggleAttribute('data-invalid', invalid);
    if (invalid) {
      button.disabled = true;
      measures.textContent = guide.textContent = '';
      status.textContent = margin < -0.0001
        ? 'Cuộn giấy cần rộng ít nhất ' + mm(2 * width + gap) + ' mm để đủ hai tem và khe giữa.'
        : 'Kiểm tra kích thước và số tem (1–500).';
      return;
    }
    try { localStorage.setItem(key, JSON.stringify({width, height, gap, roll, rowGap, feed})); } catch {}

    // A sensor advances over the gap itself. Continuous media needs the gap
    // in the page height, split before and after the printed label.
    const pitch = Number((height + rowGap).toFixed(1));
    const sensor = feed === 'sensor';
    const pageHeight = sensor ? height : pitch;
    const rows = Math.ceil((qty + start) / 2);
    const size = Math.min(width, height) - 2;
    measures.textContent = `Lề mỗi bên ${mm(Math.max(0, margin))} mm · Đầu và cuối hàng ${mm(rowGap / 2)} mm · Bước giấy ${mm(pitch)} mm.`;
    status.textContent = `${qty} tem · ${rows} hàng · Mỗi tem ${mm(width)} × ${mm(height)} mm`;
    const instructions = sensor
      ? `Chọn Gap, đặt khe giữa các hàng ${mm(rowGap)} mm trong trình điều khiển.`
      : `Chọn Continuous. App đã chừa ${mm(rowGap / 2)} mm ở đầu và cuối hàng. Không cộng thêm khe trong máy.`;
    guide.textContent = `Khổ in ${mm(roll)} × ${mm(pageHeight)} mm. ${instructions} In 100%, không lề, tắt đầu và chân trang.`;
    if (size * 8 < source.viewBox.baseVal.width * 3)
      guide.textContent += ' Mã dày, hãy quét thử một tem trước khi in nhiều.';
    paper.textContent = `@page {size: ${roll}mm ${pageHeight}mm; margin: 0}`;

    function makeRow(i, span) {
      const row = document.createElement('div');
      row.className = 'thermal-row';
      for (let col = 0; col < 2; col++) {
        const cell = document.createElement('div');
        cell.style.left = (margin + col * (width + gap)) / roll * 100 + '%';
        cell.style.width = width / roll * 100 + '%';
        cell.style.top = (span - height) / (2 * span) * 100 + '%';
        cell.style.height = height / span * 100 + '%';
        const index = i * 2 + col - start;
        if (index >= 0 && index < qty) {
          // Keep the source QR's four-module quiet zone intact.
          const qr = source.cloneNode(true);
          qr.setAttribute('aria-hidden', 'true');
          qr.style.width = size / width * 100 + '%';
          cell.append(qr);
        }
        row.append(cell);
      }
      return row;
    }
    const sample = makeRow(0, pitch);
    sample.style.aspectRatio = roll + ' / ' + pitch;
    preview.append(sample);
    const printRows = document.createDocumentFragment();
    for (let i = 0; i < rows; i++) printRows.append(makeRow(i, pageHeight));
    pages.append(printRows);
  }
  form.oninput = render;
  form.onsubmit = event => event.preventDefault();
  form.querySelector('button').onclick = () => setStock(stock);
  setStock(savedStock());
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
