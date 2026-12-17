import type { EvaluatedProcess } from './types';

export interface CarrierPreset {
  id: string;
  label: string;
  deltaT: number; // K
  cp: number;     // kJ/(kg·K)
  rho: number;    // kg/m³
  isElectric?: boolean;
  isDx?: boolean;
}

export const HEAT_CARRIERS: CarrierPreset[] = [
  { id: 'water_80_60', label: 'Вода 80/60 °C (Δt = 20 K)', deltaT: 20, cp: 4.187, rho: 978 },
  { id: 'water_90_70', label: 'Вода 90/70 °C (Δt = 20 K)', deltaT: 20, cp: 4.187, rho: 972 },
  { id: 'water_70_50', label: 'Вода 70/50 °C (Δt = 20 K)', deltaT: 20, cp: 4.187, rho: 983 },
  { id: 'water_60_40', label: 'Вода 60/40 °C (Δt = 20 K)', deltaT: 20, cp: 4.187, rho: 988 },
  { id: 'glycol40_70_50', label: 'Пропиленгликоль 40% 70/50 °C', deltaT: 20, cp: 3.75, rho: 1020 },
  { id: 'electric_380', label: 'Электрокалорифер (380 В, 3ф)', deltaT: 0, cp: 0, rho: 0, isElectric: true },
];

export const COOL_CARRIERS: CarrierPreset[] = [
  { id: 'water_7_12', label: 'Вода 7/12 °C (Δt = 5 K)', deltaT: 5, cp: 4.187, rho: 999 },
  { id: 'water_6_11', label: 'Вода 6/11 °C (Δt = 5 K)', deltaT: 5, cp: 4.187, rho: 999 },
  { id: 'glycol30_5_10', label: 'Пропиленгликоль 30% 5/10 °C', deltaT: 5, cp: 3.85, rho: 1030 },
  { id: 'glycol40_0_5', label: 'Пропиленгликоль 40% 0/5 °C', deltaT: 5, cp: 3.70, rho: 1040 },
  { id: 'dx_freon', label: 'Фреон (ККБ / DX)', deltaT: 0, cp: 0, rho: 0, isDx: true },
];

export interface SummaryOptions {
  safetyFactor: number; // e.g. 1.10 (+10%)
  heatCarrierId: string;
  coolCarrierId: string;
}

export interface AhuSummary {
  /** Нагрев калориферами (процессы типа heating + положительные custom), кВт */
  heaterKw: number;
  heaterDesignKw: number;
  heaterStages: { name: string; qKw: number }[];
  /** Расход теплоносителя (или ток для ТЭН) */
  heatFlowKgH: number | null;
  heatFlowM3H: number | null;
  heatElectricCurrentA: number | null;
  heatCarrier: CarrierPreset;

  /** Охлаждение (процессы типа cooling + отрицательные custom), кВт (положительная величина) */
  coolerKw: number;
  coolerDesignKw: number;
  coolerSensKw: number;
  coolerLatentKw: number;
  coolerShr: number | null;
  coolerStages: { name: string; qKw: number; shr: number | null }[];
  /** Расход холодоносителя */
  coolFlowKgH: number | null;
  coolFlowM3H: number | null;
  coolCarrier: CarrierPreset;

  /** Рекуперация: > 0 — экономия тепла (зима), < 0 — экономия холода (лето) */
  recupKw: number;
  recupAbsKw: number;
  recupSavingsPct: number | null;
  recupMode: 'none' | 'heat' | 'cool';

  /** Увлажнение */
  steamKgH: number;
  steamPowerKw: number;
  adiabaticWaterKgH: number;
  totalHumKgH: number;

  /** Конденсат / дренаж и адсорбционное осушение */
  coolerCondensateKgH: number;
  recupCondensateKgH: number;
  totalCondensateKgH: number;
  adsorptionDehumKgH: number;

  /** Помещение (процессы angular — тепло-/влагоизбытки, не нагрузка на теплоноситель) */
  roomHeatKw: number;
  roomMoistureKgH: number;
  hasRoomProcess: boolean;

  safetyFactor: number;
}

