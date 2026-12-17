import { describe, expect, it } from 'vitest';
import { buildAhuChain, createDefaultAhuConfig } from './ahuBuilder';
import { RUSSIAN_CITIES, findCityById } from './cities';
import { evaluateProcesses } from './processes';
import { computeAhuSummary } from './summary';
import {
  R_DRY,
  T_MAX_VALID,
  T_MIN_VALID,
  buildStateFromTD,
  buildStateFromTI,
  buildStateFromTPhi,
  enthalpyFromTD,
  saturationHumidityRatio,
  saturationVaporPressure,
  steamEnthalpy,
  tempFromID,
  wetBulbMoistureEnthalpy,
} from './psychrometrics';
import { DEFAULT_SETTINGS, type ChartSettings, type ProcessConfig } from './types';
import { PROJECT_PRESETS } from './presets';
import {
  HUMID_AIR_REFERENCE,
  STEAM_ENTHALPY_REFERENCE,
  WATER_SATURATION_REFERENCE,
} from './fixtures/coolpropReference';
import { RAMZIN_SKEW, ramzinYRange } from '../utils/chartRange';

const S = DEFAULT_SETTINGS;

function proc(partial: Partial<ProcessConfig> & Pick<ProcessConfig, 'type'>, t: number, phi: number, flow = 1000): ProcessConfig {
  return {
    id: 'p',
    name: 'p',
    color: '#000',
    visible: true,
    start: { mode: 'rh', t, phi, d: 0, I: 0, flowMode: 'volumetric', flowValue: flow },
    ...partial,
  };
}

// ---------------------------------------------------------------------------
// 1. Свойства влажного воздуха против независимого эталона (CoolProp: IAPWS-95 + ASHRAE RP-1485)
//    Допуски — фактический разброс (см. scripts/gen_coolprop_reference.py) с запасом 1.5–2×.
// ---------------------------------------------------------------------------
describe('Свойства влажного воздуха против CoolProp', () => {
  const rows = HUMID_AIR_REFERENCE.map((r) => ({
    r,
    s: buildStateFromTPhi(r.t, r.phi, { ...S, pressure: r.pressure }, 'mass', 1000),
  }));
  const worst = (f: (x: (typeof rows)[number]) => number) => Math.max(...rows.map((x) => Math.abs(f(x))));

  it('давление насыщения над водой (IAPWS-95): ≤ 0.01 %', () => {
    for (const w of WATER_SATURATION_REFERENCE) {
      expect(Math.abs(saturationVaporPressure(w.t) / w.ps - 1)).toBeLessThan(1e-4);
    }
  });

  it('влагосодержание: ≤ 0.7 % (идеальный газ против реального газа с коэффициентом усиления)', () => {
    expect(worst(({ r, s }) => (s.d / r.d - 1) * 100)).toBeLessThan(0.7);
  });

  it('энтальпия при заданном d: ≤ 0.4 кДж/кг', () => {
    expect(worst(({ r }) => enthalpyFromTD(r.t, r.d, S.cpDry) - r.H)).toBeLessThan(0.4);
  });

  it('температура мокрого термометра, включая t < 0 (лёд): ≤ 0.03 K', () => {
    expect(worst(({ r, s }) => s.t_wb - r.twb)).toBeLessThan(0.03);
  });

  it('температура точки росы/инея: ≤ 0.03 K', () => {
    expect(worst(({ r, s }) => s.t_dp - r.tdp)).toBeLessThan(0.03);
  });

  it('плотность сухого воздуха в смеси и влажного воздуха: ≤ 0.2 %, в том числе на высоте 1000 м', () => {
    expect(worst(({ r, s }) => (s.rho_da / r.rhoDa - 1) * 100)).toBeLessThan(0.2);
    expect(worst(({ r, s }) => (s.rho / r.rho - 1) * 100)).toBeLessThan(0.2);
  });

  it('энтальпия пара (IAPWS-95): ≤ 1.2 кДж/кг при 100…200 °C и без скачка около 100 °C', () => {
    for (const st of STEAM_ENTHALPY_REFERENCE) {
      expect(Math.abs(steamEnthalpy(st.t) - st.h)).toBeLessThan(1.2);
    }
    expect(Math.abs(steamEnthalpy(100.02) - steamEnthalpy(99.99))).toBeLessThan(0.1);
  });
});

// ---------------------------------------------------------------------------
// 2. Основа расхода: G — масса СУХОГО воздуха
// ---------------------------------------------------------------------------
describe('Расход воздуха: массовый расход сухого воздуха', () => {
  it('G = L·(P − p_v)/(R·T), а не L·P/(R·T)', () => {
    const s = buildStateFromTPhi(30, 60, S, 'volumetric', 1000);
    const expected = (1000 * (S.pressure - s.p_v)) / (R_DRY * 303.15);
    expect(s.G).toBeCloseTo(expected, 6);
    expect(s.G).toBeLessThan((1000 * S.pressure) / (R_DRY * 303.15) * 0.98);
  });

  it('прямое и обратное преобразование L ↔ G согласовано, ρ = ρ_сух·(1 + d/1000)', () => {
    const a = buildStateFromTPhi(25, 60, S, 'volumetric', 1234);
    const b = buildStateFromTD(a.t, a.d, S, 'mass', a.G);
    expect(b.L).toBeCloseTo(1234, 6);
    expect(a.rho).toBeCloseTo(a.rho_da * (1 + a.d / 1000), 9);
  });
});

