import { enthalpyFromTD } from '../engine/psychrometrics';

/** Наклон оси: кДж/кг на (г/кг), вычитаемый из I при построении косоугольной диаграммы Рамзина. */
export const RAMZIN_SKEW = 2.501;

/**
 * Вертикальный диапазон косоугольной диаграммы: ордината y = I − RAMZIN_SKEW·d.
 * Берётся по всем четырём углам области (t, d) — при больших t и d ордината выше,
 * чем при d = 0, поэтому ограничение по одной только tmax обрезало бы жаркие влажные состояния.
 */
export function ramzinYRange(
  tMin: number,
  tMax: number,
  dMin: number,
  dMax: number,
  cpDry: number,
  topPad = 4
): { yMin: number; yMax: number } {
  const y = (t: number, d: number) => enthalpyFromTD(t, d, cpDry) - RAMZIN_SKEW * d;
  const corners = [y(tMin, dMin), y(tMin, dMax), y(tMax, dMin), y(tMax, dMax)];
  return { yMin: Math.min(...corners), yMax: Math.max(...corners) + topPad };
}
