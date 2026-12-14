import { describe, expect, it } from 'vitest';
import { evaluateProcesses } from './processes';
import { DEFAULT_SETTINGS, type ProcessConfig } from './types';
import { PROJECT_PRESETS } from './presets';

describe('Psychrometric engine verification against SoftHVAC reference cases', () => {
  const refPreset = PROJECT_PRESETS.find((p) => p.id === 'softhvac-reference')!;
  const results = evaluateProcesses(refPreset.processes, DEFAULT_SETTINGS);

  it('Case 1: Heating 0°C 80% 1000 m³/h -> 20°C', () => {
    const r = results[0];
    expect(r.startState.d).toBeCloseTo(3.0, 1);
    expect(r.startState.I).toBeCloseTo(7.5, 1);
    expect(r.startState.rho).toBeCloseTo(1.292, 2);
    expect(r.endState.phi).toBeCloseTo(20.85, 0);
    expect(r.endState.d).toBeCloseTo(r.startState.d, 3);
    expect(r.endState.I).toBeCloseTo(27.8, 1);
    expect(r.endState.L).toBeCloseTo(1073, -1);
    expect(r.Q!).toBeCloseTo(7.26, 1);
    expect(r.W).toBeNull();
  });

  it('Case 2: Cooling with dehumidification 30°C 60% -> 14°C, tx=6°C', () => {
    const r = results[1];
    expect(r.startState.d).toBeCloseTo(16.0, 0);
    expect(r.startState.t_wb).toBeCloseTo(23.8, 0);
    expect(r.startState.t_dp).toBeCloseTo(21.4, 0);
    expect(r.endState.d).toBeCloseTo(9.2, 0);
    expect(r.endState.phi).toBeGreaterThan(91);
    expect(r.endState.phi).toBeLessThan(95);
    expect(r.Q!).toBeCloseTo(-11.0, 0);
    expect(r.W!).toBeCloseTo(-8.0, 0);
  });

  it('Case 3: Cooling partial dehumidification 30°C 30% -> 20°C, tx=6°C', () => {
    const r = results[2];
    expect(r.startState.d).toBeCloseTo(7.9, 1);
    expect(r.endState.d).toBeCloseTo(7.05, 1);
    expect(r.endState.phi).toBeCloseTo(48.5, 0);
    expect(r.Q!).toBeCloseTo(-4.05, 0);
    expect(r.W!).toBeCloseTo(-1.0, 1);
  });

  it('Case 4: Mixing (-10°C 80% 1000) + (22°C 40% 2000)', () => {
    const r = results[3];
    expect(r.startState.G).toBeCloseTo(1341, -1);
    expect(r.flow2State!.G).toBeCloseTo(2392, -1);
    expect(r.endState.G).toBeCloseTo(3733, -1);
    expect(r.endState.t).toBeCloseTo(10.55, 1);
    expect(r.endState.d).toBeCloseTo(4.7, 1);
    expect(r.endState.I).toBeCloseTo(22.4, 1);
    expect(r.endState.phi).toBeCloseTo(59.2, 0);
  });

  it('Case 5: Angular coefficient (18°C 50% 1000), Q=5 kW, W=2 kg/h', () => {
    const r = results[4];
    expect(r.epsilon).toBeCloseTo(9000, 0);
    expect(r.endState.t).toBeCloseTo(28.45, 1);
    expect(Math.abs(r.endState.t - 28.3)).toBeLessThan(0.2);
    expect(r.endState.d).toBeCloseTo(8.1, 1);
    expect(r.endState.I).toBeCloseTo(49.25, 0);
    expect(r.endState.phi).toBeCloseTo(33.5, 0);
  });

  it('Case 6: Steam humidification (20°C 30% 1000) -> 60%', () => {
    const r = results[5];
    expect(r.endState.t).toBeCloseTo(20.64, 1);
    expect(Math.abs(r.endState.t - 20.5)).toBeLessThan(0.2);
    expect(r.endState.phi).toBeCloseTo(60, 1);
    expect(r.endState.d).toBeCloseTo(9.05, 1);
    expect(r.Q!).toBeCloseTo(4.25, 0);
    expect(r.W!).toBeCloseTo(5.65, 0);
  });

  it('Case 7: Adiabatic humidification (25°C 30% 1000) -> 70%', () => {
    const r = results[6];
    expect(r.endState.t).toBeCloseTo(17.8, 1);
    expect(r.endState.d).toBeCloseTo(8.9, 1);
    expect(r.endState.t_wb).toBeCloseTo(r.startState.t_wb, 1);
    expect(r.Q!).toBeCloseTo(0.07, 1);
    expect(r.W!).toBeCloseTo(3.55, 0);
  });

  it('Case 8: Adiabatic dehumidification (25°C 60% 1000) -> 30%', () => {
    const r = results[7];
    expect(r.endState.t).toBeCloseTo(32.1, 1);
    expect(r.endState.d).toBeCloseTo(8.9, 1);
    expect(r.endState.t_wb).toBeCloseTo(r.startState.t_wb, 1);
    expect(r.Q!).toBeCloseTo(-0.08, 1);
    expect(r.W!).toBeCloseTo(-3.5, 0);
  });

  it('Case 9: Custom process (10°C 50% 1000) -> (25°C 50%)', () => {
    const r = results[8];
    expect(r.endState.d).toBeCloseTo(9.9, 1);
    expect(r.Q!).toBeCloseTo(10.65, 0);
    expect(r.W!).toBeCloseTo(7.55, 0);
  });
});

