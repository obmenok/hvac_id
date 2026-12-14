import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import {
  buildStateFromTD,
  enthalpyFromTD,
  humidityRatioFromPv,
  saturationHumidityRatio,
  saturationVaporPressure,
  tempFromID,
} from '../engine/psychrometrics';
import type { AirState, ChartSettings, EvaluatedProcess } from '../engine/types';
import { downloadSvgElement, fmt } from '../utils/export';

interface PsychroChartProps {
  evaluated: EvaluatedProcess[];
  settings: ChartSettings;
  highlightedId: string | null;
  onHighlight: (id: string | null) => void;
  onEditProcess: (id: string) => void;
  onUpdateSettings: (patch: Partial<ChartSettings>) => void;
}

const SVG_W = 980;
const SVG_H = 740;
const MARGIN = { left: 72, right: 62, top: 32, bottom: 60 };
const PLOT_W = SVG_W - MARGIN.left - MARGIN.right;
const PLOT_H = SVG_H - MARGIN.top - MARGIN.bottom;
const RAMZIN_SKEW = 1.95; // kJ/kg per (g/kg) -> classic upward isotherms & ~135° isoenthalps

function niceStep(range: number, targetTicks: number): number {
  const raw = range / Math.max(1, targetTicks);
  const candidates = [0.5, 1, 2, 5, 10, 20, 25, 50];
  for (const c of candidates) {
    if (c >= raw) return c;
  }
  return 50;
}

