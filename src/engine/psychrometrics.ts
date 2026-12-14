import type { AirState, ChartSettings, FlowMode } from './types';

export const R_DRY = 287.055; // J/(kg·K)
export const R_0 = 2501.0;    // kJ/kg, latent heat of vaporization at 0°C
export const CP_VAP = 1.86;   // kJ/(kg·K), specific heat of water vapor
export const CW_LIQ = 4.186;  // kJ/(kg·K), specific heat of liquid water
export const MOLAR_RATIO = 621.98; // g/kg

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
 * Air density rho (kg/m³) — ideal gas formula matching SoftHVAC & HVAC engineering standards.
 */
export function airDensity(t: number, pressure: number): number {
  return pressure / (R_DRY * (t + 273.15));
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
 * I(t, d) = I(t_wb, d_s(t_wb)) - c_w * max(t_wb, 0) * (d_s(t_wb) - d) / 1000
 */
export function wetBulbTemperature(
  t: number,
  d: number,
  pressure: number,
  cpDry = 1.006
): number {
  const h = enthalpyFromTD(t, d, cpDry);
  let lo = -60;
  let hi = Math.min(t + 1, 95);

  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    const ps = saturationVaporPressure(mid);
    if (ps >= pressure * 0.98) {
      hi = mid;
      continue;
    }
    const ds = humidityRatioFromPv(ps, pressure);
    const hSat = enthalpyFromTD(mid, ds, cpDry) - CW_LIQ * Math.max(mid, 0) * ((ds - d) / 1000.0);
    if (hSat < h) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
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
  const rho = airDensity(t, pressure);
  const t_dp = dewPointFromPv(pv);
  const t_wb = wetBulbTemperature(t, d, pressure, cpDry);

  const G = flowMode === 'mass' ? flowValue : flowValue * rho;
  const L = flowMode === 'volumetric' ? flowValue : flowValue / rho;

  return {
    t,
    t_wb,
    t_dp,
    phi,
    d,
    I,
    rho,
    p_v: pv,
    p_s: ps,
    L,
    G,
    saturated,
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
