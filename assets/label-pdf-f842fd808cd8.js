// A vector PDF avoids the rounding of custom paper sizes in Chrome's Save as PDF.
// Consume the very same module squares and millimetre coordinates as the print DOM.
export function labelPdf({roll, pageHeight, size, sheets}) {
  const pt = mm => +(mm * 72 / 25.4).toFixed(6);
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const object = body => objects.push(body);
  const stream = (header, data) =>
    object('<< ' + header + ' /Length ' + data.length + ' >>\nstream\n' + data + '\nendstream');
  const forms = new Map();
  function symbol(svg) {
    if (forms.has(svg)) return forms.get(svg);
    // The shop's QR renderer emits one 1x1 closed path per dark module.
    // Fail explicitly if that format changes instead of exporting a partial QR.
    const view = svg.viewBox.baseVal;
    const path = svg.querySelector('path')?.getAttribute('d') || '';
    if (view.width !== view.height || view.x !== -4 || view.y !== -4 ||
        !/^(?:M\d+ \d+h1v1h-1z)+$/.test(path)) throw new Error('Unsupported QR');
    const squares = [];
    for (const [, x, y] of path.matchAll(/M(\d+) (\d+)/g)) {
      squares.push((+x - view.x) + ' ' + (+y - view.y) + ' 1 1 re');
    }
    const n = view.width;
    const id = stream('/Type /XObject /Subtype /Form /Resources << >> /BBox [0 0 ' + n + ' ' + n + ']',
      squares.join('\n') + '\nf');
    const form = {id, scale: pt(size / n)};
    forms.set(svg, form);
    return form;
  }

  const kids = sheets.map(sheet => {
    const refs = new Set();
    const content = sheet.map(({svg, x, y}) => {
      const {id, scale} = symbol(svg);
      refs.add('/Q' + id + ' ' + id + ' 0 R');
      const left = pt(x - size / 2), top = pt(pageHeight - y + size / 2);
      return 'q ' + scale + ' 0 0 -' + scale + ' ' + left + ' ' + top + ' cm /Q' + id + ' Do Q';
    }).join('\n');
    const commands = stream('', content);
    const page = object('<< /Type /Page /Parent 2 0 R /Resources << /XObject << ' +
      [...refs].join(' ') + ' >> >> /Contents ' + commands + ' 0 R >>');
    return page + ' 0 R';
  });
  objects[1] = '<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.join(' ') +
    '] /MediaBox [0 0 ' + pt(roll) + ' ' + pt(pageHeight) + '] >>';

  // Only ASCII commands are emitted, so string offsets are byte offsets.
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  objects.forEach((body, index) => {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n \n');
    pdf += (index + 1) + ' 0 obj\n' + body + '\nendobj\n';
  });
  const start = pdf.length;
  pdf += 'xref\n0 ' + offsets.length + '\n' + offsets.join('') +
    'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n';
  return new Blob([pdf], {type: 'application/pdf'});
}
