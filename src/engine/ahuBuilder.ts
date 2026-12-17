import { findCityById } from './cities';
import { evaluateProcesses } from './processes';
import {
  buildStateFromTD,
  buildStateFromTI,
  buildStateFromTPhi,
  saturationHumidityRatio,
  saturationVaporPressure,
  steamEnthalpy,
  tempFromID,
  wetBulbMoistureEnthalpy,
} from './psychrometrics';
import type {
  AirState,
  ChartSettings,
  EvaluatedProcess,
  PointInput,
  ProcessConfig,
  ToleranceZone,
} from './types';

export type AhuSeason = 'winter' | 'summer';
export type HumidifierType = 'none' | 'steam' | 'adiabatic';
export type SummerControlMode = 'temp' | 'dehum_reheat';

export interface AhuWizardConfig {
  season: AhuSeason;
  cityId: string;
  outdoorMode: 'rh' | 'I';
  outdoorT: number;
  outdoorPhi: number;
  outdoorI: number;
  supplyFlowL: number;
  exhaustFlowL: number;
  roomT: number;
  roomPhi: number;
  supplyT: number;
  supplyPhi: number;
  useRecuperation: boolean;
  recupEtaT: number;
  recupEtaD: number;
  recupFrostTemp: number;
  autoFrostPreheat: boolean;
  humidifier: HumidifierType;
  adiabaticMaxPhi: number;
  useCooling: boolean;
  coilTemp: number;
  summerControl: SummerControlMode;
  applyToleranceZone: boolean;
}

export interface AhuBuildResult {
  processes: ProcessConfig[];
  evaluated: EvaluatedProcess[];
  notes: string[];
  suggestedRange: { tMin: number; tMax: number; dMin: number; dMax: number };
  suggestedZone?: ToleranceZone;
}

export function createDefaultAhuConfig(
  season: AhuSeason,
  cityId?: string
): AhuWizardConfig {
  const city = findCityById(cityId) ?? findCityById('moscow')!;
  if (season === 'winter') {
    return {
      season: 'winter',
      cityId: city.id,
      outdoorMode: 'rh',
      outdoorT: city.winterB.t,
      outdoorPhi: city.winterB.phi,
      outdoorI: -20,
      supplyFlowL: 3000,
      exhaustFlowL: 3000,
      roomT: 22,
      roomPhi: 40,
      supplyT: 20,
      supplyPhi: 40,
      useRecuperation: true,
      recupEtaT: 75,
      recupEtaD: 0,
      recupFrostTemp: 0,
      autoFrostPreheat: true,
      humidifier: 'steam',
      adiabaticMaxPhi: 80,
      useCooling: false,
      coilTemp: 7,
      summerControl: 'temp',
      applyToleranceZone: true,
    };
  }

  const hasEnthalpy = city.summerB.enthalpy !== undefined;
  return {
    season: 'summer',
    cityId: city.id,
    outdoorMode: hasEnthalpy ? 'I' : 'rh',
    outdoorT: city.summerB.t,
    outdoorPhi: city.summerB.phi15,
    outdoorI: city.summerB.enthalpy ?? 57,
    supplyFlowL: 3000,
    exhaustFlowL: 3000,
    roomT: 24,
    roomPhi: 50,
    supplyT: 20,
    supplyPhi: 50,
    useRecuperation: true,
    recupEtaT: 75,
    recupEtaD: 0,
    recupFrostTemp: 0,
    autoFrostPreheat: false,
    humidifier: 'none',
    adiabaticMaxPhi: 80,
    useCooling: true,
    coilTemp: 7,
    summerControl: 'dehum_reheat',
    applyToleranceZone: true,
  };
}

function makeLinkedStart(
  prevId: string | null,
  outdoorPoint: PointInput,
  st: AirState
): PointInput {
  if (!prevId) return { ...outdoorPoint };
  return {
    mode: 'rh',
    t: Number(st.t.toFixed(1)),
    phi: Number(st.phi.toFixed(1)),
    d: Number(st.d.toFixed(1)),
    I: Number(st.I.toFixed(1)),
    flowMode: 'volumetric',
    flowValue: Math.max(1, Math.round(st.L)),
    link: { processId: prevId, which: 'end', inheritFlow: true },
  };
}

/**
 * Найти температуру по известным влагосодержанию d (г/кг) и относительной влажности φ (%)
 */