export const PsychroChart: React.FC<PsychroChartProps> = ({
  evaluated,
  settings,
  highlightedId,
  onHighlight,
  onEditProcess,
  onUpdateSettings,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursorState, setCursorState] = useState<{
    x: number;
    y: number;
    state: AirState;
    inFog: boolean;
  } | null>(null);

  const { dMin, dMax, tMin, tMax, pressure, cpDry, projection, darkMode } = settings;
  const safeDMax = Math.max(dMin + 4, dMax);
  const safeTMax = Math.max(tMin + 10, tMax);

  // Coordinate system helpers
  const coords = useMemo(() => {
    const yMin = projection === 'ramzin' ? cpDry * tMin : tMin;
    const yMax = projection === 'ramzin' ? cpDry * safeTMax + 8 : safeTMax;

    const toX = (d: number) => MARGIN.left + ((d - dMin) / (safeDMax - dMin)) * PLOT_W;

    const toYVal = (t: number, d: number) =>
      projection === 'ramzin' ? enthalpyFromTD(t, d, cpDry) - RAMZIN_SKEW * d : t;

    const toY = (t: number, d: number) => {
      const yv = toYVal(t, d);
      return MARGIN.top + ((yMax - yv) / (yMax - yMin)) * PLOT_H;
    };

    const fromPx = (xPx: number, yPx: number): { t: number; d: number } => {
      const d = dMin + ((xPx - MARGIN.left) / PLOT_W) * (safeDMax - dMin);
      const yv = yMax - ((yPx - MARGIN.top) / PLOT_H) * (yMax - yMin);
      if (projection === 'ramzin') {
        const I = yv + RAMZIN_SKEW * d;
        const t = tempFromID(I, d, cpDry);
        return { t, d };
      }
      return { t: yv, d };
    };

    return { yMin, yMax, toX, toY, fromPx };
  }, [dMin, safeDMax, tMin, safeTMax, cpDry, projection]);

  // Precompute grid lines, RH curves, enthalpy lines, fog polygon, optional wet-bulb lines
  const geometry = useMemo(() => {
    const { toX, toY } = coords;

    // 1. Vertical d grid
    const dStep = niceStep(safeDMax - dMin, 14);
    const dTicks: number[] = [];
    const dStart = Math.ceil(dMin / dStep) * dStep;
    for (let d = dStart; d <= safeDMax + 1e-6; d += dStep) {
      dTicks.push(Number(d.toFixed(2)));
    }

    // 2. Isotherms t = const
    const tStep = niceStep(safeTMax - tMin, 16);
    const tTicks: number[] = [];
    const tStart = Math.ceil(tMin / tStep) * tStep;
    for (let t = tStart; t <= safeTMax + 1e-6; t += tStep) {
      tTicks.push(Number(t.toFixed(2)));
    }

    const isotherms = tTicks.map((t) => {
      const dSat = saturationHumidityRatio(t, pressure);
      const dEnd = Math.min(safeDMax, Math.max(dMin, dSat));
      const x1 = toX(dMin);
      const y1 = toY(t, dMin);
      const x2Full = toX(safeDMax);
      const y2Full = toY(t, safeDMax);
      const xSat = toX(dEnd);
      const ySat = toY(t, dEnd);
      return { t, x1, y1, x2Full, y2Full, xSat, ySat, hasDryPortion: dSat > dMin };
    });

    // 3. Relative humidity curves (10% .. 100%)
    const rhLevels = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const tSamples = 140;
    const tLowSample = tMin - 15;
    const tHighSample = safeTMax + 25;

    const rhCurves = rhLevels.map((rh) => {
      const pts: { x: number; y: number; t: number; d: number }[] = [];
      for (let i = 0; i <= tSamples; i++) {
        const t = tLowSample + (i / tSamples) * (tHighSample - tLowSample);
        const ps = saturationVaporPressure(t);
        const pv = (rh / 100) * ps;
        if (pv >= pressure * 0.95) break;
        const d = humidityRatioFromPv(pv, pressure);
        if (d < dMin - 1 || d > safeDMax + 2) continue;
        const x = toX(d);
        const y = toY(t, d);
        pts.push({ x, y, t, d });
      }
      const path =
        pts.length > 1
          ? pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
          : '';

      // Pick clean label position inside the plot near the upper/right edge
      let labelPt: { x: number; y: number } | null = null;
      const inBox = pts.filter(
        (p) =>
          p.x >= MARGIN.left + 30 &&
          p.x <= MARGIN.left + PLOT_W - 14 &&
          p.y >= MARGIN.top + 16 &&
          p.y <= MARGIN.top + PLOT_H - 16
      );
      if (inBox.length > 0) {
        labelPt = inBox[inBox.length - 1];
      }
      return { rh, path, labelPt, pts };
    });

    // 4. Fog zone polygon (below/right of phi=100% curve)
    const satCurve = rhCurves.find((c) => c.rh === 100)!;
    let fogPath = '';
    if (satCurve.pts.length > 1) {
      const first = satCurve.pts[0];
      const last = satCurve.pts[satCurve.pts.length - 1];
      const bottomY = MARGIN.top + PLOT_H + 40;
      const rightX = MARGIN.left + PLOT_W + 40;
      fogPath =
        satCurve.path +
        ` L${rightX},${last.y.toFixed(1)} L${rightX},${bottomY} L${first.x.toFixed(1)},${bottomY} Z`;
    }

    // 5. Isoenthalpy lines I = const
    const iMinEst = Math.floor(enthalpyFromTD(tMin, dMin, cpDry) / 10) * 10 - 10;
    const iMaxEst = Math.ceil(enthalpyFromTD(safeTMax, safeDMax, cpDry) / 10) * 10 + 10;
    const iStep = niceStep(iMaxEst - iMinEst, 22);
    const isoenthalps: {
      I: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      labelX?: number;
      labelY?: number;
    }[] = [];

    for (let I = iMinEst; I <= iMaxEst; I += iStep) {
      const tAtMin = tempFromID(I, dMin, cpDry);
      const tAtMax = tempFromID(I, safeDMax, cpDry);
      const x1 = toX(dMin);
      const y1 = toY(tAtMin, dMin);
      const x2 = toX(safeDMax);
      const y2 = toY(tAtMax, safeDMax);

      // Compute intersection with saturation curve (phi=100%) to place clean diagonal I label below it
      let lo = -60;
      let hi = 90;
      for (let k = 0; k < 40; k++) {
        const mid = 0.5 * (lo + hi);
        const hm = enthalpyFromTD(mid, saturationHumidityRatio(mid, pressure), cpDry);
        if (hm < I) lo = mid;
        else hi = mid;
      }
      const tSat = 0.5 * (lo + hi);
      const dSat = saturationHumidityRatio(tSat, pressure);
      // Offset slightly into fog zone along the isoenthalp direction (d + deltaD)
      const dLbl = dSat + (safeDMax - dMin) * 0.055;
      const tLbl = tempFromID(I, dLbl, cpDry);
      const lx = toX(dLbl);
      const ly = toY(tLbl, dLbl);
      const inside =
        lx > MARGIN.left + 20 &&
        lx < MARGIN.left + PLOT_W - 14 &&
        ly > MARGIN.top + 18 &&
        ly < MARGIN.top + PLOT_H - 10;

      isoenthalps.push({
        I,
        x1,
        y1,
        x2,
        y2,
        labelX: inside ? lx : undefined,
        labelY: inside ? ly : undefined,
      });
    }

    // 6. Optional wet-bulb temperature lines
    const wbLines: { twb: number; x1: number; y1: number; x2: number; y2: number }[] = [];
    if (settings.showWetBulbLines) {
      for (let twb = -10; twb <= 40; twb += 5) {
        const dSat = saturationHumidityRatio(twb, pressure);
        if (dSat > safeDMax + 5) continue;
        const hSat = enthalpyFromTD(twb, dSat, cpDry);
        const hWater = 4.186 * Math.max(twb, 0);
        // At d = dMin: I(t, dMin) = hSat - hWater*(dSat - dMin)/1000
        const iAtMin = hSat - (hWater * (dSat - dMin)) / 1000;
        const tAtMin = tempFromID(iAtMin, dMin, cpDry);
        wbLines.push({
          twb,
          x1: toX(dMin),
          y1: toY(tAtMin, dMin),
          x2: toX(dSat),
          y2: toY(twb, dSat),
        });
      }
    }

    return { dTicks, isotherms, rhCurves, fogPath, isoenthalps, wbLines };
  }, [coords, dMin, safeDMax, tMin, safeTMax, pressure, cpDry, settings.showWetBulbLines]);

  // Fit bounds to all visible processes
  const handleFitToProcesses = () => {
    const visible = evaluated.filter((r) => r.config.visible);
    if (visible.length === 0) return;
    let minD = Infinity;
    let maxD = -Infinity;
    let minT = Infinity;
    let maxT = -Infinity;
    for (const r of visible) {
      const pts = [r.startState, r.endState, ...(r.flow2State ? [r.flow2State] : [])];
      for (const p of pts) {
        minD = Math.min(minD, p.d);
        maxD = Math.max(maxD, p.d);
        minT = Math.min(minT, p.t);
        maxT = Math.max(maxT, p.t);
      }
    }
    const padD = Math.max(4, (maxD - minD) * 0.25);
    const padT = Math.max(8, (maxT - minT) * 0.25);
    onUpdateSettings({
      dMin: Math.max(0, Math.floor((minD - padD) / 2) * 2),
      dMax: Math.max(12, Math.ceil((maxD + padD) / 2) * 2),
      tMin: Math.floor((minT - padT) / 5) * 5,
      tMax: Math.ceil((maxT + padT) / 5) * 5,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const xPx = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const yPx = ((e.clientY - rect.top) / rect.height) * SVG_H;
    if (
      xPx < MARGIN.left ||
      xPx > MARGIN.left + PLOT_W ||
      yPx < MARGIN.top ||
      yPx > MARGIN.top + PLOT_H
    ) {
      setCursorState(null);
      return;
    }
    const { t, d } = coords.fromPx(xPx, yPx);
    if (d < 0 || t < -70 || t > 110) {
      setCursorState(null);
      return;
    }
    const dSat = saturationHumidityRatio(t, pressure);
    const inFog = d > dSat;
    const state = buildStateFromTD(t, Math.min(d, dSat), settings, 'volumetric', 1000);
    setCursorState({ x: xPx, y: yPx, state, inFog });
  };

  // Theme palette for SVG
  const pal = darkMode
    ? {
        bg: '#0f172a',
        plotBg: '#111827',
        grid: '#1e293b',
        gridStrong: '#334155',
        isotherm: '#334155',
        isoenthalp: 'rgba(245, 158, 11, 0.22)',
        isoenthalpText: '#fbbf24',
        rh: 'rgba(56, 189, 248, 0.35)',
        rhSat: '#38bdf8',
        rhText: '#7dd3fc',
        fog: 'rgba(148, 163, 184, 0.09)',
        axisText: '#94a3b8',
        axisTitle: '#cbd5e1',
        wb: 'rgba(45, 212, 191, 0.32)',
        badgeBg: '#0f172a',
      }
    : {
        bg: '#ffffff',
        plotBg: '#ffffff',
        grid: '#e2e8f0',
        gridStrong: '#cbd5e1',
        isotherm: '#cbd5e1',
        isoenthalp: 'rgba(217, 119, 6, 0.22)',
        isoenthalpText: '#b45309',
        rh: 'rgba(2, 132, 199, 0.34)',
        rhSat: '#0284c7',
        rhText: '#0369a1',
        fog: 'rgba(148, 163, 184, 0.11)',
        axisText: '#475569',
        axisTitle: '#1e293b',
        wb: 'rgba(13, 148, 136, 0.3)',
        badgeBg: '#ffffff',
      };

  const renderArrowHead = (x1: number, y1: number, x2: number, y2: number, color: string) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 24) return null;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    return (
      <polygon
        points="-6,-4.5 6,0 -6,4.5"
        fill={color}
        transform={`translate(${mx.toFixed(1)},${my.toFixed(1)}) rotate(${angle.toFixed(1)})`}
      />
    );
  };

  return (
    <div className="card">
      <div className="card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h2 className="card-title">Интерактивная I-d диаграмма</h2>
          <div className="segmented" role="tablist" aria-label="Режим диаграммы">
            <button
              type="button"
              className={projection === 'ramzin' ? 'active' : ''}
              onClick={() => onUpdateSettings({ projection: 'ramzin' })}
            >
              Косоугольная I-d (Рамзин)
            </button>
            <button
              type="button"
              className={projection === 'rectangular' ? 'active' : ''}
              onClick={() => onUpdateSettings({ projection: 'rectangular' })}
            >
              Прямоугольная (d–t)
            </button>
          </div>
        </div>

        <div className="card-toolbar">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onUpdateSettings({ showPointNumbers: !settings.showPointNumbers })}
          >
            {settings.showPointNumbers ? 'Скрыть № точек' : 'Показать № точек'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleFitToProcesses}
            disabled={evaluated.length === 0}
            title="Подогнать масштаб под текущие процессы"
          >
            <Maximize2 size={14} />
            Подогнать
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onUpdateSettings({ dMin: 0, dMax: 28, tMin: -30, tMax: 60 })}
            title="Сбросить границы осей"
          >
            <RotateCcw size={14} />
            Сброс
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => svgRef.current && downloadSvgElement(svgRef.current, 'png', darkMode)}
          >
            <ImageIcon size={14} />
            PNG
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => svgRef.current && downloadSvgElement(svgRef.current, 'svg', darkMode)}
          >
            <Download size={14} />
            SVG
          </button>
        </div>
      </div>

      <div className="chart-body">
        <div className="chart-svg-wrap">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            width={SVG_W}
            height={SVG_H}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setCursorState(null)}
            style={{ background: pal.bg, borderRadius: 8 }}
          >
            <defs>
              <clipPath id="chart-plot-clip">
                <rect x={MARGIN.left} y={MARGIN.top} width={PLOT_W} height={PLOT_H} />
              </clipPath>
            </defs>

            {/* Plot background */}
            <rect
              x={MARGIN.left}
              y={MARGIN.top}
              width={PLOT_W}
              height={PLOT_H}
              fill={pal.plotBg}
              stroke={pal.gridStrong}
              strokeWidth={1}
            />

            {/* Clipped interior */}
            <g clipPath="url(#chart-plot-clip)">
              {/* Fog Zone shading */}
              {geometry.fogPath && <path d={geometry.fogPath} fill={pal.fog} />}

              {/* Vertical d = const grid */}
              {geometry.dTicks.map((d) => {
                const x = coords.toX(d);
                return (
                  <line
                    key={`d-${d}`}
                    x1={x}
                    y1={MARGIN.top}
                    x2={x}
                    y2={MARGIN.top + PLOT_H}
                    stroke={pal.grid}
                    strokeWidth={1}
                  />
                );
              })}

              {/* Isoenthalpy lines I = const */}
              {geometry.isoenthalps.map((line) => (
                <g key={`i-${line.I}`}>
                  <line
                    x1={line.x1}
                    y1={line.y1}
                    x2={line.x2}
                    y2={line.y2}
                    stroke={pal.isoenthalp}
                    strokeWidth={line.I % 20 === 0 ? 1.2 : 0.8}
                    strokeDasharray={line.I % 20 === 0 ? undefined : '4,3'}
                  />
                  {line.labelX !== undefined && line.labelY !== undefined && (
                    <text
                      x={line.labelX}
                      y={line.labelY}
                      fill={pal.isoenthalpText}
                      fontSize={10.5}
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {line.I}
                    </text>
                  )}
                </g>
              ))}

              {/* Isotherms t = const */}
              {geometry.isotherms.map((iso) => (
                <line
                  key={`t-${iso.t}`}
                  x1={iso.x1}
                  y1={iso.y1}
                  x2={iso.x2Full}
                  y2={iso.y2Full}
                  stroke={pal.isotherm}
                  strokeWidth={iso.t === 0 ? 1.4 : 0.9}
                  strokeOpacity={iso.t === 0 ? 0.9 : 0.65}
                />
              ))}

              {/* Optional Wet-bulb temperature lines */}
              {geometry.wbLines.map((wb) => (
                <line
                  key={`wb-${wb.twb}`}
                  x1={wb.x1}
                  y1={wb.y1}
                  x2={wb.x2}
                  y2={wb.y2}
                  stroke={pal.wb}
                  strokeWidth={1}
                  strokeDasharray="2,4"
                />
              ))}

              {/* Relative Humidity Curves φ = 10%..100% */}
              {geometry.rhCurves.map((c) => (
                <g key={`rh-${c.rh}`}>
                  {c.path && (
                    <path
                      d={c.path}
                      fill="none"
                      stroke={c.rh === 100 ? pal.rhSat : pal.rh}
                      strokeWidth={c.rh === 100 ? 2 : 1.15}
                    />
                  )}
                  {c.labelPt && (
                    <text
                      x={c.labelPt.x - 4}
                      y={c.labelPt.y - 4}
                      fill={pal.rhText}
                      fontSize={10.5}
                      fontWeight={c.rh === 100 ? 700 : 500}
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="end"
                    >
                      {c.rh}%
                    </text>
                  )}
                </g>
              ))}

              {/* Enthalpy axis title inside fog zone */}
              <text
                x={MARGIN.left + PLOT_W * 0.72}
                y={MARGIN.top + PLOT_H - 22}
                fill={pal.isoenthalpText}
                fontSize={12}
                fontWeight={600}
                textAnchor="middle"
                opacity={0.85}
              >
                Энтальпия I, кДж/кг (область тумана φ &gt; 100%)
              </text>

              {/* Crosshair */}
              {cursorState && (
                <g pointerEvents="none">
                  <line
                    x1={cursorState.x}
                    y1={MARGIN.top}
                    x2={cursorState.x}
                    y2={MARGIN.top + PLOT_H}
                    stroke={pal.rhSat}
                    strokeWidth={1}
                    strokeDasharray="4,4"
                    opacity={0.7}
                  />
                  <line
                    x1={MARGIN.left}
                    y1={cursorState.y}
                    x2={MARGIN.left + PLOT_W}
                    y2={cursorState.y}
                    stroke={pal.rhSat}
                    strokeWidth={1}
                    strokeDasharray="4,4"
                    opacity={0.7}
                  />
                  <circle
                    cx={cursorState.x}
                    cy={cursorState.y}
                    r={4}
                    fill={pal.rhSat}
                    stroke={pal.bg}
                    strokeWidth={1.5}
                  />
                </g>
              )}

              {/* Processes */}
              {evaluated
                .filter((r) => r.config.visible)
                .map((r) => {
                  const isHi = highlightedId === r.config.id;
                  const strokeW = isHi ? 4 : 2.6;
                  const x1 = coords.toX(r.startState.d);
                  const y1 = coords.toY(r.startState.t, r.startState.d);
                  const x2 = coords.toX(r.endState.d);
                  const y2 = coords.toY(r.endState.t, r.endState.d);
                  const color = r.config.color;

                  const xFlow2 = r.flow2State ? coords.toX(r.flow2State.d) : 0;
                  const yFlow2 = r.flow2State ? coords.toY(r.flow2State.t, r.flow2State.d) : 0;

                  return (
                    <g
                      key={r.config.id}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => onHighlight(r.config.id)}
                      onMouseLeave={() => onHighlight(null)}
                      onClick={() => onEditProcess(r.config.id)}
                    >
                      {/* Invisible wider hit target */}
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="transparent"
                        strokeWidth={14}
                      />
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={color}
                        strokeWidth={strokeW}
                        strokeLinecap="round"
                      />
                      {renderArrowHead(x1, y1, x2, y2, color)}

                      {/* Mixing second branch */}
                      {r.flow2State && (
                        <>
                          <line
                            x1={xFlow2}
                            y1={yFlow2}
                            x2={x2}
                            y2={y2}
                            stroke={color}
                            strokeWidth={strokeW}
                            strokeDasharray="6,3"
                            strokeLinecap="round"
                          />
                          {renderArrowHead(xFlow2, yFlow2, x2, y2, color)}
                          <circle
                            cx={xFlow2}
                            cy={yFlow2}
                            r={isHi ? 6 : 4.5}
                            fill={pal.bg}
                            stroke={color}
                            strokeWidth={2.2}
                          />
                          {settings.showPointNumbers && r.flow2Num !== undefined && (
                            <g transform={`translate(${xFlow2 + 9}, ${yFlow2 - 10})`}>
                              <rect
                                x={-9}
                                y={-9}
                                width={18}
                                height={16}
                                rx={4}
                                fill={pal.badgeBg}
                                stroke={color}
                                strokeWidth={1.2}
                              />
                              <text
                                x={0}
                                y={2.5}
                                fontSize={10}
                                fontWeight={700}
                                fill={color}
                                textAnchor="middle"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {r.flow2Num}
                              </text>
                            </g>
                          )}
                        </>
                      )}

                      {/* Start point marker */}
                      <circle
                        cx={x1}
                        cy={y1}
                        r={isHi ? 6 : 4.5}
                        fill={pal.bg}
                        stroke={color}
                        strokeWidth={2.2}
                      />

                      {/* End point marker */}
                      <circle
                        cx={x2}
                        cy={y2}
                        r={isHi ? 6.5 : 5}
                        fill={color}
                        stroke={pal.bg}
                        strokeWidth={1.6}
                      />

                      {/* Point number labels */}
                      {settings.showPointNumbers && (
                        <>
                          <g transform={`translate(${x1 - 11}, ${y1 - 11})`}>
                            <rect
                              x={-9}
                              y={-9}
                              width={18}
                              height={16}
                              rx={4}
                              fill={pal.badgeBg}
                              stroke={color}
                              strokeWidth={1.2}
                            />
                            <text
                              x={0}
                              y={2.5}
                              fontSize={10}
                              fontWeight={700}
                              fill={color}
                              textAnchor="middle"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {r.startNum}
                            </text>
                          </g>
                          <g transform={`translate(${x2 + 12}, ${y2 - 11})`}>
                            <rect
                              x={-9}
                              y={-9}
                              width={18}
                              height={16}
                              rx={4}
                              fill={color}
                            />
                            <text
                              x={0}
                              y={2.5}
                              fontSize={10}
                              fontWeight={700}
                              fill="#ffffff"
                              textAnchor="middle"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {r.endNum}
                            </text>
                          </g>
                        </>
                      )}

                      <title>
                        {`${r.config.name}\nНачало №${r.startNum}: t=${fmt(r.startState.t, 1)}°C, φ=${fmt(r.startState.phi, 1)}%, d=${fmt(r.startState.d, 1)} г/кг\nКонец №${r.endNum}: t=${fmt(r.endState.t, 1)}°C, φ=${fmt(r.endState.phi, 1)}%, d=${fmt(r.endState.d, 1)} г/кг${r.Q !== null ? `\nQ = ${fmt(r.Q, 1)} кВт` : ''}${r.W !== null ? `, W = ${fmt(r.W, 1)} кг/ч` : ''}`}
                      </title>
                    </g>
                  );
                })}
            </g>

            {/* Bottom X-axis ticks (d, г/кг) */}
            {geometry.dTicks.map((d) => {
              const x = coords.toX(d);
              return (
                <g key={`xt-${d}`}>
                  <line
                    x1={x}
                    y1={MARGIN.top + PLOT_H}
                    x2={x}
                    y2={MARGIN.top + PLOT_H + 5}
                    stroke={pal.gridStrong}
                  />
                  <text
                    x={x}
                    y={MARGIN.top + PLOT_H + 19}
                    fill={pal.axisText}
                    fontSize={11.5}
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {d}
                  </text>
                </g>
              );
            })}
            <text
              x={MARGIN.left + PLOT_W / 2}
              y={SVG_H - 14}
              fill={pal.axisTitle}
              fontSize={13}
              fontWeight={600}
              textAnchor="middle"
            >
              Влагосодержание d, г/кг сухого воздуха
            </text>

            {/* Left Y-axis ticks (t, °C at d = dMin) */}
            {geometry.isotherms.map((iso) => {
              if (iso.y1 < MARGIN.top - 2 || iso.y1 > MARGIN.top + PLOT_H + 2) return null;
              return (
                <g key={`yt-${iso.t}`}>
                  <line
                    x1={MARGIN.left - 5}
                    y1={iso.y1}
                    x2={MARGIN.left}
                    y2={iso.y1}
                    stroke={pal.gridStrong}
                  />
                  <text
                    x={MARGIN.left - 10}
                    y={iso.y1 + 4}
                    fill={pal.axisText}
                    fontSize={11.5}
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="end"
                  >
                    {iso.t}
                  </text>
                </g>
              );
            })}
            <text
              x={18}
              y={MARGIN.top + PLOT_H / 2}
              fill={pal.axisTitle}
              fontSize={13}
              fontWeight={600}
              textAnchor="middle"
              transform={`rotate(-90, 18, ${MARGIN.top + PLOT_H / 2})`}
            >
              Температура по сухому термометру t, °C
            </text>

            {/* Right-side ticks for tilted Ramzin isotherms (outside plot to avoid RH label overlap) */}
            {projection === 'ramzin' &&
              geometry.isotherms.map((iso) => {
                if (
                  iso.y2Full < MARGIN.top + 6 ||
                  iso.y2Full > MARGIN.top + PLOT_H - 6 ||
                  iso.t % 10 !== 0
                ) {
                  return null;
                }
                return (
                  <g key={`ytr-${iso.t}`}>
                    <line
                      x1={MARGIN.left + PLOT_W}
                      y1={iso.y2Full}
                      x2={MARGIN.left + PLOT_W + 5}
                      y2={iso.y2Full}
                      stroke={pal.gridStrong}
                    />
                    <text
                      x={MARGIN.left + PLOT_W + 9}
                      y={iso.y2Full + 3.5}
                      fill={pal.axisText}
                      fontSize={10.5}
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="start"
                    >
                      {iso.t}°C
                    </text>
                  </g>
                );
              })}

            {/* Top bar metadata inside SVG for exported PNG/SVG */}
            <text
              x={MARGIN.left}
              y={20}
              fill={pal.axisText}
              fontSize={11.5}
              fontFamily="JetBrains Mono, monospace"
            >
              {projection === 'ramzin'
                ? 'I-d диаграмма Рамзина (косоугольная)'
                : 'Психрометрическая диаграмма (прямоугольная d–t)'}{' '}
              • Pб = {pressure} Па
            </text>
          </svg>
        </div>

        {/* Interactive Cursor HUD */}
        <div className="cursor-hud">
          {cursorState ? (
            <>
              <span style={{ fontWeight: 600, color: 'var(--primary)' }}>
                {cursorState.inFog ? 'Область тумана (φ = 100%):' : 'Точка под курсором:'}
              </span>
              <span className="cursor-hud-item mono">
                <span>t =</span>
                <strong>{fmt(cursorState.state.t, 1)} °C</strong>
              </span>
              <span className="cursor-hud-item mono">
                <span>φ =</span>
                <strong>{fmt(cursorState.state.phi, 1)} %</strong>
              </span>
              <span className="cursor-hud-item mono">
                <span>d =</span>
                <strong>{fmt(cursorState.state.d, 2)} г/кг</strong>
              </span>
              <span className="cursor-hud-item mono">
                <span>I =</span>
                <strong>{fmt(cursorState.state.I, 1)} кДж/кг</strong>
              </span>
              <span className="cursor-hud-item mono">
                <span>tвт =</span>
                <strong>{fmt(cursorState.state.t_wb, 1)} °C</strong>
              </span>
              <span className="cursor-hud-item mono">
                <span>tтр =</span>
                <strong>{fmt(cursorState.state.t_dp, 1)} °C</strong>
              </span>
              <span className="cursor-hud-item mono">
                <span>ρ =</span>
                <strong>{fmt(cursorState.state.rho, 3)} кг/м³</strong>
              </span>
            </>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>
              Наведите курсор на диаграмму для просмотра всех параметров влажного воздуха в реальном времени • Кликните по процессу для редактирования
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
