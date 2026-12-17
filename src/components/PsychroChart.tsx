import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import {
  buildStateFromTD,
  dewPointFromPv,
  enthalpyFromTD,
  humidityRatioFromPv,
  pvFromHumidityRatio,
  saturationHumidityRatio,
  saturationVaporPressure,
  tempFromID,
  wetBulbMoistureEnthalpy,
} from '../engine/psychrometrics';
import type { AirState, ChartSettings, EvaluatedProcess } from '../engine/types';
import { RAMZIN_SKEW, ramzinYRange } from '../utils/chartRange';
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
const MARGIN = { left: 74, right: 64, top: 34, bottom: 60 };
const PLOT_W = SVG_W - MARGIN.left - MARGIN.right;
const PLOT_H = SVG_H - MARGIN.top - MARGIN.bottom;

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
  const isAshrae = projection === 'ashrae';

  // Unified coordinate system for all 3 projections
  const coords = useMemo(() => {
    // Диапазон по вертикали косоугольной диаграммы — по всем четырём углам области (t, d).
    const { yMin: yMinRamzin, yMax: yMaxRamzin } = ramzinYRange(tMin, safeTMax, dMin, safeDMax, cpDry);

    const toPoint = (t: number, d: number): { x: number; y: number } => {
      if (projection === 'ashrae') {
        // Horizontal X = t (°C), Vertical Y = d (g/kg)
        const x = MARGIN.left + ((t - tMin) / (safeTMax - tMin)) * PLOT_W;
        const y = MARGIN.top + ((safeDMax - d) / (safeDMax - dMin)) * PLOT_H;
        return { x, y };
      }
      // Horizontal X = d (g/kg)
      const x = MARGIN.left + ((d - dMin) / (safeDMax - dMin)) * PLOT_W;
      const yv = enthalpyFromTD(t, d, cpDry) - RAMZIN_SKEW * d;
      const y = MARGIN.top + ((yMaxRamzin - yv) / (yMaxRamzin - yMinRamzin)) * PLOT_H;
      return { x, y };
    };

    const fromPx = (xPx: number, yPx: number): { t: number; d: number } => {
      if (projection === 'ashrae') {
        const t = tMin + ((xPx - MARGIN.left) / PLOT_W) * (safeTMax - tMin);
        const d = safeDMax - ((yPx - MARGIN.top) / PLOT_H) * (safeDMax - dMin);
        return { t, d };
      }
      const d = dMin + ((xPx - MARGIN.left) / PLOT_W) * (safeDMax - dMin);
      const yv = yMaxRamzin - ((yPx - MARGIN.top) / PLOT_H) * (yMaxRamzin - yMinRamzin);
      const I = yv + RAMZIN_SKEW * d;
      const t = tempFromID(I, d, cpDry);
      return { t, d };
    };

    return { toPoint, fromPx };
  }, [dMin, safeDMax, tMin, safeTMax, cpDry, projection]);

  // Precompute grid lines, RH curves, enthalpy lines, fog polygon, optional wet-bulb lines
  const geometry = useMemo(() => {
    const { toPoint } = coords;

    // 1. d ticks
    const dStep = niceStep(safeDMax - dMin, 14);
    const dTicks: number[] = [];
    const dStart = Math.ceil(dMin / dStep) * dStep;
    for (let d = dStart; d <= safeDMax + 1e-6; d += dStep) {
      dTicks.push(Number(d.toFixed(2)));
    }

    // 2. t ticks
    const tStep = niceStep(safeTMax - tMin, 16);
    const tTicks: number[] = [];
    const tStart = Math.ceil(tMin / tStep) * tStep;
    for (let t = tStart; t <= safeTMax + 1e-6; t += tStep) {
      tTicks.push(Number(t.toFixed(2)));
    }

    const isotherms = tTicks.map((t) => {
      const p1 = toPoint(t, dMin);
      const p2 = toPoint(t, safeDMax);
      return { t, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    });

    const moistureLines = dTicks.map((d) => {
      const p1 = toPoint(tMin, d);
      const p2 = toPoint(safeTMax, d);
      return { d, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    });

    // 3. Relative humidity curves (10% .. 100%) with curve-aligned inline labels
    // Draw all 10% step curves; label canonical set [10, 20, 30, 40, 50, 60, 80, 100]
    // so 70% (between 60/80) and 90% (between 80/100) never crowd the upper saturation zone.
    const rhLevels = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const labeledRhSet = new Set([10, 20, 30, 40, 50, 60, 80, 100]);
    const tSamples = 180;
    const tLowSample = tMin - 15;
    const tHighSample = safeTMax + 25;

    const rawRhCurves = rhLevels.map((rh) => {
      const pts: { x: number; y: number; t: number; d: number }[] = [];
      for (let i = 0; i <= tSamples; i++) {
        const t = tLowSample + (i / tSamples) * (tHighSample - tLowSample);
        const ps = saturationVaporPressure(t);
        const pv = (rh / 100) * ps;
        if (pv >= pressure * 0.95) break;
        const d = humidityRatioFromPv(pv, pressure);
        if (d < dMin - 2 || d > safeDMax + 4) continue;
        const p = toPoint(t, d);
        pts.push({ x: p.x, y: p.y, t, d });
      }
      const path =
        pts.length > 1
          ? pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
          : '';
      return { rh, path, pts };
    });

    // Exact subpixel RH label placement:
    // - On d-t (Carrier / ASHRAE): strictly along ONE horizontal line near the top border
    //   (plus a clean vertical line near the right border for curves exiting the right side).
    // - On I-d (Ramzin): strictly along ONE smooth, gently left-tilted guide line
    //   from the 100% curve at bottom-right up toward the top, eliminating any zigzagging.
    const labelByRh = new Map<number, { x: number; y: number }>();

    const intersectCurveWithGuide = (
      pts: { x: number; y: number }[],
      evalFn: (p: { x: number; y: number }) => number
    ): { x: number; y: number } | null => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const fa = evalFn(a);
        const fb = evalFn(b);
        if ((fa <= 0 && fb >= 0) || (fa >= 0 && fb <= 0)) {
          const denom = fb - fa;
          const frac = Math.abs(denom) > 1e-9 ? -fa / denom : 0.5;
          const x = a.x + frac * (b.x - a.x);
          const y = a.y + frac * (b.y - a.y);
          if (
            x >= MARGIN.left + 20 &&
            x <= MARGIN.left + PLOT_W - 16 &&
            y >= MARGIN.top + 12 &&
            y <= MARGIN.top + PLOT_H - 12
          ) {
            return { x, y };
          }
        }
      }
      return null;
    };

    const labelOrder = [100, 80, 60, 50, 40, 30, 20, 10];

    if (isAshrae) {
      // Strictly horizontal top row at exact d_row corresponding to y = MARGIN.top + 16
      const yTopRow = MARGIN.top + 16;
      const dTopRow = safeDMax - ((yTopRow - MARGIN.top) / PLOT_H) * (safeDMax - dMin);
      const pvTopRow = pvFromHumidityRatio(dTopRow, pressure);

      const xRightCol = MARGIN.left + PLOT_W - 22;
      const tRightCol = tMin + ((xRightCol - MARGIN.left) / PLOT_W) * (safeTMax - tMin);
      const psRightCol = saturationVaporPressure(tRightCol);

      const placedTop: { x: number; y: number }[] = [];

      for (const rh of labelOrder) {
        if (!labeledRhSet.has(rh)) continue;
        // Exact analytical crossing with the horizontal top line y = yTopRow
        const psNeeded = pvTopRow / (rh / 100);
        const tCross = dewPointFromPv(psNeeded);
        const pTop = toPoint(tCross, dTopRow);

        if (pTop.x >= MARGIN.left + 20 && pTop.x <= MARGIN.left + PLOT_W - 22) {
          // Only step down slightly (+16px) if physically narrower than pill width (< 29px)
          const crowded = placedTop.some(
            (prev) => Math.abs(pTop.x - prev.x) < 29 && Math.abs(pTop.y - prev.y) < 14
          );
          if (!crowded) {
            placedTop.push(pTop);
            labelByRh.set(rh, pTop);
          } else {
            const ySecond = MARGIN.top + 33;
            const dSecond = safeDMax - ((ySecond - MARGIN.top) / PLOT_H) * (safeDMax - dMin);
            const tSecond = dewPointFromPv(pvFromHumidityRatio(dSecond, pressure) / (rh / 100));
            const pSecond = toPoint(tSecond, dSecond);
            placedTop.push(pSecond);
            labelByRh.set(rh, pSecond);
          }
        } else {
          // Curve exits the right border -> exact crossing with x = xRightCol
          const dCross = humidityRatioFromPv((rh / 100) * psRightCol, pressure);
          const pRight = toPoint(tRightCol, dCross);
          if (pRight.y >= MARGIN.top + 16 && pRight.y <= MARGIN.top + PLOT_H - 14) {
            labelByRh.set(rh, pRight);
          }
        }
      }
    } else {
      // Smooth, gently left-tilted diagonal guide line on I-d (Ramzin)
      const satCurveRaw = rawRhCurves.find((c) => c.rh === 100)!;
      const xBottom = MARGIN.left + PLOT_W - 26;
      const satAtRight = intersectCurveWithGuide(satCurveRaw.pts, (p) => p.x - xBottom);
      const yAnchorBottom = satAtRight ? satAtRight.y : MARGIN.top + PLOT_H * 0.72;
      const yAnchorTop = MARGIN.top + 18;
      const xTop = MARGIN.left + PLOT_W - 145; // sleek gentle lean to the left going up
      const ySpan = Math.max(80, yAnchorBottom - yAnchorTop);

      // Guide line: x_guide(y) linearly leans left from xBottom (at 100%) to xTop (at top)
      const xGuide = (y: number) => xBottom - ((yAnchorBottom - y) / ySpan) * (xBottom - xTop);

      for (const rh of labelOrder) {
        if (!labeledRhSet.has(rh)) continue;
        const curve = rawRhCurves.find((c) => c.rh === rh);
        if (!curve || curve.pts.length < 2) continue;

        // Exact subpixel intersection with the smooth left-leaning guide line
        const hit =
          intersectCurveWithGuide(curve.pts, (p) => p.x - xGuide(p.y)) ??
          // If a very steep low-RH curve exits the top edge left of xTop, place cleanly along the top edge
          intersectCurveWithGuide(curve.pts, (p) => p.y - yAnchorTop);

        if (hit) {
          labelByRh.set(rh, hit);
        }
      }
    }

    const rhCurves = rawRhCurves.map((c) => ({
      ...c,
      labelPt: labelByRh.get(c.rh) ?? null,
    }));

    // 4. Fog zone polygon (φ > 100%)
    const satCurve = rhCurves.find((c) => c.rh === 100)!;
    let fogPath = '';
    if (satCurve.pts.length > 1) {
      const first = satCurve.pts[0];
      const last = satCurve.pts[satCurve.pts.length - 1];
      const topY = MARGIN.top - 40;
      const bottomY = MARGIN.top + PLOT_H + 40;
      const leftX = MARGIN.left - 40;
      const rightX = MARGIN.left + PLOT_W + 40;

      if (isAshrae) {
        // Above & left of the saturation curve (higher d / lower t)
        fogPath =
          satCurve.path +
          ` L${last.x.toFixed(1)},${topY} L${leftX},${topY} L${leftX},${first.y.toFixed(1)} Z`;
      } else {
        // Below & right of the saturation curve (higher d / lower t)
        fogPath =
          satCurve.path +
          ` L${rightX},${last.y.toFixed(1)} L${rightX},${bottomY} L${first.x.toFixed(1)},${bottomY} Z`;
      }
    }

    // 5. Isoenthalpy lines I = const
    const iMinEst = Math.floor(enthalpyFromTD(tMin, dMin, cpDry) / 10) * 10 - 10;
    const iMaxEst = Math.ceil(enthalpyFromTD(safeTMax, safeDMax, cpDry) / 10) * 10 + 10;
    const iStep = niceStep(iMaxEst - iMinEst, 22);
    // Изоэнтальпы и линии t_вт — прямые на I-d диаграмме Рамзина, но в проекциях d-t слегка изогнуты
    // (до ~1 K на I = 100 кДж/кг), поэтому рисуем их ломаной по точкам.
    const lineSamples = projection === 'ramzin' ? 1 : 24;
    const polyline = (
      pointAt: (k: number) => { x: number; y: number }
    ): string => {
      let path = '';
      for (let k = 0; k <= lineSamples; k++) {
        const p = pointAt(k / lineSamples);
        path += `${k === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)} `;
      }
      return path.trim();
    };

    const isoenthalps: {
      I: number;
      path: string;
      labelX?: number;
      labelY?: number;
    }[] = [];

    for (let I = iMinEst; I <= iMaxEst; I += iStep) {
      // Intersection with saturation curve (phi=100%)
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
      // Offset into fog zone along the isoenthalp (d > dSat)
      const dLbl = dSat + (safeDMax - dMin) * 0.055;
      const tLbl = tempFromID(I, dLbl, cpDry);
      const lp = toPoint(tLbl, dLbl);
      const inside =
        lp.x > MARGIN.left + 20 &&
        lp.x < MARGIN.left + PLOT_W - 14 &&
        lp.y > MARGIN.top + 16 &&
        lp.y < MARGIN.top + PLOT_H - 10;

      const path = polyline((f) => {
        const d = dMin + (safeDMax - dMin) * f;
        return toPoint(tempFromID(I, d, cpDry), d);
      });

      isoenthalps.push({
        I,
        path,
        labelX: inside ? lp.x : undefined,
        labelY: inside ? lp.y : undefined,
      });
    }

    // 5b. Compute clean rotated Enthalpy axis title inside the fog zone (parallel to tick line, never crossing 100%)
    const visibleTickPts = isoenthalps
      .filter((l) => l.labelX !== undefined && l.labelY !== undefined)
      .map((l) => ({ x: l.labelX!, y: l.labelY! }));

    let enthalpyTitle: { x: number; y: number; angle: number } | null = null;
    if (visibleTickPts.length >= 2) {
      const midIdx = Math.floor(visibleTickPts.length * 0.5);
      const a = visibleTickPts[Math.max(0, midIdx - 1)];
      const b = visibleTickPts[Math.min(visibleTickPts.length - 1, midIdx + 1)];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        // Normal pointing deeper into fog zone (up-left in ASHRAE, down-right in Ramzin/t-d)
        let nx = -dy / len;
        let ny = dx / len;
        if (isAshrae) {
          if (nx > 0) {
            nx = -nx;
            ny = -ny;
          }
        } else {
          if (ny < 0) {
            nx = -nx;
            ny = -ny;
          }
        }
        const mx = (a.x + b.x) / 2 + nx * 34;
        const my = (a.y + b.y) / 2 + ny * 34;
        if (
          mx > MARGIN.left + 70 &&
          mx < MARGIN.left + PLOT_W - 70 &&
          my > MARGIN.top + 35 &&
          my < MARGIN.top + PLOT_H - 25
        ) {
          enthalpyTitle = { x: mx, y: my, angle };
        }
      }
    }

    // 6. Optional wet-bulb temperature lines
    const wbLines: { twb: number; path: string }[] = [];
    if (settings.showWetBulbLines) {
      for (let twb = -10; twb <= 40; twb += 5) {
        const dSat = saturationHumidityRatio(twb, pressure);
        if (dSat > safeDMax + 6) continue;
        const hSat = enthalpyFromTD(twb, dSat, cpDry);
        const hWater = wetBulbMoistureEnthalpy(twb);
        const path = polyline((f) => {
          const d = dMin + (dSat - dMin) * f;
          const iAtD = hSat - (hWater * (dSat - d)) / 1000;
          return toPoint(tempFromID(iAtD, d, cpDry), d);
        });
        wbLines.push({ twb, path });
      }
    }

    // 7. Curvilinear Tolerance / Comfort Zone (bounded by true isotherms tMin..tMax & RH curves phiMin..phiMax)
    let toleranceZoneShape: { path: string; labelX: number; labelY: number; label: string } | null =
      null;
    const tz = settings.toleranceZone;
    if (tz?.enabled) {
      const ztMin = Math.min(tz.tMin, tz.tMax);
      const ztMax = Math.max(tz.tMin, tz.tMax);
      const zpMin = Math.max(0.5, Math.min(100, Math.min(tz.phiMin, tz.phiMax)));
      const zpMax = Math.max(0.5, Math.min(100, Math.max(tz.phiMin, tz.phiMax)));
      if (ztMax > ztMin && zpMax > zpMin) {
        const steps = 24;
        const ring: { x: number; y: number }[] = [];
        const ptAt = (t: number, phi: number) => {
          const pv = (phi / 100) * saturationVaporPressure(t);
          const d = humidityRatioFromPv(pv, pressure);
          return toPoint(t, d);
        };
        // Side 1: along phiMax from tMin -> tMax
        for (let i = 0; i <= steps; i++) {
          ring.push(ptAt(ztMin + ((ztMax - ztMin) * i) / steps, zpMax));
        }
        // Side 2: along tMax from phiMax -> phiMin
        for (let i = 1; i <= 8; i++) {
          ring.push(ptAt(ztMax, zpMax - ((zpMax - zpMin) * i) / 8));
        }
        // Side 3: along phiMin from tMax -> tMin
        for (let i = 1; i <= steps; i++) {
          ring.push(ptAt(ztMax - ((ztMax - ztMin) * i) / steps, zpMin));
        }
        // Side 4: along tMin from phiMin -> phiMax (closed by Z)
        for (let i = 1; i < 8; i++) {
          ring.push(ptAt(ztMin, zpMin + ((zpMax - zpMin) * i) / 8));
        }

        const path =
          ring.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') +
          ' Z';
        const center = ptAt((ztMin + ztMax) / 2, (zpMin + zpMax) / 2);
        toleranceZoneShape = {
          path,
          labelX: center.x,
          labelY: center.y,
          label: tz.label || 'Зона допуска',
        };
      }
    }

    return {
      dTicks,
      tTicks,
      isotherms,
      moistureLines,
      rhCurves,
      fogPath,
      isoenthalps,
      enthalpyTitle,
      wbLines,
      toleranceZoneShape,
    };
  }, [
    coords,
    dMin,
    safeDMax,
    tMin,
    safeTMax,
    pressure,
    cpDry,
    settings.showWetBulbLines,
    settings.toleranceZone,
    isAshrae,
    projection,
  ]);

  // Fit bounds to all visible processes
  const handleFitToProcesses = () => {
    const visible = evaluated.filter((r) => r.config.visible);
    if (visible.length === 0) return;
    let minD = Infinity;
    let maxD = -Infinity;
    let minT = Infinity;
    let maxT = -Infinity;
    for (const r of visible) {
      const pts = [
        r.startState,
        r.endState,
        ...(r.flow2State ? [r.flow2State] : []),
        ...(r.exhaustEndState ? [r.exhaustEndState] : []),
      ];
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

  const chartSubtitle =
    projection === 'ramzin'
      ? 'I-d диаграмма Рамзина (косоугольная 135°)'
      : 'd-t диаграмма Карриера / ASHRAE (t по X, d по Y)';

  return (
    <div className="card">
      <div className="card-header no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h2 className="card-title">Интерактивная диаграмма</h2>
          <div className="segmented" role="tablist" aria-label="Тип диаграммы">
            <button
              type="button"
              className={projection === 'ramzin' ? 'active' : ''}
              onClick={() => onUpdateSettings({ projection: 'ramzin' })}
              title="Косоугольная I-d диаграмма Рамзина (135°): d по X, наклонные изоэнтальпы I и восходящие изотермы t"
            >
              I-d (Рамзин, 135°)
            </button>
            <button
              type="button"
              className={projection === 'ashrae' ? 'active' : ''}
              onClick={() => onUpdateSettings({ projection: 'ashrae' })}
              title="Психометрическая d-t диаграмма Карриера / ASHRAE (90°): температура t по X, влагосодержание d по Y"
            >
              d-t (Карриер / ASHRAE)
            </button>
          </div>
        </div>

        <div className="card-toolbar">
          <button
            type="button"
            className={`btn btn-sm ${settings.toleranceZone?.enabled ? 'btn-primary' : ''}`}
            onClick={() =>
              onUpdateSettings({
                toleranceZone: {
                  ...(settings.toleranceZone ?? {
                    enabled: false,
                    label: 'Зона комфорта',
                    tMin: 20,
                    tMax: 24,
                    phiMin: 30,
                    phiMax: 60,
                  }),
                  enabled: !settings.toleranceZone?.enabled,
                },
              })
            }
            title="Показать/скрыть зону допуска по t и φ (границы настраиваются в Настройках)"
          >
            Зона допуска
          </button>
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

            {/* Plot frame */}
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

              {/* Curvilinear Tolerance / Comfort Zone */}
              {geometry.toleranceZoneShape && (
                <g pointerEvents="none">
                  <path
                    d={geometry.toleranceZoneShape.path}
                    fill={darkMode ? 'rgba(52, 211, 153, 0.16)' : 'rgba(16, 185, 129, 0.15)'}
                    stroke={darkMode ? '#34d399' : '#059669'}
                    strokeWidth={1.6}
                    strokeDasharray="5,3"
                  />
                  <text
                    x={geometry.toleranceZoneShape.labelX}
                    y={geometry.toleranceZoneShape.labelY}
                    fill={darkMode ? '#6ee7b7' : '#047857'}
                    fontSize={10.5}
                    fontWeight={600}
                    fontFamily="Inter, -apple-system, Segoe UI, sans-serif"
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {geometry.toleranceZoneShape.label}
                  </text>
                </g>
              )}

              {/* Moisture lines d = const (vertical in ramzin, horizontal in ashrae) */}
              {geometry.moistureLines.map((ml) => (
                <line
                  key={`d-${ml.d}`}
                  x1={isAshrae ? MARGIN.left : ml.x1}
                  y1={isAshrae ? ml.y1 : MARGIN.top}
                  x2={isAshrae ? MARGIN.left + PLOT_W : ml.x1}
                  y2={isAshrae ? ml.y1 : MARGIN.top + PLOT_H}
                  stroke={pal.grid}
                  strokeWidth={1}
                />
              ))}

              {/* Isoenthalpy lines I = const */}
              {geometry.isoenthalps.map((line) => (
                <g key={`i-${line.I}`}>
                  <path
                    d={line.path}
                    fill="none"
                    stroke={pal.isoenthalp}
                    strokeWidth={line.I % 20 === 0 ? 1.2 : 0.8}
                    strokeDasharray={line.I % 20 === 0 ? undefined : '4,3'}
                  />
                  {line.labelX !== undefined && line.labelY !== undefined && (
                    <text
                      x={line.labelX}
                      y={line.labelY}
                      fill={pal.isoenthalpText}
                      fontSize={11}
                      fontWeight={500}
                      fontFamily="Inter, -apple-system, Segoe UI, sans-serif"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {line.I}
                    </text>
                  )}
                </g>
              ))}

              {/* Isotherms t = const (vertical in ashrae, tilted in ramzin) */}
              {geometry.isotherms.map((iso) => (
                <line
                  key={`t-${iso.t}`}
                  x1={isAshrae ? iso.x1 : iso.x1}
                  y1={isAshrae ? MARGIN.top : iso.y1}
                  x2={isAshrae ? iso.x1 : iso.x2}
                  y2={isAshrae ? MARGIN.top + PLOT_H : iso.y2}
                  stroke={pal.isotherm}
                  strokeWidth={iso.t === 0 ? 1.4 : 0.9}
                  strokeOpacity={iso.t === 0 ? 0.9 : 0.65}
                />
              ))}

              {/* Optional Wet-bulb temperature lines */}
              {geometry.wbLines.map((wb) => (
                <path
                  key={`wb-${wb.twb}`}
                  d={wb.path}
                  fill="none"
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
                      strokeWidth={c.rh === 100 ? 2 : c.rh % 20 === 0 ? 1.2 : 0.95}
                    />
                  )}
                  {c.labelPt && (
                    <g transform={`translate(${c.labelPt.x.toFixed(1)},${c.labelPt.y.toFixed(1)})`}>
                      <rect
                        x={c.rh === 100 ? -16.5 : -13.5}
                        y={-7.5}
                        width={c.rh === 100 ? 33 : 27}
                        height={15}
                        rx={3}
                        fill={pal.plotBg}
                        fillOpacity={0.92}
                      />
                      <text
                        x={0}
                        y={0.5}
                        fill={c.rh === 100 ? pal.rhSat : pal.rhText}
                        fontSize={10.5}
                        fontWeight={c.rh === 100 ? 700 : 600}
                        fontFamily="Arial, Helvetica, sans-serif"
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {c.rh}%
                      </text>
                    </g>
                  )}
                </g>
              ))}

              {/* Enthalpy axis title cleanly placed inside fog zone (parallel to enthalpy scale) */}
              {geometry.enthalpyTitle ? (
                <text
                  x={0}
                  y={0}
                  transform={`translate(${geometry.enthalpyTitle.x.toFixed(1)},${geometry.enthalpyTitle.y.toFixed(1)}) rotate(${geometry.enthalpyTitle.angle.toFixed(1)})`}
                  fill={pal.isoenthalpText}
                  fontSize={11.5}
                  fontWeight={600}
                  textAnchor="middle"
                  dominantBaseline="central"
                  opacity={0.85}
                >
                  Энтальпия I, кДж/кг
                </text>
              ) : (
                <text
                  x={isAshrae ? MARGIN.left + 16 : MARGIN.left + PLOT_W - 16}
                  y={isAshrae ? MARGIN.top + 22 : MARGIN.top + PLOT_H - 18}
                  fill={pal.isoenthalpText}
                  fontSize={11.5}
                  fontWeight={600}
                  textAnchor={isAshrae ? 'start' : 'end'}
                  opacity={0.85}
                >
                  Энтальпия I, кДж/кг
                </text>
              )}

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
                  const p1 = coords.toPoint(r.startState.t, r.startState.d);
                  const p2 = coords.toPoint(r.endState.t, r.endState.d);
                  const pf2 = r.flow2State
                    ? coords.toPoint(r.flow2State.t, r.flow2State.d)
                    : null;
                  const pe2 = r.exhaustEndState
                    ? coords.toPoint(r.exhaustEndState.t, r.exhaustEndState.d)
                    : null;
                  const color = r.config.color;

                  return (
                    <g
                      key={r.config.id}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => onHighlight(r.config.id)}
                      onMouseLeave={() => onHighlight(null)}
                      onClick={() => onEditProcess(r.config.id)}
                    >
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="transparent"
                        strokeWidth={14}
                      />
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={color}
                        strokeWidth={strokeW}
                        strokeLinecap="round"
                      />
                      {renderArrowHead(p1.x, p1.y, p2.x, p2.y, color)}

                      {pf2 && (
                        <>
                          <line
                            x1={pf2.x}
                            y1={pf2.y}
                            x2={pe2 ? pe2.x : p2.x}
                            y2={pe2 ? pe2.y : p2.y}
                            stroke={color}
                            strokeWidth={pe2 ? strokeW * 0.85 : strokeW}
                            strokeDasharray="6,3"
                            strokeLinecap="round"
                            opacity={pe2 ? 0.85 : 1}
                          />
                          {renderArrowHead(
                            pf2.x,
                            pf2.y,
                            pe2 ? pe2.x : p2.x,
                            pe2 ? pe2.y : p2.y,
                            color
                          )}
                          <circle
                            cx={pf2.x}
                            cy={pf2.y}
                            r={isHi ? 6 : 4.5}
                            fill={pal.bg}
                            stroke={color}
                            strokeWidth={2.2}
                          />
                          {settings.showPointNumbers && r.flow2Num !== undefined && (
                            <g transform={`translate(${pf2.x + 9}, ${pf2.y - 10})`}>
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
                          {pe2 && (
                            <>
                              <circle
                                cx={pe2.x}
                                cy={pe2.y}
                                r={isHi ? 6 : 4.5}
                                fill={color}
                                stroke={pal.bg}
                                strokeWidth={1.6}
                                opacity={0.85}
                              />
                              {settings.showPointNumbers && r.exhaustEndNum !== undefined && (
                                <g transform={`translate(${pe2.x + 12}, ${pe2.y + 12})`}>
                                  <rect
                                    x={-9}
                                    y={-9}
                                    width={18}
                                    height={16}
                                    rx={4}
                                    fill={color}
                                    opacity={0.85}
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
                                    {r.exhaustEndNum}
                                  </text>
                                </g>
                              )}
                            </>
                          )}
                        </>
                      )}

                      <circle
                        cx={p1.x}
                        cy={p1.y}
                        r={isHi ? 6 : 4.5}
                        fill={pal.bg}
                        stroke={color}
                        strokeWidth={2.2}
                      />
                      <circle
                        cx={p2.x}
                        cy={p2.y}
                        r={isHi ? 6.5 : 5}
                        fill={color}
                        stroke={pal.bg}
                        strokeWidth={1.6}
                      />

                      {settings.showPointNumbers && (() => {
                        const nearLeft = p1.x - 20 < MARGIN.left;
                        const sbx = nearLeft ? p1.x + 12 : p1.x - 11;
                        const sby = Math.max(
                          MARGIN.top + 11,
                          Math.min(MARGIN.top + PLOT_H - 11, nearLeft ? p1.y + 11 : p1.y - 11)
                        );
                        const ebx = p2.x + 21 > MARGIN.left + PLOT_W ? p2.x - 12 : p2.x + 12;
                        const eby = Math.max(
                          MARGIN.top + 11,
                          Math.min(MARGIN.top + PLOT_H - 11, p2.y - 11)
                        );
                        return (
                        <>
                          <g transform={`translate(${sbx}, ${sby})`}>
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
                          <g transform={`translate(${ebx}, ${eby})`}>
                            <rect x={-9} y={-9} width={18} height={16} rx={4} fill={color} />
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
                        );
                      })()}

                      <title>
                        {`${r.config.name}\nНачало №${r.startNum}: t=${fmt(r.startState.t, 1)}°C, φ=${fmt(r.startState.phi, 1)}%, d=${fmt(r.startState.d, 1)} г/кг\nКонец №${r.endNum}: t=${fmt(r.endState.t, 1)}°C, φ=${fmt(r.endState.phi, 1)}%, d=${fmt(r.endState.d, 1)} г/кг${r.Q !== null ? `\nQ = ${fmt(r.Q, 1)} кВт` : ''}${r.W !== null ? `, W = ${fmt(r.W, 1)} кг/ч` : ''}`}
                      </title>
                    </g>
                  );
                })}
            </g>

            {/* Bottom X-axis ticks */}
            {isAshrae
              ? geometry.isotherms.map((iso) => (
                  <g key={`xt-${iso.t}`}>
                    <line
                      x1={iso.x1}
                      y1={MARGIN.top + PLOT_H}
                      x2={iso.x1}
                      y2={MARGIN.top + PLOT_H + 5}
                      stroke={pal.gridStrong}
                    />
                    <text
                      x={iso.x1}
                      y={MARGIN.top + PLOT_H + 19}
                      fill={pal.axisText}
                      fontSize={11.5}
                      fontFamily="Inter, -apple-system, Segoe UI, sans-serif"
                      textAnchor="middle"
                    >
                      {iso.t}
                    </text>
                  </g>
                ))
              : geometry.moistureLines.map((ml) => (
                  <g key={`xd-${ml.d}`}>
                    <line
                      x1={ml.x1}
                      y1={MARGIN.top + PLOT_H}
                      x2={ml.x1}
                      y2={MARGIN.top + PLOT_H + 5}
                      stroke={pal.gridStrong}
                    />
                    <text
                      x={ml.x1}
                      y={MARGIN.top + PLOT_H + 19}
                      fill={pal.axisText}
                      fontSize={11.5}
                      fontFamily="Inter, -apple-system, Segoe UI, sans-serif"
                      textAnchor="middle"
                    >
                      {ml.d}
                    </text>
                  </g>
                ))}
            <text
              x={MARGIN.left + PLOT_W / 2}
              y={SVG_H - 14}
              fill={pal.axisTitle}
              fontSize={13}
              fontWeight={600}
              textAnchor="middle"
            >
              {isAshrae
                ? 'Температура по сухому термометру t, °C'
                : 'Влагосодержание d, г/кг сухого воздуха'}
            </text>

            {/* Left Y-axis ticks */}
            {isAshrae
              ? geometry.moistureLines.map((ml) => (
                  <g key={`yd-${ml.d}`}>
                    <line
                      x1={MARGIN.left - 5}
                      y1={ml.y1}
                      x2={MARGIN.left}
                      y2={ml.y1}
                      stroke={pal.gridStrong}
                    />
                    <text
                      x={MARGIN.left - 10}
                      y={ml.y1 + 4}
                      fill={pal.axisText}
                      fontSize={11.5}
                      fontFamily="Inter, -apple-system, Segoe UI, sans-serif"
                      textAnchor="end"
                    >
                      {ml.d}
                    </text>
                  </g>
                ))
              : geometry.isotherms.map((iso) => {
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
                        fontFamily="Inter, -apple-system, Segoe UI, sans-serif"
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
              {isAshrae
                ? 'Влагосодержание d, г/кг сухого воздуха'
                : 'Температура по сухому термометру t, °C'}
            </text>

            {/* Right-side ticks for tilted Ramzin isotherms (outside plot to avoid RH label overlap) */}
            {projection === 'ramzin' &&
              geometry.isotherms.map((iso) => {
                if (
                  iso.y2 < MARGIN.top + 6 ||
                  iso.y2 > MARGIN.top + PLOT_H - 6 ||
                  iso.t % 10 !== 0
                ) {
                  return null;
                }
                return (
                  <g key={`ytr-${iso.t}`}>
                    <line
                      x1={MARGIN.left + PLOT_W}
                      y1={iso.y2}
                      x2={MARGIN.left + PLOT_W + 5}
                      y2={iso.y2}
                      stroke={pal.gridStrong}
                    />
                    <text
                      x={MARGIN.left + PLOT_W + 9}
                      y={iso.y2 + 3.5}
                      fill={pal.axisText}
                      fontSize={11}
                      fontFamily="Inter, -apple-system, Segoe UI, sans-serif"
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
              y={21}
              fill={pal.axisText}
              fontSize={11.5}
              fontFamily="JetBrains Mono, monospace"
            >
              {chartSubtitle} • Pб = {pressure} Па
            </text>
          </svg>
        </div>

        {/* Interactive Cursor HUD */}
        <div className="cursor-hud no-print">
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
