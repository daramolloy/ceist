// QR code for the join link, generated in the page (no external service).
import qrcode from 'qrcode-generator';

export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

/** One <path> of dark modules with a 4-module quiet zone. */
export function qrSvg(text: string): string {
  const m = qrMatrix(text);
  const n = m.length;
  const pad = 4;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${c + pad} ${r + pad}h1v1h-1z`;
  const s = n + pad * 2;
  return `<svg class="qr" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges" role="img" aria-label="QR code to join"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
}