export function computeAhuSummary(
  evaluated: EvaluatedProcess[],
  options: SummaryOptions
): AhuSummary {
  const safetyFactor = Math.max(1, Math.min(2, options.safetyFactor || 1));
  const heatCarrier =
    HEAT_CARRIERS.find((c) => c.id === options.heatCarrierId) ?? HEAT_CARRIERS[0];
  const coolCarrier =
    COOL_CARRIERS.find((c) => c.id === options.coolCarrierId) ?? COOL_CARRIERS[0];

  let heaterKw = 0;
  const heaterStages: { name: string; qKw: number }[] = [];

  let coolerKw = 0;
  let coolerSensKw = 0;
  const coolerStages: { name: string; qKw: number; shr: number | null }[] = [];
  let coolerCondensateKgH = 0;

  let recupKw = 0;
  let recupCondensateKgH = 0;

  let steamKgH = 0;
  let steamPowerKw = 0;
  let adiabaticWaterKgH = 0;
  let adsorptionDehumKgH = 0;

  let roomHeatKw = 0;
  let roomMoistureKgH = 0;
  let hasRoomProcess = false;

  for (const r of evaluated) {
    if (!r.config.visible) continue;
    const t = r.config.type;

    if (t === 'heating' && r.Q !== null && r.Q > 0) {
      heaterKw += r.Q;
      heaterStages.push({ name: r.config.name, qKw: r.Q });
    } else if (t === 'cooling' && r.Q !== null && r.Q < 0) {
      const qAbs = Math.abs(r.Q);
      coolerKw += qAbs;
      if (r.Q_sens !== null && r.Q_sens !== undefined) {
        coolerSensKw += Math.abs(r.Q_sens);
      } else {
        coolerSensKw += qAbs;
      }
      coolerStages.push({ name: r.config.name, qKw: qAbs, shr: r.SHR ?? null });
      if (r.W !== null && r.W < 0) {
        coolerCondensateKgH += Math.abs(r.W);
      }
    } else if (t === 'recuperation') {
      if (r.Q !== null) recupKw += r.Q;
      if (r.exhaustCondensateW && r.exhaustCondensateW > 0) {
        recupCondensateKgH += r.exhaustCondensateW;
      }
    } else if (t === 'steam') {
      if (r.W !== null && r.W > 0) steamKgH += r.W;
      if (r.Q !== null && r.Q > 0) steamPowerKw += r.Q;
    } else if (t === 'adiabatic_humidification') {
      if (r.W !== null && r.W > 0) adiabaticWaterKgH += r.W;
    } else if (t === 'adiabatic_dehumidification') {
      if (r.W !== null && r.W < 0) adsorptionDehumKgH += Math.abs(r.W);
    } else if (t === 'angular') {
      hasRoomProcess = true;
      if (r.Q !== null) roomHeatKw += r.Q;
      if (r.W !== null) roomMoistureKgH += r.W;
    } else if (t === 'custom') {
      if (r.Q !== null && r.Q > 0) {
        heaterKw += r.Q;
        heaterStages.push({ name: r.config.name, qKw: r.Q });
      } else if (r.Q !== null && r.Q < 0) {
        const qAbs = Math.abs(r.Q);
        coolerKw += qAbs;
        coolerSensKw += r.Q_sens !== null && r.Q_sens !== undefined ? Math.abs(r.Q_sens) : qAbs;
        coolerStages.push({ name: r.config.name, qKw: qAbs, shr: r.SHR ?? null });
      }
      if (r.W !== null && r.W < 0) coolerCondensateKgH += Math.abs(r.W);
    }
  }

  const heaterDesignKw = heaterKw * safetyFactor;
  const coolerDesignKw = coolerKw * safetyFactor;
  const coolerLatentKw = Math.max(0, coolerKw - coolerSensKw);
  const coolerShr = coolerKw > 1e-4 ? Math.min(1, coolerSensKw / coolerKw) : null;

  let heatFlowKgH: number | null = null;
  let heatFlowM3H: number | null = null;
  let heatElectricCurrentA: number | null = null;
  if (heaterDesignKw > 1e-4) {
    if (heatCarrier.isElectric) {
      // 3-фазная сеть 380 В, cos φ = 1
      heatElectricCurrentA = (heaterDesignKw * 1000) / (Math.sqrt(3) * 380);
    } else if (heatCarrier.deltaT > 0 && heatCarrier.cp > 0) {
      heatFlowKgH = (heaterDesignKw * 3600) / (heatCarrier.cp * heatCarrier.deltaT);
      heatFlowM3H = heatFlowKgH / heatCarrier.rho;
    }
  }

  let coolFlowKgH: number | null = null;
  let coolFlowM3H: number | null = null;
  if (coolerDesignKw > 1e-4 && !coolCarrier.isDx && coolCarrier.deltaT > 0 && coolCarrier.cp > 0) {
    coolFlowKgH = (coolerDesignKw * 3600) / (coolCarrier.cp * coolCarrier.deltaT);
    coolFlowM3H = coolFlowKgH / coolCarrier.rho;
  }

  const recupAbsKw = Math.abs(recupKw);
  let recupMode: 'none' | 'heat' | 'cool' = 'none';
  let recupSavingsPct: number | null = null;
  if (recupKw > 0.05) {
    recupMode = 'heat';
    recupSavingsPct = (recupKw / (recupKw + heaterKw)) * 100;
  } else if (recupKw < -0.05) {
    recupMode = 'cool';
    const denom = recupAbsKw + coolerKw;
    recupSavingsPct = denom > 0.05 ? (recupAbsKw / denom) * 100 : null;
  }

  return {
    heaterKw,
    heaterDesignKw,
    heaterStages,
    heatFlowKgH,
    heatFlowM3H,
    heatElectricCurrentA,
    heatCarrier,
    coolerKw,
    coolerDesignKw,
    coolerSensKw,
    coolerLatentKw,
    coolerShr,
    coolerStages,
    coolFlowKgH,
    coolFlowM3H,
    coolCarrier,
    recupKw,
    recupAbsKw,
    recupSavingsPct,
    recupMode,
    steamKgH,
    steamPowerKw,
    adiabaticWaterKgH,
    totalHumKgH: steamKgH + adiabaticWaterKgH,
    coolerCondensateKgH,
    recupCondensateKgH,
    totalCondensateKgH: coolerCondensateKgH + recupCondensateKgH,
    adsorptionDehumKgH,
    roomHeatKw,
    roomMoistureKgH,
    hasRoomProcess,
    safetyFactor,
  };
}
