import type { ChartSettings, EvaluatedProcess, ProcessConfig } from '../engine/types';
import { PROCESS_META } from '../engine/types';

export function fmt(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || Number.isNaN(val) || !Number.isFinite(val)) {
    return '—';
  }
  return val.toFixed(digits);
}

export function exportCsvReport(evaluated: EvaluatedProcess[], settings: ChartSettings): void {
  const sep = ';';
  const header = [
    'Наименование',
    'Тип процесса',
    '№ нач.',
    't нач., °C',
    'tвт нач., °C',
    'tтр нач., °C',
    'φ нач., %',
    'd нач., г/кг',
    'I нач., кДж/кг',
    'ρ нач. (влажный), кг/м³',
    'Pп нач., Па',
    'Pн нач., Па',
    'L нач., м³/ч',
    'G сух. нач., кг/ч',
    '№ кон.',
    't кон., °C',
    'tвт кон., °C',
    'tтр кон., °C',
    'φ кон., %',
    'd кон., г/кг',
    'I кон., кДж/кг',
    'ρ кон. (влажный), кг/м³',
    'Pп кон., Па',
    'Pн кон., Па',
    'L кон., м³/ч',
    'G сух. кон., кг/ч',
    'Q, кВт',
    'Q явн., кВт',
    'SHR',
    'W, кг/ч',
    'ε, кДж/кг',
    'tх, °C',
  ];

  const rows: string[][] = [
    [`Барометрическое давление Pб, Па`, String(settings.pressure), `Cp, кДж/(кг·К)`, String(settings.cpDry)],
    [],
    header,
  ];

  const n = (v: number | null | undefined, d = 1) =>
    v === null || v === undefined || !Number.isFinite(v) ? '' : v.toFixed(d).replace('.', ',');

  for (const r of evaluated) {
    const s = r.startState;
    const e = r.endState;
    const s2 = r.flow2State;
    const pair = (a: string, b?: string) => (s2 && b !== undefined ? `${a} / ${b}` : a);

    rows.push([
      r.config.name,
      PROCESS_META[r.config.type].label,
      pair(String(r.startNum), r.flow2Num ? String(r.flow2Num) : undefined),
      pair(n(s.t, 1), s2 ? n(s2.t, 1) : undefined),
      pair(n(s.t_wb, 1), s2 ? n(s2.t_wb, 1) : undefined),
      pair(n(s.t_dp, 1), s2 ? n(s2.t_dp, 1) : undefined),
      pair(n(s.phi, 1), s2 ? n(s2.phi, 1) : undefined),
      pair(n(s.d, 2), s2 ? n(s2.d, 2) : undefined),
      pair(n(s.I, 1), s2 ? n(s2.I, 1) : undefined),
      pair(n(s.rho, 3), s2 ? n(s2.rho, 3) : undefined),
      pair(n(s.p_v, 0), s2 ? n(s2.p_v, 0) : undefined),
      pair(n(s.p_s, 0), s2 ? n(s2.p_s, 0) : undefined),
      pair(n(s.L, 0), s2 ? n(s2.L, 0) : undefined),
      pair(n(s.G, 0), s2 ? n(s2.G, 0) : undefined),
      String(r.endNum),
      n(e.t, 1),
      n(e.t_wb, 1),
      n(e.t_dp, 1),
      n(e.phi, 1),
      n(e.d, 2),
      n(e.I, 1),
      n(e.rho, 3),
      n(e.p_v, 0),
      n(e.p_s, 0),
      n(e.L, 0),
      n(e.G, 0),
      n(r.Q, 2),
      n(r.Q_sens, 2),
      n(r.SHR, 2),
      n(r.W, 2),
      n(r.epsilon, 0),
      n(r.coilTemp, 1),
    ]);
  }

  const csvContent = '\uFEFF' + rows.map((row) => row.map((c) => `"${c.replace(/"/g, '""')}"`).join(sep)).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `id-diagram-report-${dateStamp()}.csv`);
}

export function exportProjectJson(processes: ProcessConfig[], settings: ChartSettings): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    processes,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `id-diagram-project-${dateStamp()}.json`);
}

export function downloadSvgElement(svgEl: SVGSVGElement, format: 'svg' | 'png', darkMode: boolean): void {
  const serializer = new XMLSerializer();
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const source = serializer.serializeToString(clone);

  if (format === 'svg') {
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `id-diagram-${dateStamp()}.svg`);
    return;
  }

  const svgBlob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  const width = Number(svgEl.getAttribute('width') || 960);
  const height = Number(svgEl.getAttribute('height') || 720);
  const scale = 2;

  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = darkMode ? '#0f172a' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (blob) triggerDownload(blob, `id-diagram-${dateStamp()}.png`);
        URL.revokeObjectURL(url);
      }, 'image/png');
    } else {
      URL.revokeObjectURL(url);
    }
  };
  img.src = url;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