function solveTempForDAndPhi(d: number, phi: number, pressure: number): number {
  const pv = (pressure * Math.max(0.01, d)) / (621.98 + Math.max(0.01, d));
  const psTarget = pv / Math.max(0.01, phi / 100);
  let lo = -50;
  let hi = 90;
  for (let i = 0; i < 45; i++) {
    const mid = 0.5 * (lo + hi);
    if (saturationVaporPressure(mid) < psTarget) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Подобрать минимальную температуру преднагрева перед рекуператором,
 * чтобы снять риск обмерзания вытяжного потока (frostRisk !== 'freeze' и t₄ > t_обм).
 */
function solveFrostPreheatTemp(
  outdoorPoint: PointInput,
  outState: AirState,
  cfg: AhuWizardConfig,
  settings: ChartSettings
): number | null {
  const buildTrialRecup = (tIn: number): EvaluatedProcess => {
    const startPt: PointInput = {
      mode: 'd',
      t: tIn,
      phi: outState.phi,
      d: outState.d,
      I: outState.I,
      flowMode: 'mass',
      flowValue: outState.G,
    };
    const recup: ProcessConfig = {
      id: 'trial-rec',
      type: 'recuperation',
      name: 'trial',
      color: '#0d9488',
      visible: true,
      start: startPt,
      flow2: {
        mode: 'rh',
        t: cfg.roomT,
        phi: cfg.roomPhi,
        d: 0,
        I: 0,
        flowMode: 'volumetric',
        flowValue: Math.max(100, cfg.exhaustFlowL),
      },
      etaTemp: cfg.recupEtaT,
      etaMoisture: cfg.recupEtaD,
      frostTemp: cfg.recupFrostTemp,
    };
    return evaluateProcesses([recup], settings)[0];
  };

  // Проверим без преднагрева
  const initialTrial = buildTrialRecup(outState.t);
  const isSafe = (ev: EvaluatedProcess) =>
    ev.frostRisk !== 'freeze' &&
    (ev.exhaustEndState ? ev.exhaustEndState.t > cfg.recupFrostTemp + 0.1 : true);

  if (isSafe(initialTrial)) {
    return null;
  }

  let lo = outState.t;
  let hi = Math.max(cfg.roomT, cfg.recupFrostTemp + 5);
  if (!isSafe(buildTrialRecup(hi))) {
    // Даже при t_in = roomT не безопасно (например, высокий t_обм)
    return Number(hi.toFixed(1));
  }

  for (let i = 0; i < 32; i++) {
    const mid = 0.5 * (lo + hi);
    if (isSafe(buildTrialRecup(mid))) hi = mid;
    else lo = mid;
  }

  // Округляем вверх до 0.5 °C для инженерного запаса и читаемой уставки
  const tRounded = Math.ceil(hi * 2) / 2;
  // Доп. проверка на всякий случай (оставим outdoorPoint неиспользованным параметром для ясности)
  void outdoorPoint;
  return Math.max(outState.t + 0.5, tRounded);
}

/**
 * Подобрать температуру на выходе из воздухоохладителя t_охл на луче к t_х,
 * чтобы достичь целевого влагосодержания dTarget при минимуме переохлаждения.
 */
function solveCoolingExitTempForD(
  inState: AirState,
  coilTemp: number,
  targetD: number,
  maxExitT: number,
  settings: ChartSettings
): { tCool: number; reached: boolean } {
  const evalCool = (tEnd: number) => {
    const proc: ProcessConfig = {
      id: 'trial-cool',
      type: 'cooling',
      name: 'trial',
      color: '#1e88e5',
      visible: true,
      start: {
        mode: 'd',
        t: inState.t,
        phi: inState.phi,
        d: inState.d,
        I: inState.I,
        flowMode: 'mass',
        flowValue: inState.G,
      },
      coolingEndMode: 'temp',
      endTemp: tEnd,
      coilTemp,
    };
    return evaluateProcesses([proc], settings)[0];
  };

  const loBound = coilTemp + 0.5;
  const hiBound = Math.min(inState.t - 0.1, maxExitT);
  if (hiBound <= loBound) {
    return { tCool: Number(loBound.toFixed(1)), reached: false };
  }

  const atHi = evalCool(hiBound);
  if (atHi.endState.d <= targetD + 0.05) {
    return { tCool: Number(hiBound.toFixed(1)), reached: true };
  }

  const atLo = evalCool(loBound);
  if (atLo.endState.d > targetD + 0.05) {
    return { tCool: Number((coilTemp + 1.5).toFixed(1)), reached: false };
  }

  let lo = loBound;
  let hi = hiBound;
  for (let i = 0; i < 32; i++) {
    const mid = 0.5 * (lo + hi);
    if (evalCool(mid).endState.d <= targetD) lo = mid;
    else hi = mid;
  }
  return { tCool: Number((Math.floor(lo * 10) / 10).toFixed(1)), reached: true };
}

export function buildAhuChain(
  cfg: AhuWizardConfig,
  settings: ChartSettings
): AhuBuildResult {
  const processes: ProcessConfig[] = [];
  const notes: string[] = [];
  const prefix = `ahu-${Date.now().toString(36)}`;
  let seq = 1;
  const nextId = (slug: string) => `${prefix}-${seq++}-${slug}`;

  const flowSup = Math.max(100, cfg.supplyFlowL);
  const flowExh = Math.max(100, cfg.exhaustFlowL);

  const outdoorPoint: PointInput = {
    mode: cfg.outdoorMode,
    t: cfg.outdoorT,
    phi: cfg.outdoorPhi,
    d: 0,
    I: cfg.outdoorI,
    flowMode: 'volumetric',
    flowValue: flowSup,
  };

  const outState =
    cfg.outdoorMode === 'I'
      ? buildStateFromTI(cfg.outdoorT, cfg.outdoorI, settings, 'volumetric', flowSup)
      : buildStateFromTPhi(cfg.outdoorT, cfg.outdoorPhi, settings, 'volumetric', flowSup);

  const roomState = buildStateFromTPhi(cfg.roomT, cfg.roomPhi, settings, 'volumetric', flowExh);

  let lastId: string | null = null;
  let currentState: AirState = outState;

  const pushAndEval = (proc: ProcessConfig): EvaluatedProcess => {
    processes.push(proc);
    const all = evaluateProcesses(processes, settings);
    const ev = all[all.length - 1];
    lastId = proc.id;
    currentState = ev.endState;
    return ev;
  };

  // 1. Рекуперация (+ авто-преднагрев для защиты от обмерзания зимой)
  if (cfg.useRecuperation) {
    const usefulWinter = cfg.season === 'winter' && outState.t < cfg.roomT - 0.5;
    const usefulSummer =
      cfg.season === 'summer' &&
      (outState.t > cfg.roomT + 0.5 || (cfg.recupEtaD > 0 && outState.I > roomState.I + 1));

    if (usefulWinter || usefulSummer) {
      if (cfg.season === 'winter' && cfg.autoFrostPreheat) {
        const tPre = solveFrostPreheatTemp(outdoorPoint, outState, cfg, settings);
        if (tPre !== null && tPre > outState.t + 0.2) {
          pushAndEval({
            id: nextId('preheat'),
            type: 'heating',
            name: 'Преднагрев (защита рекуператора)',
            color: '#f59e0b',
            visible: true,
            start: makeLinkedStart(lastId, outdoorPoint, currentState),
            heatingEndMode: 'temp',
            endTemp: tPre,
          });
          notes.push(
            `Добавлен преднагрев до ${tPre.toFixed(1)} °C, чтобы вытяжка на выходе оставалась выше порога обмерзания ${cfg.recupFrostTemp} °C.`
          );
        } else {
          notes.push('Преднагрев перед рекуператором не потребовался: риска обмерзания вытяжки нет.');
        }
      }

      pushAndEval({
        id: nextId('recup'),
        type: 'recuperation',
        name: cfg.recupEtaD > 0 ? 'Рекуператор энтальпийный' : 'Рекуператор',
        color: '#0d9488',
        visible: true,
        start: makeLinkedStart(lastId, outdoorPoint, currentState),
        flow2: {
          mode: 'rh',
          t: cfg.roomT,
          phi: cfg.roomPhi,
          d: Number(roomState.d.toFixed(1)),
          I: Number(roomState.I.toFixed(1)),
          flowMode: 'volumetric',
          flowValue: flowExh,
        },
        etaTemp: cfg.recupEtaT,
        etaMoisture: cfg.recupEtaD,
        frostTemp: cfg.recupFrostTemp,
      });
    } else {
      notes.push('Рекуператор переведён в байпас: разница температур/энтальпии не даёт эффекта.');
    }
  }

  // 2. Зимняя обработка (нагрев + опционально увлажнение)
  if (cfg.season === 'winter') {
    const targetSup = buildStateFromTPhi(cfg.supplyT, cfg.supplyPhi, settings, 'mass', currentState.G);
    const dTarget = targetSup.d;
    const needsHum = cfg.humidifier !== 'none' && currentState.d < dTarget - 0.1;

    if (!needsHum) {
      if (cfg.humidifier !== 'none' && currentState.d >= dTarget - 0.1) {
        notes.push(
          `Увлажнение не требуется: текущее влагосодержание (${currentState.d.toFixed(1)} г/кг) уже достигает целевого (${dTarget.toFixed(1)} г/кг).`
        );
      }
      if (currentState.t < cfg.supplyT - 0.1) {
        pushAndEval({
          id: nextId('heat'),
          type: 'heating',
          name: lastId ? 'Догрев (калорифер)' : 'Основной нагрев (калорифер)',
          color: '#e53935',
          visible: true,
          start: makeLinkedStart(lastId, outdoorPoint, currentState),
          heatingEndMode: 'temp',
          endTemp: cfg.supplyT,
        });
      }
    } else if (cfg.humidifier === 'steam') {
      const hSteam = steamEnthalpy(100);
      const iPre = targetSup.I - (hSteam * (dTarget - currentState.d)) / 1000;
      const tPre = Number(tempFromID(iPre, currentState.d, settings.cpDry).toFixed(1));

      if (tPre > currentState.t + 0.1) {
        pushAndEval({
          id: nextId('heat'),
          type: 'heating',
          name: lastId ? 'Догрев (калорифер)' : 'Основной нагрев (калорифер)',
          color: '#e53935',
          visible: true,
          start: makeLinkedStart(lastId, outdoorPoint, currentState),
          heatingEndMode: 'temp',
          endTemp: tPre,
        });
      }

      pushAndEval({
        id: nextId('steam'),
        type: 'steam',
        name: 'Паровое увлажнение',
        color: '#10b981',
        visible: true,
        start: makeLinkedStart(lastId, outdoorPoint, currentState),
        steamEndMode: 'rh',
        endPhi: cfg.supplyPhi,
        steamTemp: 100,
      });
    } else {
      // Адиабатное увлажнение: нагрев -> сотовый увлажнитель -> догрев до t_прит
      const phiHum = Math.min(95, Math.max(cfg.supplyPhi + 5, cfg.adiabaticMaxPhi || 80));
      const tHum = solveTempForDAndPhi(dTarget, phiHum, settings.pressure);
      const humEnd = buildStateFromTD(tHum, dTarget, settings, 'mass', currentState.G);
      const hW = wetBulbMoistureEnthalpy(humEnd.t_wb);
      const iPreHum = humEnd.I - (hW * (dTarget - currentState.d)) / 1000;
      const tPreHum = Number(tempFromID(iPreHum, currentState.d, settings.cpDry).toFixed(1));

      if (tPreHum > currentState.t + 0.1) {
        pushAndEval({
          id: nextId('heat1'),
          type: 'heating',
          name: 'Нагрев до увлажнителя (1-я ступень)',
          color: '#f59e0b',
          visible: true,
          start: makeLinkedStart(lastId, outdoorPoint, currentState),
          heatingEndMode: 'temp',
          endTemp: tPreHum,
        });
      }

      pushAndEval({
        id: nextId('adiab'),
        type: 'adiabatic_humidification',
        name: 'Адиабатное увлажнение',
        color: '#0284c7',
        visible: true,
        start: makeLinkedStart(lastId, outdoorPoint, currentState),
        adiabaticHumEndMode: 'd',
        endD: Number(dTarget.toFixed(2)),
      });

      if (currentState.t < cfg.supplyT - 0.15) {
        pushAndEval({
          id: nextId('heat2'),
          type: 'heating',
          name: 'Догрев (2-я ступень)',
          color: '#e53935',
          visible: true,
          start: makeLinkedStart(lastId, outdoorPoint, currentState),
          heatingEndMode: 'temp',
          endTemp: cfg.supplyT,
        });
      }
    }
  } else {
    // 3. Летняя обработка (охлаждение / осушение + догрев)
    if (cfg.useCooling) {
      const targetSup = buildStateFromTPhi(cfg.supplyT, cfg.supplyPhi, settings, 'mass', currentState.G);
      const dx = saturationHumidityRatio(cfg.coilTemp, settings.pressure);
      const wantDehum = cfg.summerControl === 'dehum_reheat' && currentState.d > targetSup.d + 0.1;

      if (wantDehum) {
        if (dx >= targetSup.d - 0.05) {
          notes.push(
            `Температура поверхности охладителя tх = ${cfg.coilTemp} °C (dх = ${dx.toFixed(1)} г/кг) слишком высока для осушения до ${targetSup.d.toFixed(1)} г/кг — снизьте tх или выберите адсорбционное осушение.`
          );
          const tFallback = Math.max(cfg.coilTemp + 2, Math.min(cfg.supplyT, currentState.t - 1));
          if (currentState.t > tFallback + 0.1) {
            pushAndEval({
              id: nextId('cool'),
              type: 'cooling',
              name: 'Охлаждение с осушением',
              color: '#1e88e5',
              visible: true,
              start: makeLinkedStart(lastId, outdoorPoint, currentState),
              coolingEndMode: 'temp',
              endTemp: Number(tFallback.toFixed(1)),
              coilTemp: cfg.coilTemp,
            });
          }
        } else {
          const { tCool, reached } = solveCoolingExitTempForD(
            currentState,
            cfg.coilTemp,
            targetSup.d,
            cfg.supplyT,
            settings
          );
          if (!reached) {
            notes.push(
              `Охладитель с tх = ${cfg.coilTemp} °C ограничен температурой выхода ${tCool.toFixed(1)} °C — целевая влажность достигнута частично.`
            );
          }
          pushAndEval({
            id: nextId('cool'),
            type: 'cooling',
            name: 'Охлаждение с осушением',
            color: '#1e88e5',
            visible: true,
            start: makeLinkedStart(lastId, outdoorPoint, currentState),
            coolingEndMode: 'temp',
            endTemp: tCool,
            coilTemp: cfg.coilTemp,
          });

          if (currentState.t < cfg.supplyT - 0.15) {
            pushAndEval({
              id: nextId('reheat'),
              type: 'heating',
              name: 'Догрев после осушения',
              color: '#e53935',
              visible: true,
              start: makeLinkedStart(lastId, outdoorPoint, currentState),
              heatingEndMode: 'temp',
              endTemp: cfg.supplyT,
            });
          }
        }
      } else if (currentState.t > cfg.supplyT + 0.1) {
        pushAndEval({
          id: nextId('cool'),
          type: 'cooling',
          name: 'Охлаждение',
          color: '#1e88e5',
          visible: true,
          start: makeLinkedStart(lastId, outdoorPoint, currentState),
          coolingEndMode: 'temp',
          endTemp: cfg.supplyT,
          coilTemp: cfg.coilTemp,
        });
      } else {
        notes.push(`Охлаждение не требуется: воздух уже имеет температуру ${currentState.t.toFixed(1)} °C ≤ ${cfg.supplyT} °C.`);
      }
    }
  }

  // Если ни одной секции не добавилось (например, всё выключено), создадим один базовый процесс
  if (processes.length === 0) {
    pushAndEval({
      id: nextId('base'),
      type: cfg.season === 'winter' ? 'heating' : 'cooling',
      name: cfg.season === 'winter' ? 'Нагрев' : 'Охлаждение',
      color: cfg.season === 'winter' ? '#e53935' : '#1e88e5',
      visible: true,
      start: outdoorPoint,
      heatingEndMode: 'temp',
      coolingEndMode: 'temp',
      endTemp: cfg.supplyT,
      coilTemp: cfg.coilTemp,
    });
  }

  const evaluated = evaluateProcesses(processes, settings);

  // Подобрать удобные границы осей под собранную ПВУ
  let minT = Infinity;
  let maxT = -Infinity;
  let maxD = 0;
  for (const ev of evaluated) {
    for (const st of [ev.startState, ev.endState, ev.flow2State, ev.exhaustEndState]) {
      if (!st) continue;
      if (st.t < minT) minT = st.t;
      if (st.t > maxT) maxT = st.t;
      if (st.d > maxD) maxD = st.d;
    }
  }
  const suggestedRange = {
    tMin: Math.floor((minT - 5) / 5) * 5,
    tMax: Math.ceil((maxT + 8) / 5) * 5,
    dMin: 0,
    dMax: Math.max(16, Math.ceil((maxD + 4) / 2) * 2),
  };

  const suggestedZone: ToleranceZone | undefined = cfg.applyToleranceZone
    ? {
        enabled: true,
        label: 'Целевой приток',
        tMin: Math.round(cfg.supplyT - 2),
        tMax: Math.round(cfg.supplyT + 2),
        phiMin: Math.max(10, Math.round(cfg.supplyPhi - 10)),
        phiMax: Math.min(90, Math.round(cfg.supplyPhi + 10)),
      }
    : undefined;

  return { processes, evaluated, notes, suggestedRange, suggestedZone };
}