// ---------------------------------------------------------------------------
// 3. Инварианты процессов на детерминированной сетке (законы сохранения, замкнутые формулы)
// ---------------------------------------------------------------------------
describe('Инварианты процессов', () => {
  const settings: ChartSettings = S;

  it('все пресеты: Q = G·ΔI/3600, W = G·Δd/1000, φ ≤ 100 %, d ≥ 0, t_вт ≤ t, t_тр ≤ t', () => {
    for (const pr of PROJECT_PRESETS) {
      const res = evaluateProcesses(pr.processes, { ...S, ...(pr.settings ?? {}) });
      for (const r of res) {
        const G = r.startState.G;
        if (r.Q !== null) expect(r.Q).toBeCloseTo((G * (r.endState.I - r.startState.I)) / 3600, 9);
        if (r.W !== null && r.W !== 0) expect(r.W).toBeCloseTo((G * (r.endState.d - r.startState.d)) / 1000, 9);
        for (const st of [r.startState, r.endState]) {
          expect(Number.isFinite(st.t) && Number.isFinite(st.d) && Number.isFinite(st.I)).toBe(true);
          expect(st.phi).toBeLessThanOrEqual(100 + 1e-9);
          expect(st.d).toBeGreaterThanOrEqual(0);
          expect(st.t_wb).toBeLessThanOrEqual(st.t + 1e-6);
          expect(st.t_dp).toBeLessThanOrEqual(st.t + 1e-6);
        }
      }
    }
  });

  it('нагрев: d = const, Q = G·(cp + 1.86·d)·Δt (замкнутая формула)', () => {
    for (const [t0, phi, t1] of [[-20, 70, 22], [0, 80, 20], [15, 40, 60]] as const) {
      const [r] = evaluateProcesses([proc({ type: 'heating', heatingEndMode: 'temp', endTemp: t1 }, t0, phi)], settings);
      expect(r.endState.d).toBeCloseTo(r.startState.d, 9);
      const q = (r.startState.G * (settings.cpDry + (1.86 * r.startState.d) / 1000) * (t1 - t0)) / 3600;
      expect(r.Q!).toBeCloseTo(q, 9);
    }
  });

  it('нагрев по мощности — обратная задача к нагреву по температуре', () => {
    const [a] = evaluateProcesses([proc({ type: 'heating', heatingEndMode: 'temp', endTemp: 35 }, 5, 60)], settings);
    const [b] = evaluateProcesses([proc({ type: 'heating', heatingEndMode: 'power', endPower: a.Q! }, 5, 60)], settings);
    expect(b.endState.t).toBeCloseTo(35, 6);
  });

  it('смешение: баланс массы сухого воздуха, влаги и энтальпии', () => {
    for (const [l1, l2] of [[1000, 2000], [500, 4000], [3000, 300]] as const) {
      const [r] = evaluateProcesses(
        [
          proc(
            {
              type: 'mixing',
              flow2: { mode: 'rh', t: 22, phi: 40, d: 0, I: 0, flowMode: 'volumetric', flowValue: l2 },
            },
            -10,
            80,
            l1
          ),
        ],
        settings
      );
      const a = r.startState;
      const b = r.flow2State!;
      const e = r.endState;
      expect(e.G).toBeCloseTo(a.G + b.G, 9);
      expect(e.d).toBeCloseTo((a.G * a.d + b.G * b.d) / e.G, 9);
      expect(e.I).toBeCloseTo((a.G * a.I + b.G * b.I) / e.G, 9);
    }
  });

  it('адиабатные процессы: t_вт сохраняется, ε = энтальпия влаги при t_вт', () => {
    for (const [t, phi, tgt] of [[25, 30, 70], [30, 20, 60], [18, 40, 80]] as const) {
      const [r] = evaluateProcesses([proc({ type: 'adiabatic_humidification', adiabaticHumEndMode: 'rh', endPhi: tgt }, t, phi)], settings);
      expect(r.endState.t_wb).toBeCloseTo(r.startState.t_wb, 2);
      expect(r.epsilon!).toBeCloseTo(wetBulbMoistureEnthalpy(r.startState.t_wb), 4);
    }
    for (const [t, phi, tgt] of [[25, 60, 30], [30, 70, 40]] as const) {
      const [r] = evaluateProcesses([proc({ type: 'adiabatic_dehumidification', adiabaticDehumEndMode: 'rh', endPhi: tgt }, t, phi)], settings);
      expect(r.endState.t_wb).toBeCloseTo(r.startState.t_wb, 2);
    }
  });

  it('пар: ε = энтальпия пара, Q = W·h_пара/3600', () => {
    for (const steamTemp of [100, 120, 150]) {
      const [r] = evaluateProcesses([proc({ type: 'steam', steamEndMode: 'W', endW: 5, steamTemp }, 20, 30)], settings);
      expect(r.epsilon!).toBeCloseTo(steamEnthalpy(steamTemp), 4);
      expect(r.Q!).toBeCloseTo((r.W! * steamEnthalpy(steamTemp)) / 3600, 6);
    }
  });

  it('охлаждение с осушением: начало, конец и точка поверхности охладителя лежат на одной прямой I–d', () => {
    let checked = 0;
    for (const t0 of [26, 30, 35]) for (const phi of [40, 60, 75]) for (const tx of [6, 10]) {
      for (const te of [tx + 3, tx + 6, t0 - 8]) {
        const [r] = evaluateProcesses([proc({ type: 'cooling', coolingEndMode: 'temp', endTemp: te, coilTemp: tx }, t0, phi)], settings);
        if (r.endState.saturated || r.warnings.length > 0 || r.W === 0) continue;
        const dx = saturationHumidityRatio(tx, settings.pressure);
        const Ix = enthalpyFromTD(tx, dx, settings.cpDry);
        const a = r.startState;
        const e = r.endState;
        const cross = (e.d - a.d) * (Ix - a.I) - (e.I - a.I) * (dx - a.d);
        expect(Math.abs(cross)).toBeLessThan(1e-6 * Math.abs((dx - a.d) * (Ix - a.I)) + 1e-9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('охлаждение по мощности — обратная задача к охлаждению по температуре', () => {
    const [a] = evaluateProcesses([proc({ type: 'cooling', coolingEndMode: 'temp', endTemp: 16, coilTemp: 7 }, 30, 55)], settings);
    const [b] = evaluateProcesses([proc({ type: 'cooling', coolingEndMode: 'power', endPower: -a.Q!, coilTemp: 7 }, 30, 55)], settings);
    expect(b.endState.t).toBeCloseTo(16, 4);
    expect(b.endState.d).toBeCloseTo(a.endState.d, 4);
  });

  it('угловой коэффициент: ε = 3600·Q/W сохраняется при ограничении длины по температуре', () => {
    const [r] = evaluateProcesses(
      [proc({ type: 'angular', heatQ: 5, moistureW: 2, angularLengthMode: 'temp', endTemp: 23 }, 18, 50)],
      settings
    );
    expect(r.endState.t).toBeCloseTo(23, 6);
    expect((3600 * r.Q!) / r.W!).toBeCloseTo(9000, 6);
  });

  it('tempFromID — обратная функция к enthalpyFromTD', () => {
    for (const [t, d] of [[-20, 0.5], [0, 3.8], [25, 10], [60, 40]] as const) {
      expect(tempFromID(enthalpyFromTD(t, d), d)).toBeCloseTo(t, 9);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Предупреждения и защита от некорректного ввода
// ---------------------------------------------------------------------------
describe('Предупреждения и допустимый диапазон', () => {
  it('температура вне диапазона ограничивается и помечается предупреждением (без NaN/отрицательной плотности)', () => {
    for (const t of [-300, -273.15, 150, 500]) {
      const [r] = evaluateProcesses([proc({ type: 'heating', heatingEndMode: 'temp', endTemp: 30 }, t, 50)], S);
      expect(r.startState.t).toBeGreaterThanOrEqual(T_MIN_VALID);
      expect(r.startState.t).toBeLessThanOrEqual(T_MAX_VALID);
      expect(r.startState.rho).toBeGreaterThan(0);
      expect(Number.isFinite(r.startState.G)).toBe(true);
      expect(r.warnings.some((w) => w.includes('вне допустимого диапазона'))).toBe(true);
    }
  });

  it('охлаждение: луч за кривую насыщения даёт предупреждение, а не молчаливое ограничение', () => {
    const [r] = evaluateProcesses([proc({ type: 'cooling', coolingEndMode: 'temp', endTemp: 8, coilTemp: 4 }, 20, 90)], S);
    expect(r.endState.phi).toBeCloseTo(100, 6);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it('охлаждение: tх не ниже температуры воздуха — предупреждение', () => {
    const [r] = evaluateProcesses([proc({ type: 'cooling', coolingEndMode: 'temp', endTemp: 10, coilTemp: 20 }, 15, 50)], S);
    expect(r.warnings.some((w) => w.includes('охлаждение невозможно'))).toBe(true);
  });

  it('адиабатика: противоположное направление процесса даёт предупреждение', () => {
    const [a] = evaluateProcesses([proc({ type: 'adiabatic_humidification', adiabaticHumEndMode: 'rh', endPhi: 20 }, 25, 50)], S);
    expect(a.warnings.some((w) => w.includes('ниже начальной'))).toBe(true);
    const [b] = evaluateProcesses([proc({ type: 'adiabatic_dehumidification', adiabaticDehumEndMode: 'rh', endPhi: 70 }, 25, 30)], S);
    expect(b.warnings.some((w) => w.includes('выше начальной'))).toBe(true);
    const [c] = evaluateProcesses([proc({ type: 'adiabatic_humidification', adiabaticHumEndMode: 'temp', endTemp: 30 }, 25, 30)], S);
    expect(c.warnings.some((w) => w.includes('выше начальной'))).toBe(true);
  });

  it('адиабатика при t_вт < 0 помечена как условная', () => {
    const [r] = evaluateProcesses([proc({ type: 'adiabatic_humidification', adiabaticHumEndMode: 'rh', endPhi: 80 }, 5, 20)], S);
    expect(r.startState.t_wb).toBeLessThan(0);
    expect(r.warnings.some((w) => w.includes('t_вт < 0'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5. Диапазон осей диаграммы Рамзина
// ---------------------------------------------------------------------------
describe('Диапазон осей диаграммы Рамзина', () => {
  it('все физически возможные состояния (φ ≤ 100 %) внутри области осей попадают в рамку', () => {
    for (const [tMin, tMax, dMin, dMax] of [[-30, 60, 0, 28], [-5, 65, 0, 24], [-40, 65, 0, 16], [-20, 40, 0, 20]] as const) {
      const { yMin, yMax } = ramzinYRange(tMin, tMax, dMin, dMax, S.cpDry);
      for (let t = tMin; t <= tMax; t += 1) {
        for (let d = dMin; d <= dMax; d += 0.5) {
          if (d > saturationHumidityRatio(t, S.pressure)) continue;
          const y = enthalpyFromTD(t, d, S.cpDry) - RAMZIN_SKEW * d;
          expect(y).toBeLessThanOrEqual(yMax);
          expect(y).toBeGreaterThanOrEqual(yMin);
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Регрессия: эталонный набор (значения сняты со стороннего калькулятора, затем пересчитаны
//    на основу «масса сухого воздуха»). Это НЕ независимая валидация — её даёт раздел 1.
//    Сторонний калькулятор считает G = L·P/(R·T), поэтому его Q выше на 0.5–2.5 %.
// ---------------------------------------------------------------------------
describe('Регрессия: эталонный набор из 9 процессов', () => {
  const refProcesses: ProcessConfig[] = [
    {
      id: 'ref-1',
      type: 'heating',
      name: 'Нагрев',
      color: '#e53935',
      visible: true,
      start: { mode: 'rh', t: 0, phi: 80, d: 3, I: 7.5, flowMode: 'volumetric', flowValue: 1000 },
      heatingEndMode: 'temp',
      endTemp: 20,
    },
    {
      id: 'ref-2',
      type: 'cooling',
      name: 'Охлаждение (с осушением)',
      color: '#1e88e5',
      visible: true,
      start: { mode: 'rh', t: 30, phi: 60, d: 16, I: 71.2, flowMode: 'volumetric', flowValue: 1000 },
      coolingEndMode: 'temp',
      endTemp: 14,
      coilTemp: 6,
    },
    {
      id: 'ref-3',
      type: 'cooling',
      name: 'Охлаждение (tх=6 °C)',
      color: '#0284c7',
      visible: true,
      start: { mode: 'rh', t: 30, phi: 30, d: 7.9, I: 50.4, flowMode: 'volumetric', flowValue: 1000 },
      coolingEndMode: 'temp',
      endTemp: 20,
      coilTemp: 6,
    },
    {
      id: 'ref-4',
      type: 'mixing',
      name: 'Смешение',
      color: '#8e24aa',
      visible: true,
      start: { mode: 'rh', t: -10, phi: 80, d: 1.3, I: -6.9, flowMode: 'volumetric', flowValue: 1000 },
      flow2: { mode: 'rh', t: 22, phi: 40, d: 6.6, I: 39, flowMode: 'volumetric', flowValue: 2000 },
    },
    {
      id: 'ref-5',
      type: 'angular',
      name: 'Угловой коэффициент',
      color: '#f59e0b',
      visible: true,
      start: { mode: 'rh', t: 18, phi: 50, d: 6.4, I: 34.5, flowMode: 'volumetric', flowValue: 1000 },
      heatQ: 5,
      moistureW: 2,
      angularLengthMode: 'none',
    },
    {
      id: 'ref-6',
      type: 'steam',
      name: 'Увлажнение паром',
      color: '#10b981',
      visible: true,
      start: { mode: 'rh', t: 20, phi: 30, d: 4.3, I: 31.1, flowMode: 'volumetric', flowValue: 1000 },
      steamEndMode: 'rh',
      endPhi: 60,
      steamTemp: 100,
    },
    {
      id: 'ref-7',
      type: 'adiabatic_humidification',
      name: 'Адиабатное увлажнение',
      color: '#0ea5e9',
      visible: true,
      start: { mode: 'rh', t: 25, phi: 30, d: 5.9, I: 40.2, flowMode: 'volumetric', flowValue: 1000 },
      adiabaticHumEndMode: 'rh',
      endPhi: 70,
    },
    {
      id: 'ref-8',
      type: 'adiabatic_dehumidification',
      name: 'Адиабатное осушение',
      color: '#b45309',
      visible: true,
      start: { mode: 'rh', t: 25, phi: 60, d: 11.9, I: 55.4, flowMode: 'volumetric', flowValue: 1000 },
      adiabaticDehumEndMode: 'rh',
      endPhi: 30,
    },
    {
      id: 'ref-9',
      type: 'custom',
      name: 'Пользовательский',
      color: '#475569',
      visible: true,
      start: { mode: 'rh', t: 10, phi: 50, d: 3.8, I: 19.6, flowMode: 'volumetric', flowValue: 1000 },
      customEnd: { mode: 'rh', t: 25, phi: 50, d: 9.9, I: 50.3 },
    },
  ];
  const results = evaluateProcesses(refProcesses, S);

  it('Нагрев 0 °C 80 % 1000 м³/ч → 20 °C', () => {
    const r = results[0];
    expect(r.startState.d).toBeCloseTo(3.016, 2);
    expect(r.startState.rho_da).toBeCloseTo(1.286, 3);
    expect(r.endState.phi).toBeCloseTo(20.9, 1);
    expect(r.endState.L).toBeCloseTo(1073.2, 0);
    expect(r.Q!).toBeCloseTo(7.228, 2);
    expect(r.W).toBeNull();
  });

  it('Охлаждение с осушением 30 °C 60 % → 14 °C, tх = 6 °C', () => {
    const r = results[1];
    expect(r.startState.t_wb).toBeCloseTo(23.81, 1);
    expect(r.startState.t_dp).toBeCloseTo(21.39, 1);
    expect(r.endState.d).toBeCloseTo(9.17, 2);
    expect(r.endState.phi).toBeCloseTo(92.1, 1);
    expect(r.Q!).toBeCloseTo(-10.704, 2);
    expect(r.W!).toBeCloseTo(-7.805, 2);
  });

  it('Охлаждение 30 °C 30 % → 20 °C, tх = 6 °C', () => {
    const r = results[2];
    expect(r.endState.d).toBeCloseTo(7.033, 2);
    expect(r.endState.phi).toBeCloseTo(48.4, 1);
    expect(r.Q!).toBeCloseTo(-3.979, 2);
    expect(r.W!).toBeCloseTo(-1.021, 2);
  });

  it('Смешение (−10 °C 80 % 1000 м³/ч) + (22 °C 40 % 2000 м³/ч)', () => {
    const r = results[3];
    expect(r.startState.G).toBeCloseTo(1338.6, 0);
    expect(r.flow2State!.G).toBeCloseTo(2366.9, 0);
    expect(r.endState.G).toBeCloseTo(3705.5, 0);
    expect(r.endState.t).toBeCloseTo(10.512, 2);
    expect(r.endState.d).toBeCloseTo(4.655, 2);
    expect(r.endState.phi).toBeCloseTo(59.2, 1);
  });

  it('Угловой коэффициент (18 °C 50 % 1000 м³/ч), Q = 5 кВт, W = 2 кг/ч', () => {
    const r = results[4];
    expect(r.epsilon).toBeCloseTo(9000, 6);
    expect(r.endState.t).toBeCloseTo(28.554, 2);
    expect(r.endState.d).toBeCloseTo(8.069, 2);
    expect(r.endState.phi).toBeCloseTo(33.2, 1);
  });

  it('Увлажнение паром (20 °C 30 % 1000 м³/ч) → 60 %', () => {
    const r = results[5];
    expect(r.endState.t).toBeCloseTo(20.639, 2);
    expect(r.endState.phi).toBeCloseTo(60, 6);
    expect(r.Q!).toBeCloseTo(4.227, 2);
    expect(r.W!).toBeCloseTo(5.687, 2);
  });

  it('Адиабатное увлажнение (25 °C 30 % 1000 м³/ч) → 70 %', () => {
    const r = results[6];
    expect(r.endState.t).toBeCloseTo(17.766, 2);
    expect(r.endState.d).toBeCloseTo(8.867, 2);
    expect(r.endState.t_wb).toBeCloseTo(r.startState.t_wb, 2);
    expect(r.W!).toBeCloseTo(3.488, 2);
  });

  it('Адиабатное осушение (25 °C 60 % 1000 м³/ч) → 30 %', () => {
    const r = results[7];
    expect(r.endState.t).toBeCloseTo(32.114, 2);
    expect(r.endState.d).toBeCloseTo(8.948, 2);
    expect(r.endState.t_wb).toBeCloseTo(r.startState.t_wb, 2);
    expect(r.W!).toBeCloseTo(-3.427, 2);
  });

  it('Пользовательский процесс (10 °C 50 % 1000 м³/ч) → (25 °C 50 %)', () => {
    const r = results[8];
    expect(r.endState.d).toBeCloseTo(9.884, 2);
    expect(r.Q!).toBeCloseTo(10.571, 2);
    expect(r.W!).toBeCloseTo(7.548, 2);
  });
});

// ---------------------------------------------------------------------------
// 7. Цепочки процессов и граничные случаи
// ---------------------------------------------------------------------------
describe('Цепочки процессов, режим по мощности, граничные случаи', () => {
  it('конец одного процесса динамически становится началом следующего', () => {
    const chain: ProcessConfig[] = [
      {
        id: 'p1',
        type: 'heating',
        name: 'Нагрев по мощности',
        color: '#e53935',
        visible: true,
        start: { mode: 'rh', t: 0, phi: 80, d: 3, I: 7.5, flowMode: 'volumetric', flowValue: 1000 },
        heatingEndMode: 'power',
        endPower: 7.228,
      },
      {
        id: 'p2',
        type: 'steam',
        name: 'Пар по W',
        color: '#10b981',
        visible: true,
        start: {
          mode: 'rh',
          t: 0,
          phi: 50,
          d: 0,
          I: 0,
          flowMode: 'volumetric',
          flowValue: 1000,
          link: { processId: 'p1', which: 'end', inheritFlow: true },
        },
        steamEndMode: 'W',
        endW: 4,
      },
    ];
    const res = evaluateProcesses(chain, S);
    expect(res[0].endState.t).toBeCloseTo(20, 2);
    expect(res[1].startNum).toBe(res[0].endNum);
    expect(res[1].startState.t).toBeCloseTo(res[0].endState.t, 9);
    expect(res[1].startState.G).toBeCloseTo(res[0].endState.G, 9);
    expect(res[1].W!).toBeCloseTo(4, 6);
  });

  it('сухое охлаждение при t_тр ≤ t_х: конденсата нет и SHR = 1', () => {
    const [r] = evaluateProcesses(
      [proc({ type: 'cooling', coolingEndMode: 'temp', endTemp: 15, coilTemp: 6 }, 25, 20)],
      S
    );
    expect(r.startState.t_dp).toBeLessThan(6);
    expect(r.W).toBe(0);
    expect(r.endState.d).toBeCloseTo(r.startState.d, 9);
    expect(r.SHR!).toBeCloseTo(1.0, 2);
  });

  it('охлаждение с осушением: SHR < 1 и учёт энтальпии конденсата уменьшает |Q|, не меняя ε и SHR', () => {
    const p = proc({ type: 'cooling', coolingEndMode: 'temp', endTemp: 14, coilTemp: 6 }, 30, 60);
    const [base] = evaluateProcesses([p], S);
    const [withCond] = evaluateProcesses([p], { ...S, includeCondensateEnthalpy: true });

    expect(base.SHR!).toBeGreaterThan(0.4);
    expect(base.SHR!).toBeLessThan(0.55);
    const tCond = Math.min(base.endState.t, base.endState.t_dp);
    const expectedDeltaQ = (Math.abs(base.W!) * 4.186 * tCond) / 3600;
    expect(withCond.Q! - base.Q!).toBeCloseTo(expectedDeltaQ, 3);
    expect(Math.abs(withCond.Q!)).toBeLessThan(Math.abs(base.Q!));
    // Луч процесса ε и доля явного тепла SHR определяются состоянием воздуха, а не поправкой на конденсат
    expect(withCond.epsilon!).toBeCloseTo(base.epsilon!, 9);
    expect(withCond.SHR!).toBeCloseTo(base.SHR!, 9);
  });
});

describe('Подбор расхода по лучу процесса ε (обратная задача помещения)', () => {
  it('точно вычисляет расход L и точку притока для заданных Q, W и t_прит', () => {
    const p = proc(
      {
        type: 'angular',
        angularMode: 'room_airflow',
        heatQ: 8,
        moistureW: 2.5,
        supplyTemp: 18,
      },
      24,
      50
    );
    const [r] = evaluateProcesses([p], S);
    expect(r.warnings).toHaveLength(0);
    // startState = приток, endState = помещение
    expect(r.startState.t).toBeCloseTo(18, 4);
    expect(r.endState.t).toBeCloseTo(24, 4);
    expect(r.endState.phi).toBeCloseTo(50, 1);
    expect(r.Q!).toBeCloseTo(8, 3);
    expect(r.W!).toBeCloseTo(2.5, 3);
    expect(r.epsilon!).toBeCloseTo((3600 * 8) / 2.5, 1);
    expect(r.startState.L).toBeGreaterThan(2500);
    expect(r.startState.L).toBeLessThan(3500);
  });

  it('предупреждает, если знак Δt противоречит знаку явных тепловыделений', () => {
    const p = proc(
      {
        type: 'angular',
        angularMode: 'room_airflow',
        heatQ: 8,
        moistureW: 0,
        supplyTemp: 28, // горячее помещения при теплоизбытках!
      },
      24,
      50
    );
    const [r] = evaluateProcesses([p], S);
    expect(r.warnings.some((w) => w.includes('ассимиляция невозможна'))).toBe(true);
  });
});

describe('Рекуперация тепла и влаги', () => {
  it('пластинчатый рекуператор на морозе: баланс энтальпии и предупреждение об обмерзании', () => {
    const p: ProcessConfig = {
      id: 'rec-plate',
      type: 'recuperation',
      name: 'Пластинчатый',
      color: '#0d9488',
      visible: true,
      start: { mode: 'rh', t: -20, phi: 80, d: 0.5, I: -19, flowMode: 'volumetric', flowValue: 2000 },
      flow2: { mode: 'rh', t: 22, phi: 40, d: 6.6, I: 38.8, flowMode: 'volumetric', flowValue: 2000 },
      etaTemp: 70,
      etaMoisture: 0,
      frostTemp: 0,
    };
    const [r] = evaluateProcesses([p], S);
    expect(r.exhaustEndState).toBeDefined();
    // Энергобаланс между притоком и вытяжкой: G_sup·ΔI_sup = G_exh·ΔI_exh
    const qSup = r.startState.G * (r.endState.I - r.startState.I);
    const qExh = r.flow2State!.G * (r.flow2State!.I - r.exhaustEndState!.I);
    expect(qSup).toBeCloseTo(qExh, 1);
    expect(r.Q!).toBeGreaterThan(15);
    expect(r.W).toBeNull();
    // На −20 °C пластинчатый рекуператор должен уходить в обмерзание
    expect(r.frostRisk).toBe('freeze');
    expect(r.warnings.some((w) => w.includes('обмерзан'))).toBe(true);
  });

  it('энтальпийный роторный рекуператор переносит тепло и влагу с сохранением баланса', () => {
    const p: ProcessConfig = {
      id: 'rec-rotor',
      type: 'recuperation',
      name: 'Роторный энтальпийный',
      color: '#0d9488',
      visible: true,
      start: { mode: 'rh', t: -10, phi: 80, d: 1.3, I: -6.9, flowMode: 'mass', flowValue: 2500 },
      flow2: { mode: 'rh', t: 22, phi: 45, d: 7.4, I: 41, flowMode: 'mass', flowValue: 2500 },
      etaTemp: 80,
      etaMoisture: 65,
      frostTemp: -3,
    };
    const [r] = evaluateProcesses([p], S);
    expect(r.endState.t).toBeCloseTo(-10 + 0.8 * (22 - -10), 2);
    expect(r.endState.d).toBeGreaterThan(r.startState.d + 3);
    expect(r.W!).toBeGreaterThan(8);
    // Баланс энтальпии и влаги (с учётом конденсата на вытяжке)
    const qSup = r.startState.G * (r.endState.I - r.startState.I);
    const qExh = r.flow2State!.G * (r.flow2State!.I - r.exhaustEndState!.I);
    expect(qSup).toBeCloseTo(qExh, 1);
    const wBalance =
      (r.startState.G * (r.endState.d - r.startState.d) +
        r.flow2State!.G * (r.exhaustEndState!.d - r.flow2State!.d)) /
        1000 +
      (r.exhaustCondensateW ?? 0);
    expect(wBalance).toBeCloseTo(0, 4);
  });
});

describe('Справочник городов (СП 131.13330.2025)', () => {
  it('содержит 81 станцию с уникальными ID и точными параметрами Б из таблиц 5.1, 6.1, 16.1, 16.2', () => {
    expect(RUSSIAN_CITIES).toHaveLength(81);
    const ids = new Set(RUSSIAN_CITIES.map((c) => c.id));
    expect(ids.size).toBe(RUSSIAN_CITIES.length);

    // Контрольные точки из СП 131.13330.2025
    const moscow = findCityById('moscow')!;
    expect(moscow.pressureHpa).toBe(997);
    expect(moscow.winterB).toEqual({ t: -23, phi: 76 });
    expect(moscow.summerB).toEqual({ t: 26, phi15: 55, enthalpy: 57.8, d: 12.2 });

    const kirov = findCityById('kirov')!;
    expect(kirov.pressureHpa).toBe(995);
    expect(kirov.winterB).toEqual({ t: -31, phi: 83 });
    expect(kirov.summerB).toEqual({ t: 25, phi15: 56 });

    const vladivostok = findCityById('vladivostok')!;
    expect(vladivostok.pressureHpa).toBe(993);
    expect(vladivostok.winterB).toEqual({ t: -22, phi: 52 });
    expect(vladivostok.summerB.enthalpy).toBe(62.1);

    const sochi = findCityById('sochi')!;
    expect(sochi.winterB.t).toBe(-2);
    expect(sochi.summerB.enthalpy).toBe(73.8);

    let withTable162 = 0;
    for (const c of RUSSIAN_CITIES) {
      expect(c.winterB.t).toBeLessThan(c.summerB.t);
      expect(c.winterB.phi).toBeGreaterThanOrEqual(50);
      expect(c.winterB.phi).toBeLessThanOrEqual(100);
      expect(c.summerB.phi15).toBeGreaterThanOrEqual(20);
      expect(c.summerB.phi15).toBeLessThanOrEqual(100);
      expect(c.pressureHpa).toBeGreaterThanOrEqual(900);
      expect(c.pressureHpa).toBeLessThanOrEqual(1040);

      if (c.summerB.enthalpy !== undefined) {
        withTable162++;
        expect(c.summerB.d).toBeDefined();
        const st = buildStateFromTI(
          c.summerB.t,
          c.summerB.enthalpy,
          { ...S, pressure: c.pressureHpa * 100 },
          'volumetric',
          1000
        );
        expect(Number.isFinite(st.phi)).toBe(true);
        expect(st.phi).toBeGreaterThan(20);
        expect(st.phi).toBeLessThanOrEqual(100);
      }
    }
    expect(withTable162).toBe(36);
  });
});

describe('Конструктор ПВУ (ahuBuilder)', () => {
  it('Зима (Москва −23 °C): автоподбор преднагрева снимает обмерзание, пар выводит в целевые t и φ', () => {
    const cfg = createDefaultAhuConfig('winter', 'moscow');
    cfg.recupEtaT = 70;
    cfg.recupEtaD = 0;
    cfg.recupFrostTemp = 0;
    cfg.autoFrostPreheat = true;
    cfg.humidifier = 'steam';
    cfg.supplyT = 20;
    cfg.supplyPhi = 40;

    const moscow = findCityById('moscow')!;
    const res = buildAhuChain(cfg, { ...S, pressure: moscow.pressureHpa * 100 });
    const types = res.processes.map((p) => p.type);
    // Преднагрев -> Рекуператор -> Догрев -> Пар
    expect(types[0]).toBe('heating');
    expect(types[1]).toBe('recuperation');
    expect(types[types.length - 1]).toBe('steam');

    const recupEval = res.evaluated.find((e) => e.config.type === 'recuperation')!;
    expect(recupEval.frostRisk).not.toBe('freeze');
    expect(recupEval.exhaustEndState!.t).toBeGreaterThan(0);

    const last = res.evaluated[res.evaluated.length - 1];
    expect(last.endState.t).toBeCloseTo(20, 0);
    expect(last.endState.phi).toBeCloseTo(40, 0);
  });

  it('Зима (адиабатное увлажнение): 3-ступенчатая схема выходит точно в целевые t и φ', () => {
    const cfg = createDefaultAhuConfig('winter', 'kirov');
    cfg.useRecuperation = false;
    cfg.humidifier = 'adiabatic';
    cfg.adiabaticMaxPhi = 80;
    cfg.supplyT = 22;
    cfg.supplyPhi = 45;

    const kirov = findCityById('kirov')!;
    const res = buildAhuChain(cfg, { ...S, pressure: kirov.pressureHpa * 100 });
    expect(res.processes.map((p) => p.type)).toEqual([
      'heating',
      'adiabatic_humidification',
      'heating',
    ]);
    const last = res.evaluated[res.evaluated.length - 1];
    expect(last.endState.t).toBeCloseTo(22, 1);
    expect(last.endState.phi).toBeCloseTo(45, 0);
  });

  it('Лето (Москва, осушение + догрев): охлаждение до целевого d и догрев до t прит.', () => {
    const cfg = createDefaultAhuConfig('summer', 'moscow');
    cfg.useRecuperation = false;
    cfg.summerControl = 'dehum_reheat';
    cfg.coilTemp = 6;
    cfg.supplyT = 21;
    cfg.supplyPhi = 45;

    const moscow = findCityById('moscow')!;
    const res = buildAhuChain(cfg, { ...S, pressure: moscow.pressureHpa * 100 });
    expect(res.processes.map((p) => p.type)).toEqual(['cooling', 'heating']);
    const last = res.evaluated[res.evaluated.length - 1];
    expect(last.endState.t).toBeCloseTo(21, 1);
    expect(last.endState.phi).toBeLessThanOrEqual(46);
    expect(last.endState.phi).toBeGreaterThanOrEqual(42);
  });
});

describe('Сводка по ПВУ и подбор теплоносителей (summary)', () => {
  it('корректно считает запас мощности, расход воды, ток ТЭН, экономию рекуперации и отделяет теплоизбытки помещения', () => {
    const preset = PROJECT_PRESETS.find((p) => p.id === 'pool-hall-ventilation')!;
    const evaluated = evaluateProcesses(preset.processes, { ...S, ...(preset.settings ?? {}) });

    const waterSum = computeAhuSummary(evaluated, {
      safetyFactor: 1.1,
      heatCarrierId: 'water_80_60',
      coolCarrierId: 'water_7_12',
    });

    // Теплоизбытки помещения (angular) не должны попадать в нагрузку калорифера
    const heatProc = evaluated.find((e) => e.config.type === 'heating')!;
    expect(waterSum.heaterKw).toBeCloseTo(heatProc.Q!, 4);
    expect(waterSum.heaterDesignKw).toBeCloseTo(heatProc.Q! * 1.1, 4);
    expect(waterSum.hasRoomProcess).toBe(true);
    expect(waterSum.roomHeatKw).toBeCloseTo(26.5, 2);

    // Расход воды 80/60 (Δt = 20 K, cp = 4.187)
    const expectedKgH = (waterSum.heaterDesignKw * 3600) / (4.187 * 20);
    expect(waterSum.heatFlowKgH!).toBeCloseTo(expectedKgH, 2);
    expect(waterSum.heatFlowM3H!).toBeCloseTo(expectedKgH / 978, 4);

    // Экономия рекуперации
    expect(waterSum.recupMode).toBe('heat');
    expect(waterSum.recupSavingsPct!).toBeGreaterThan(45);
    expect(waterSum.recupCondensateKgH).toBeGreaterThan(0);

    // Проверка электрокалорифера 380 В
    const elecSum = computeAhuSummary(evaluated, {
      safetyFactor: 1.0,
      heatCarrierId: 'electric_380',
      coolCarrierId: 'dx_freon',
    });
    expect(elecSum.heatElectricCurrentA!).toBeCloseTo(
      (elecSum.heaterKw * 1000) / (Math.sqrt(3) * 380),
      2
    );
  });

  it('новые пресеты (чистое помещение, бассейн, рекуператор −30 °C) попадают в целевые режимы', () => {
    const cr = PROJECT_PRESETS.find((p) => p.id === 'cleanroom-summer')!;
    const crEv = evaluateProcesses(cr.processes, { ...S, ...(cr.settings ?? {}) });
    const crEnd = crEv[crEv.length - 1].endState;
    expect(crEnd.t).toBeCloseTo(21, 1);
    expect(crEnd.phi).toBeGreaterThanOrEqual(40);
    expect(crEnd.phi).toBeLessThanOrEqual(50);

    const pool = PROJECT_PRESETS.find((p) => p.id === 'pool-hall-ventilation')!;
    const poolEv = evaluateProcesses(pool.processes, { ...S, ...(pool.settings ?? {}) });
    const poolEnd = poolEv[poolEv.length - 1].endState;
    expect(poolEnd.t).toBeGreaterThanOrEqual(28);
    expect(poolEnd.t).toBeLessThanOrEqual(30);
    expect(poolEnd.phi).toBeGreaterThanOrEqual(50);
    expect(poolEnd.phi).toBeLessThanOrEqual(60);

    const frost = PROJECT_PRESETS.find((p) => p.id === 'recup-frost-protection')!;
    const frostEv = evaluateProcesses(frost.processes, { ...S, ...(frost.settings ?? {}) });
    const recup = frostEv.find((e) => e.config.type === 'recuperation')!;
    expect(recup.frostRisk).not.toBe('freeze');
    expect(recup.exhaustEndState!.t).toBeGreaterThan(0);
  });
});
