import type { AirState, ChartSettings, FlowMode } from './types';

export const R_DRY = 287.055; // J/(kg·K)
export const R_0 = 2501.0;    // kJ/kg, latent heat of vaporization at 0°C
export const CP_VAP = 1.86;   // kJ/(kg·K), specific heat of water vapor
export const CW_LIQ = 4.186;  // kJ/(kg·K), specific heat of liquid water
export const MOLAR_RATIO = 621.98; // g/kg
export const H_FUSION = 333.4; // kJ/kg, latent heat of fusion of ice at 0°C
export const CP_ICE = 2.1;     // kJ/(kg·K), specific heat of ice

/**
 * Допустимый диапазон температур расчёта (°C).
 * Нижняя граница — предел поиска мокрого термометра и формулы давления над льдом,
 * верхняя — ниже температуры кипения при нормальном давлении, где d стремится к бесконечности.
 */
export const T_MIN_VALID = -60;
export const T_MAX_VALID = 95;

/**
 * Энтальпия насыщенного/перегретого водяного пара при атмосферном давлении (кДж/кг),
 * отсчёт от жидкой воды при 0 °C. Линейная аппроксимация по IAPWS-95:
 * h = 2675.6 + 2.0·(t − 100), погрешность < 1 кДж/кг в диапазоне 100…200 °C.
 * Пар холоднее 100 °C при атмосферном давлении конденсируется, поэтому t ограничена снизу.
 */
export function steamEnthalpy(steamTemp: number): number {
  return 2675.6 + 2.0 * (Math.max(100, steamTemp) - 100);
}

/**
 * Энтальпия влаги (кДж/кг), подводимой/отводимой в процессе с постоянной температурой
 * мокрого термометра: вода при t_вт (t_вт ≥ 0) или лёд при t_вт (t_вт < 0).
 */
export function wetBulbMoistureEnthalpy(twb: number): number {
  return twb >= 0 ? CW_LIQ * twb : -H_FUSION + CP_ICE * twb;
}

/**
 * Atmospheric pressure (Pa) from elevation above sea level (m)
 * Standard barometric formula (ASHRAE).
 */
export function pressureFromAltitude(altitudeMeters: number): number {
  return Math.round(101325 * Math.pow(1 - 2.25577e-5 * altitudeMeters, 5.2559));
}

/**
 * Saturation vapor pressure p_s (Pa) as a function of temperature t (°C).
 * Huang (2018) formula — matches ASHRAE/IAPWS within <0.02% over -80..100°C.
 */
export function saturationVaporPressure(t: number): number {
  if (t > 0) {
    return Math.exp(34.494 - 4924.99 / (t + 237.1)) / Math.pow(t + 105.0, 1.57);
  }
  return Math.exp(43.494 - 6545.8 / (t + 278.0)) / Math.pow(t + 868.0, 2);
}

/**
 * Humidity ratio d (g/kg dry air) from partial vapor pressure p_v (Pa) and pressure P (Pa).
 */
export function humidityRatioFromPv(pv: number, pressure: number): number {
  const clampedPv = Math.max(0, Math.min(pv, pressure * 0.99));
  return (MOLAR_RATIO * clampedPv) / (pressure - clampedPv);
}

/**
 * Partial vapor pressure p_v (Pa) from humidity ratio d (g/kg) and pressure P (Pa).
 */
export function pvFromHumidityRatio(d: number, pressure: number): number {
  const safeD = Math.max(0, d);
  return (safeD * pressure) / (MOLAR_RATIO + safeD);
}

/**
 * Saturation humidity ratio d_s (g/kg) at temperature t (°C) and pressure P (Pa).
 */
export function saturationHumidityRatio(t: number, pressure: number): number {
  const ps = saturationVaporPressure(t);
  return humidityRatioFromPv(ps, pressure);
}

/**
 * Specific enthalpy I (kJ/kg dry air) from t (°C) and d (g/kg).
 */
export function enthalpyFromTD(t: number, d: number, cpDry = 1.006): number {
  const dKg = d / 1000.0;
  return cpDry * t + (R_0 + CP_VAP * t) * dKg;
}

/**
 * Dry-bulb temperature t (°C) from enthalpy I (kJ/kg) and humidity ratio d (g/kg).
 */
export function tempFromID(I: number, d: number, cpDry = 1.006): number {
  const dKg = d / 1000.0;
  return (I - R_0 * dKg) / (cpDry + CP_VAP * dKg);
}