describe('Process chains, power mode, and edge cases', () => {
  it('links end point of one process into start point of next process dynamically', () => {
    const chain: ProcessConfig[] = [
      {
        id: 'p1',
        type: 'heating',
        name: 'Нагрев по мощности',
        color: '#e53935',
        visible: true,
        start: { mode: 'rh', t: 0, phi: 80, d: 3, I: 7.5, flowMode: 'volumetric', flowValue: 1000 },
        heatingEndMode: 'power',
        endPower: 7.26,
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

    const res = evaluateProcesses(chain, DEFAULT_SETTINGS);
    expect(res[0].endState.t).toBeCloseTo(20, 0);
    expect(res[1].startNum).toBe(res[0].endNum);
    expect(res[1].startState.t).toBeCloseTo(res[0].endState.t, 4);
    expect(res[1].startState.G).toBeCloseTo(res[0].endState.G, 4);
    expect(res[1].W!).toBeCloseTo(4, 1);
  });

  it('scales angular coefficient process to target temperature preserving epsilon', () => {
    const procs: ProcessConfig[] = [
      {
        id: 'ang',
        type: 'angular',
        name: 'Луч с ограничением t',
        color: '#f59e0b',
        visible: true,
        start: { mode: 'rh', t: 18, phi: 50, d: 6.4, I: 34.5, flowMode: 'volumetric', flowValue: 1000 },
        heatQ: 5,
        moistureW: 2,
        angularLengthMode: 'temp',
        endTemp: 23,
      },
    ];
    const [r] = evaluateProcesses(procs, DEFAULT_SETTINGS);
    expect(r.endState.t).toBeCloseTo(23, 1);
    expect(r.epsilon).toBeCloseTo(9000, 0);
    expect((3600 * r.Q!) / r.W!).toBeCloseTo(9000, 0);
  });

  it('handles dry cooling when t_dp <= t_x with zero condensation', () => {
    const procs: ProcessConfig[] = [
      {
        id: 'drycool',
        type: 'cooling',
        name: 'Чисто сухое охлаждение',
        color: '#1e88e5',
        visible: true,
        start: { mode: 'rh', t: 25, phi: 20, d: 3.9, I: 35, flowMode: 'volumetric', flowValue: 1000 },
        coolingEndMode: 'temp',
        endTemp: 15,
        coilTemp: 6,
      },
    ];
    const [r] = evaluateProcesses(procs, DEFAULT_SETTINGS);
    // Dew point of 25°C / 20% is ~0.5°C < tx=6°C -> no condensation!
    expect(r.W).toBe(0);
    expect(r.endState.d).toBeCloseTo(r.startState.d, 4);
  });
});
