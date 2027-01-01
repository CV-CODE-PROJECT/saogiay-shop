// The bundled app supplies the product QR, including its four-module quiet zone.
const key = 'saogiay.mj809.v1';
const stock = {width: 30, height: 20, gap: 2, roll: 64};
const pages = document.createElement('div');
pages.id = 'thermal-pages';
pages.setAttribute('aria-hidden', 'true');
const paper = document.createElement('style');
document.head.append(paper);
document.body.append(pages);

function setup(label) {
  const dialog = label.closest('dialog');
  const button = dialog.querySelector('.form-actions .primary');
  const form = document.createElement('form');
  form.className = 'thermal';
  form.innerHTML = `
    <label>Mẫu in<select name="mode"><option value="pair">MJ809 · 2 tem QR mỗi hàng</option>
      <option value="original">Tem đơn có tên và giá (mẫu cũ)</option></select></label>
    <fieldset>
      <div class="thermal-preview" aria-label="Xem trước hàng đầu tiên"></div>
      <div class="thermal-grid">
        <label>Số tem<input type="number" name="qty" min="1" max="500" value="2" required></label>
        <label>Bắt đầu từ<select name="start"><option value="0">Tem trái</option><option value="1">Tem phải</option></select></label>
      </div>
      <details><summary>Kích thước giấy (mm)</summary>
        <div class="thermal-grid">
          <label>Rộng mỗi tem<input name="width" type="number" min="10" max="100" step="0.1" required></label>
          <label>Cao mỗi tem<input name="height" type="number" min="10" max="100" step="0.1" required></label>
          <label>Khe giữa 2 cột<input name="gap" type="number" min="0" max="20" step="0.1" required></label>
          <label>Rộng cả cuộn<input name="roll" type="number" min="20" max="220" step="0.1" required></label>
        </div>
      </details>
      <p role="status"></p>
      <small>Đo giấy trước khi in. Chọn đúng khổ một hàng, tỷ lệ 100%, không lề, tắt đầu và chân trang. Đặt khe giữa các hàng trong trình điều khiển máy in.</small>
    </fieldset>`;
  label.after(form);
  const fields = form.elements;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  for (const [name, value] of Object.entries(stock)) {
    fields[name].value = saved?.[name] ?? value;
  }
  const preview = form.querySelector('.thermal-preview');
  const status = form.querySelector('p');
  const settings = form.querySelector('fieldset');
  const source = label.querySelector('svg');
  function render() {
    const active = fields.mode.value === 'pair';
    settings.hidden = settings.disabled = !active;
    label.classList.toggle('compact-label', active);
    pages.replaceChildren();
    preview.replaceChildren();
    paper.textContent = '';
    button.disabled = false;
    if (!active) return;

    const number = name => fields[name].valueAsNumber;
    const width = number('width'), height = number('height');
    const gap = number('gap'), roll = number('roll');
    const margin = (roll - 2 * width - gap) / 2;
    const qty = number('qty'), start = Number(fields.start.value);
    if (!form.checkValidity() || margin < -0.0001) {
      button.disabled = true;
      status.textContent = margin < -0.0001
        ? 'Chiều rộng cuộn phải đủ cho hai tem và khe giữa.'
        : 'Kiểm tra kích thước và số tem (1–500).';
      return;
    }
    try { localStorage.setItem(key, JSON.stringify({width, height, gap, roll})); } catch {}
    const rows = Math.ceil((qty + start) / 2);
    status.textContent = `${qty} tem QR · ${rows} hàng · Khổ in ${roll} × ${height} mm · Mỗi tem ${width} × ${height} mm`;
    paper.textContent = `@page {size: ${roll}mm ${height}mm; margin: 0}`;
    const size = Math.min(width, height) - 2;
    if (size * 8 < source.viewBox.baseVal.width * 3) {
      status.textContent += " · Mã dày, hãy quét thử một tem trước khi in nhiều.";
    }
    for (let i = 0; i < rows; i++) {
      const row = document.createElement('div');
      row.className = 'thermal-row';
      row.style.aspectRatio = roll + ' / ' + height;
      for (let col = 0; col < 2; col++) {
        const cell = document.createElement('div');
        cell.style.left = (margin + col * (width + gap)) / roll * 100 + '%';
        cell.style.width = width / roll * 100 + '%';
        const index = i * 2 + col - start;
        if (index >= 0 && index < qty) {
          const qr = source.cloneNode(true);
          qr.setAttribute('aria-hidden', 'true');
          qr.style.width = size / width * 100 + '%';
          cell.append(qr);
        }
        row.append(cell);
      }
      if (!i) preview.append(row.cloneNode(true));
      pages.append(row);
    }
  }
  form.oninput = render;
  form.onsubmit = event => event.preventDefault();
  render();
}

// The static release mounts and removes its product dialog dynamically.
let current;
new MutationObserver(() => {
  const label = document.querySelector('dialog.printable .label-print');
  if (label === current) return;
  current = label;
  pages.replaceChildren();
  paper.textContent = '';
  if (label) setup(label);
}).observe(document.querySelector('#root'), {childList:true, subtree:true});