/**
 * Humidity ratio d (g/kg) from temperature t (°C) and enthalpy I (kJ/kg).
 */
export function humidityRatioFromTI(t: number, I: number, cpDry = 1.006): number {
  return ((I - cpDry * t) / (R_0 + CP_VAP * t)) * 1000.0;
}

/**
 * Плотность сухого воздуха в смеси ρ_сух (кг сухого воздуха на м³ влажного воздуха):
 * (P − p_v) / (R·T). Именно она связывает объёмный расход L и массовый расход G
 * сухого воздуха, на котором построены все балансы (I — кДж/кг сухого воздуха).
 */
export function dryAirDensity(t: number, pv: number, pressure: number): number {
  return (pressure - pv) / (R_DRY * (t + 273.15));
}

/**
 * Плотность влажного воздуха ρ (кг/м³): ρ_сух · (1 + d/1000).
 */
export function humidAirDensity(t: number, pv: number, d: number, pressure: number): number {
  return dryAirDensity(t, pv, pressure) * (1 + d / 1000.0);
}

/**
 * Dew point temperature t_dp (°C) by bisection inverse of saturationVaporPressure(t) = p_v.
 */
export function dewPointFromPv(pv: number): number {
  if (pv <= 0.1) return -80;
  let lo = -80;
  let hi = 100;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (saturationVaporPressure(mid) < pv) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Thermodynamic wet-bulb temperature t_wb (°C) via adiabatic saturation energy balance:
 * I(t, d) = I(t_wb, d_s(t_wb)) - h_w(t_wb) * (d_s(t_wb) - d) / 1000
 * где h_w — энтальпия испаряемой влаги: вода (c_w·t_вт) при t_вт ≥ 0 и лёд
 * (−333.4 + 2.1·t_вт) при t_вт < 0 (мокрый термометр, покрытый льдом).
 */
export function wetBulbTemperature(
  t: number,
  d: number,
  pressure: number,
  cpDry = 1.006
): number {
  const h = enthalpyFromTD(t, d, cpDry);

  // Правая часть баланса при пробной температуре мокрого термометра tw; null — за пределом насыщения.
  const hSatAt = (tw: number): number | null => {
    const ps = saturationVaporPressure(tw);
    if (ps >= pressure * 0.98) return null;
    const ds = humidityRatioFromPv(ps, pressure);
    return enthalpyFromTD(tw, ds, cpDry) - wetBulbMoistureEnthalpy(tw) * ((ds - d) / 1000.0);
  };
  const bisect = (lo: number, hi: number): number => {
    for (let i = 0; i < 64; i++) {
      const mid = 0.5 * (lo + hi);
      const hs = hSatAt(mid);
      if (hs !== null && hs < h) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };

  // На границе вода/лёд (t_вт = 0) баланс имеет скачок на H_FUSION·(d_s − d)/1000, поэтому
  // в узком диапазоне состояний есть два корня. Берём водяной, если он неотрицателен
  // (как в таблицах ASHRAE), иначе — корень для мокрого термометра, покрытого льдом.
  const hWaterAtZero = hSatAt(0);
  const hiWater = Math.min(t + 1, 95);
  if (hiWater >= 0 && hWaterAtZero !== null && hWaterAtZero <= h) {
    return bisect(0, hiWater);
  }
  return bisect(-60, Math.min(0, t + 1));
}

/**
 * Construct full AirState from (t, d) + flow specification.
 */
export function buildStateFromTD(
  t: number,
  dInput: number,
  settings: Pick<ChartSettings, 'pressure' | 'cpDry'>,
  flowMode: FlowMode,
  flowValue: number
): AirState {
  const { pressure, cpDry } = settings;
  // Температура вне области применимости формул — ограничиваем и помечаем (см. T_MIN_VALID/T_MAX_VALID).
  let clamped = false;
  let tIn = t;
  if (!Number.isFinite(tIn)) tIn = 0;
  if (tIn < T_MIN_VALID || tIn > T_MAX_VALID) {
    tIn = Math.min(T_MAX_VALID, Math.max(T_MIN_VALID, tIn));
    clamped = true;
  } else if (tIn !== t) {
    clamped = true;
  }
  t = tIn;

  const ps = saturationVaporPressure(t);
  const dSat = humidityRatioFromPv(ps, pressure);
  let d = Math.max(0, dInput);
  let saturated = false;
  if (d > dSat) {
    d = dSat;
    saturated = true;
  }
  const pv = pvFromHumidityRatio(d, pressure);
  const phi = Math.min(100, Math.max(0, (pv / ps) * 100));
  const I = enthalpyFromTD(t, d, cpDry);
  const rhoDa = dryAirDensity(t, pv, pressure);
  const rho = humidAirDensity(t, pv, d, pressure);
  const t_dp = dewPointFromPv(pv);
  const t_wb = wetBulbTemperature(t, d, pressure, cpDry);

  // G — массовый расход СУХОГО воздуха (основа всех балансов), L — объёмный расход влажного воздуха.
  const G = flowMode === 'mass' ? flowValue : flowValue * rhoDa;
  const L = flowMode === 'volumetric' ? flowValue : flowValue / rhoDa;

  return {
    t,
    t_wb,
    t_dp,
    phi,
    d,
    I,
    rho,
    rho_da: rhoDa,
    p_v: pv,
    p_s: ps,
    L,
    G,
    saturated,
    clamped,
  };
}

/**
 * Construct full AirState from (t, phi%) + flow specification.
 */
export function buildStateFromTPhi(
  t: number,
  phiInput: number,
  settings: Pick<ChartSettings, 'pressure' | 'cpDry'>,
  flowMode: FlowMode,
  flowValue: number
): AirState {
  const phi = Math.min(100, Math.max(0, phiInput));
  const ps = saturationVaporPressure(t);
  const pv = (phi / 100) * ps;
  const d = humidityRatioFromPv(pv, settings.pressure);
  return buildStateFromTD(t, d, settings, flowMode, flowValue);
}

/**
 * Construct full AirState from (t, I) + flow specification.
 */
export function buildStateFromTI(
  t: number,
  I: number,
  settings: Pick<ChartSettings, 'pressure' | 'cpDry'>,
  flowMode: FlowMode,
  flowValue: number
): AirState {
  const d = humidityRatioFromTI(t, I, settings.cpDry);
  return buildStateFromTD(t, d, settings, flowMode, flowValue);
}

/**
 * Solve saturation temperature t (°C) along a given enthalpy I (kJ/kg) at phi = 100%.
 */
export function saturationTempFromEnthalpy(
  I: number,
  settings: Pick<ChartSettings, 'pressure' | 'cpDry'>
): number {
  let lo = -60;
  let hi = 90;
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    const ds = saturationHumidityRatio(mid, settings.pressure);
    const hMid = enthalpyFromTD(mid, ds, settings.cpDry);
    if (hMid < I) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Solve temperature t (°C) along a constant-slope ray:
 * I(t, d(t, targetPhi)) - I0 = raySlope * (d(t, targetPhi) - d0) / 1000
 * where raySlope is kJ/kg of moisture (e.g. h_steam ≈ 2676 for steam, or cw*t_wb for adiabatic).
 */
export function solveTempOnRayAtPhi(
  I0: number,
  d0: number,
  raySlope: number,
  targetPhi: number,
  settings: Pick<ChartSettings, 'pressure' | 'cpDry'>,
  tLo = -50,
  tHi = 95
): number {
  const phiFrac = Math.min(1, Math.max(0.001, targetPhi / 100));
  let lo = tLo;
  let hi = tHi;

  const residual = (t: number) => {
    const ps = saturationVaporPressure(t);
    const d = humidityRatioFromPv(phiFrac * ps, settings.pressure);
    const h = enthalpyFromTD(t, d, settings.cpDry);
    return h - I0 - raySlope * ((d - d0) / 1000.0);
  };

  const rLo = residual(lo);
  const rHi = residual(hi);
  const increasing = rHi >= rLo;

  for (let i = 0; i < 70; i++) {
    const mid = 0.5 * (lo + hi);
    const r = residual(mid);
    if ((increasing && r < 0) || (!increasing && r > 0)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Solve humidity ratio d (g/kg) on a ray I(t, d) - I0 = raySlope * (d - d0)/1000 for a given t.
 */
export function solveDOnRayAtTemp(
  I0: number,
  d0: number,
  raySlope: number,
  targetT: number,
  cpDry = 1.006
): number {
  // cpDry*t + (R_0 + CP_VAP*t)*(d/1000) - I0 = raySlope * (d - d0)/1000
  // (d/1000) * (R_0 + CP_VAP*t - raySlope) = I0 - cpDry*t - raySlope*(d0/1000)
  const denom = R_0 + CP_VAP * targetT - raySlope;
  if (Math.abs(denom) < 1e-6) return d0;
  const dKg = (I0 - cpDry * targetT - raySlope * (d0 / 1000.0)) / denom;
  return dKg * 1000.0;
}
