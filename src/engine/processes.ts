import {
  CP_VAP,
  CW_LIQ,
  R_0,
  T_MAX_VALID,
  T_MIN_VALID,
  buildStateFromTD,
  buildStateFromTI,
  buildStateFromTPhi,
  enthalpyFromTD,
  humidityRatioFromPv,
  saturationHumidityRatio,
  saturationTempFromEnthalpy,
  saturationVaporPressure,
  solveDOnRayAtTemp,
  solveTempOnRayAtPhi,
  steamEnthalpy,
  tempFromID,
  wetBulbMoistureEnthalpy,
} from './psychrometrics';
import type {
  AirState,
  ChartSettings,
  CustomEndPointInput,
  EvaluatedProcess,
  PointInput,
  ProcessConfig,
} from './types';

function resolveRawPoint(
  input: PointInput,
  settings: ChartSettings,
  evaluatedMap: Map<string, EvaluatedProcess>
): { state: AirState; linkedPointNum?: number; warning?: string } {
  if (input.link) {
    const target = evaluatedMap.get(input.link.processId);
    if (target) {
      const refState = input.link.which === 'start' ? target.startState : target.endState;
      const refNum = input.link.which === 'start' ? target.startNum : target.endNum;
      if (input.link.inheritFlow) {
        return { state: { ...refState }, linkedPointNum: refNum };
      }
      // Keep linked air state (t, d), override air flow
      const overridden = buildStateFromTD(
        refState.t,
        refState.d,
        settings,
        input.flowMode,
        Math.max(1e-6, input.flowValue)
      );
      return { state: overridden, linkedPointNum: refNum };
    }
    return {
      state: buildStateFromTPhi(
        input.t,
        input.phi,
        settings,
        input.flowMode,
        Math.max(1e-6, input.flowValue)
      ),
      warning: 'Связанный процесс не найден — использованы ручные параметры точки.',
    };
  }

  const flowVal = Math.max(1e-6, input.flowValue);
  if (input.mode === 'd') {
    return { state: buildStateFromTD(input.t, input.d, settings, input.flowMode, flowVal) };
  }
  if (input.mode === 'I') {
    return { state: buildStateFromTI(input.t, input.I, settings, input.flowMode, flowVal) };
  }
  return { state: buildStateFromTPhi(input.t, input.phi, settings, input.flowMode, flowVal) };
}

function resolveCustomEnd(
  input: CustomEndPointInput,
  massFlowG: number,
  settings: ChartSettings
): AirState {
  if (input.mode === 'd') {
    return buildStateFromTD(input.t, input.d, settings, 'mass', massFlowG);
  }
  if (input.mode === 'I') {
    return buildStateFromTI(input.t, input.I, settings, 'mass', massFlowG);
  }
  return buildStateFromTPhi(input.t, input.phi, settings, 'mass', massFlowG);
}

export function evaluateProcesses(
  processes: ProcessConfig[],
  settings: ChartSettings
): EvaluatedProcess[] {
  const results: EvaluatedProcess[] = [];
  const evaluatedMap = new Map<string, EvaluatedProcess>();
  let nextPointNum = 1;

  for (const cfg of processes) {
    const warnings: string[] = [];
    const startRes = resolveRawPoint(cfg.start, settings, evaluatedMap);
    if (startRes.warning) warnings.push(startRes.warning);

    let startState = startRes.state;
    let startNum = startRes.linkedPointNum ?? nextPointNum++;
    let G = startState.G;

    let endState: AirState = { ...startState };
    let endNum = -1;
    let flow2State: AirState | undefined;
    let flow2Num: number | undefined;
    let exhaustEndState: AirState | undefined;
    let exhaustEndNum: number | undefined;
    let exhaustCondensateW: number | null = null;
    let frostRisk: 'none' | 'wall' | 'freeze' | undefined;
    let Q: number | null = null;
    let Q_air: number | null = null;
    let Q_sens: number | null = null;
    let SHR: number | null = null;
    let W: number | null = null;
    let epsilon: number | null = null;
    let coilTemp: number | undefined;
    let error: string | undefined;

    try {
      switch (cfg.type) {
        case 'heating': {
          const mode = cfg.heatingEndMode ?? 'temp';
          let tEnd = cfg.endTemp ?? startState.t + 10;
          if (mode === 'power') {
            const qInput = cfg.endPower ?? 5;
            const iEnd = startState.I + (3600 * qInput) / G;
            tEnd = tempFromID(iEnd, startState.d, settings.cpDry);
          }
          if (tEnd < startState.t) {
            warnings.push('Конечная температура ниже начальной для процесса нагрева.');
          }
          endState = buildStateFromTD(tEnd, startState.d, settings, 'mass', G);
          Q = (G * (endState.I - startState.I)) / 3600;
          W = null;
          break;
        }

        case 'cooling': {
          const mode = cfg.coolingEndMode ?? 'temp';
          const tx = cfg.coilTemp ?? 6;
          coilTemp = tx;
          const dx = saturationHumidityRatio(tx, settings.pressure);
          const Ix = enthalpyFromTD(tx, dx, settings.cpDry);
          const hasCondensation = startState.d > dx + 1e-4;
          if (tx >= startState.t) {
            warnings.push(
              `tх = ${tx.toFixed(1)} °C не ниже температуры воздуха на входе (${startState.t.toFixed(1)} °C) — охлаждение невозможно.`
            );
          }

          if (mode === 'temp') {
            const tEnd = cfg.endTemp ?? Math.max(tx + 2, startState.t - 10);
            if (tEnd > startState.t) {
              warnings.push('Конечная температура выше начальной для процесса охлаждения.');
            }
            if (!hasCondensation) {
              // Dry sensible cooling (unless cooled below dew point)
              endState = buildStateFromTD(tEnd, startState.d, settings, 'mass', G);
              if (endState.saturated) {
                warnings.push('Достигнута точка росы — выпадение конденсата на кривой насыщения.');
              }
            } else {
              if (tEnd <= tx) {
                warnings.push(
                  `Конечная температура t = ${tEnd.toFixed(1)} °C ≤ tх = ${tx.toFixed(1)} °C — точка ограничена кривой насыщения.`
                );
                const dSat = saturationHumidityRatio(tEnd, settings.pressure);
                endState = buildStateFromTD(tEnd, dSat, settings, 'mass', G);
              } else {
                const epsCool = (startState.I - Ix) / ((startState.d - dx) / 1000);
                const dEnd = solveDOnRayAtTemp(
                  startState.I,
                  startState.d,
                  epsCool,
                  tEnd,
                  settings.cpDry
                );
                endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
                if (endState.saturated) {
                  warnings.push(
                    'Луч процесса к поверхности охладителя пересекает кривую насыщения — конечная точка ограничена φ = 100 %.'
                  );
                }
              }
            }
          } else {
            // Power mode: cooling removes heat so Q is negative
            const qRaw = cfg.endPower ?? 5;
            const qSigned = qRaw > 0 ? -qRaw : qRaw;
            const iEnd = startState.I + (3600 * qSigned) / G;

            if (!hasCondensation) {
              const tTry = tempFromID(iEnd, startState.d, settings.cpDry);
              if (tTry >= startState.t_dp) {
                endState = buildStateFromTD(tTry, startState.d, settings, 'mass', G);
              } else {
                const tSat = saturationTempFromEnthalpy(iEnd, settings);
                const dSat = saturationHumidityRatio(tSat, settings.pressure);
                endState = buildStateFromTD(tSat, dSat, settings, 'mass', G);
                warnings.push('При заданной мощности охлаждения достигнуто насыщение (φ = 100%).');
              }
            } else {
              const epsCool = (startState.I - Ix) / ((startState.d - dx) / 1000);
              const dTry = startState.d + (1000 * (iEnd - startState.I)) / epsCool;
              const tTry = tempFromID(iEnd, Math.max(0, dTry), settings.cpDry);
              const dSatTry = saturationHumidityRatio(tTry, settings.pressure);

              if (iEnd <= Ix || dTry > dSatTry || dTry < 0) {
                const tSat = saturationTempFromEnthalpy(iEnd, settings);
                const dSat = saturationHumidityRatio(tSat, settings.pressure);
                endState = buildStateFromTD(tSat, dSat, settings, 'mass', G);
                warnings.push('Мощность охлаждения выводит точку на кривую насыщения (φ = 100%).');
              } else {
                endState = buildStateFromTD(tTry, dTry, settings, 'mass', G);
              }
            }
          }

          const qAir = (G * (endState.I - startState.I)) / 3600;
          Q_air = qAir;
          Q = qAir;
          const wVal = (G * (endState.d - startState.d)) / 1000;
          W = Math.abs(wVal) > 1e-4 ? wVal : 0;
          // Луч процесса на диаграмме определяется изменением состояния воздуха (до поправки Q на конденсат)
          if (Math.abs(wVal) > 1e-4) {
            epsilon = (3600 * qAir) / wVal;
          }
          // Optional condensate enthalpy removal: condensed water leaves at coil/exit temperature
          if (settings.includeCondensateEnthalpy && wVal < -1e-4) {
            const tCond = Math.max(0, Math.min(endState.t, endState.t_dp));
            const qCond = (wVal * CW_LIQ * tCond) / 3600; // negative (heat carried out by condensate)
            Q = qAir - qCond; // total coil cooling duty is slightly smaller in magnitude because condensate carries sensible enthalpy away
          }
          break;
        }

        case 'mixing': {
          const f2Input = cfg.flow2 ?? {
            mode: 'rh',
            t: 22,
            phi: 40,
            d: 6.6,
            I: 39,
            flowMode: 'volumetric',
            flowValue: 1000,
          };
          const f2Res = resolveRawPoint(f2Input, settings, evaluatedMap);
          if (f2Res.warning) warnings.push(f2Res.warning);
          flow2State = f2Res.state;
          flow2Num = f2Res.linkedPointNum ?? nextPointNum++;

          const gMix = startState.G + flow2State.G;
          const dMix = (startState.G * startState.d + flow2State.G * flow2State.d) / gMix;
          const iMix = (startState.G * startState.I + flow2State.G * flow2State.I) / gMix;
          const tMix = tempFromID(iMix, dMix, settings.cpDry);
          const dSatMix = saturationHumidityRatio(tMix, settings.pressure);

          if (dMix > dSatMix) {
            const tSat = saturationTempFromEnthalpy(iMix, settings);
            const dSat = saturationHumidityRatio(tSat, settings.pressure);
            endState = buildStateFromTD(tSat, dSat, settings, 'mass', gMix);
            warnings.push(
              'Точка смеси попала в область тумана (φ > 100%) — скорректирована на кривую насыщения.'
            );
          } else {
            endState = buildStateFromTD(tMix, dMix, settings, 'mass', gMix);
          }
          Q = null;
          W = null;
          break;
        }

        case 'recuperation': {
          const f2Input = cfg.flow2 ?? {
            mode: 'rh',
            t: 22,
            phi: 40,
            d: 6.6,
            I: 38.8,
            flowMode: 'volumetric',
            flowValue: startState.L,
          };
          const f2Res = resolveRawPoint(f2Input, settings, evaluatedMap);
          if (f2Res.warning) warnings.push(f2Res.warning);
          flow2State = f2Res.state;
          flow2Num = f2Res.linkedPointNum ?? nextPointNum++;

          const etaT = Math.min(1, Math.max(0, (cfg.etaTemp ?? 70) / 100));
          const etaD = Math.min(1, Math.max(0, (cfg.etaMoisture ?? 0) / 100));
          const tFrost = cfg.frostTemp ?? 0;

          const gSup = startState.G;
          const gExh = flow2State.G;
          const gMin = Math.min(gSup, gExh);

          // EN 308 / ASHRAE 84: effectiveness referenced to minimum capacity stream G_min
          const tSupOut = startState.t + etaT * (gMin / gSup) * (flow2State.t - startState.t);
          const dSupOut = startState.d + etaD * (gMin / gSup) * (flow2State.d - startState.d);
          endState = buildStateFromTD(tSupOut, dSupOut, settings, 'mass', gSup);
          if (endState.saturated) {
            warnings.push('Приточный воздух на выходе из рекуператора достиг насыщения (φ = 100 %).');
          }

          Q = (gSup * (endState.I - startState.I)) / 3600;
          const wSup = (gSup * (endState.d - startState.d)) / 1000;
          W = Math.abs(wSup) > 1e-4 ? wSup : null;
          if (Math.abs(wSup) > 1e-4) {
            epsilon = (3600 * Q) / wSup;
          }

          // Exhaust outlet from strict enthalpy & moisture conservation
          const iExhOut = flow2State.I - (gSup / gExh) * (endState.I - startState.I);
          const dExhTry = flow2State.d - (gSup / gExh) * (endState.d - startState.d);
          const tExhTry = tempFromID(iExhOut, Math.max(0, dExhTry), settings.cpDry);
          const dSatExhTry = saturationHumidityRatio(tExhTry, settings.pressure);

          if (dExhTry > dSatExhTry + 1e-4) {
            const tSat = saturationTempFromEnthalpy(iExhOut, settings);
            const dSat = saturationHumidityRatio(tSat, settings.pressure);
            exhaustEndState = buildStateFromTD(tSat, dSat, settings, 'mass', gExh);
            exhaustCondensateW = Math.max(0, (gExh * (dExhTry - exhaustEndState.d)) / 1000);
          } else {
            exhaustEndState = buildStateFromTD(tExhTry, Math.max(0, dExhTry), settings, 'mass', gExh);
            exhaustCondensateW = 0;
          }

          // Frost / icing risk diagnostics on exhaust side
          const condensing = exhaustCondensateW > 1e-3 || exhaustEndState.phi >= 99.5;
          const tWall = 0.5 * (startState.t + exhaustEndState.t);
          if (exhaustEndState.t <= tFrost && (condensing || flow2State.t_dp > tFrost)) {
            frostRisk = 'freeze';
            warnings.push(
              `Риск обмерзания рекуператора: вытяжка на выходе t₄ = ${exhaustEndState.t.toFixed(1)} °C ≤ ${tFrost.toFixed(1)} °C с конденсацией влаги (${exhaustCondensateW.toFixed(2)} кг/ч) — требуется преднагрев или байпас.`
            );
          } else if (condensing && tWall < tFrost) {
            frostRisk = 'wall';
            warnings.push(
              `Риск локального обмерзания в холодном углу: на вытяжке конденсат ${exhaustCondensateW.toFixed(2)} кг/ч (t₄ = ${exhaustEndState.t.toFixed(1)} °C), оценочная температура стенки (t₁+t₄)/2 ≈ ${tWall.toFixed(1)} °C < ${tFrost.toFixed(1)} °C.`
            );
          } else if (exhaustCondensateW > 1e-3) {
            frostRisk = 'none';
            warnings.push(
              `Конденсация на стороне вытяжки: ${exhaustCondensateW.toFixed(2)} кг/ч (требуется отвод дренажа).`
            );
          } else {
            frostRisk = 'none';
          }
          break;
        }

        case 'angular': {
          const qIn = cfg.heatQ ?? 5;
          const wIn = cfg.moistureW ?? 2;
          const angMode = cfg.angularMode ?? 'forward';

          if (angMode === 'room_airflow') {
            // Inverse problem: cfg.start holds the ROOM state (end of room process);
            // compute required dry-air mass flow G_req and SUPPLY state (start of room process)
            // for given Q (kW), W (kg/h), and supply temperature t_s (°C).
            const roomRaw = startState;
            const tSup = cfg.supplyTemp ?? roomRaw.t - 6;
            const iAtSupWithRoomD = enthalpyFromTD(tSup, roomRaw.d, settings.cpDry);
            const denom = roomRaw.I - iAtSupWithRoomD; // (cp + cv*d_r)*(t_r - t_s)
            const qSensKjH = 3600 * qIn - (R_0 + CP_VAP * tSup) * wIn;

            let gReq = 0;
            if (Math.abs(denom) < 1e-6) {
              warnings.push(
                'Температура притока совпадает с температурой помещения (Δt = 0) — невозможно определить расход воздуха.'
              );
              gReq = roomRaw.G;
            } else {
              gReq = qSensKjH / denom;
              if (gReq <= 0) {
                warnings.push(
                  `При заданных Q = ${qIn} кВт, W = ${wIn} кг/ч и t прит. = ${tSup.toFixed(1)} °C ассимиляция невозможна (знак Δt противоречит знаку явного тепла Q_явн = ${(qSensKjH / 3600).toFixed(2)} кВт).`
                );
                gReq = Math.max(100, Math.abs(gReq));
              }
            }

            G = gReq;
            const dSupRaw = roomRaw.d - (1000 * wIn) / G;
            let dSup = dSupRaw;
            if (dSup < 0) {
              warnings.push(
                'Расчётное влагосодержание притока ниже 0 г/кг — увеличьте расход (уменьшите |Δt|) или снизьте влаговыделения.'
              );
              dSup = 0;
            }
            const supState = buildStateFromTD(tSup, dSup, settings, 'mass', G);
            if (supState.saturated) {
              warnings.push(
                'Точка притока выходит за кривую насыщения φ = 100 % — требуется меньший перепад Δt или осушение.'
              );
            }
            const roomWithFlow = buildStateFromTD(roomRaw.t, roomRaw.d, settings, 'mass', G);

            // Air moves from Supply (start) -> Room (end)
            const roomNum = startNum;
            startState = supState;
            endState = roomWithFlow;
            startNum = nextPointNum++;
            endNum = roomNum;

            Q = (G * (endState.I - startState.I)) / 3600;
            W = (G * (endState.d - startState.d)) / 1000;
            epsilon = Math.abs(wIn) > 1e-6 ? (3600 * qIn) / wIn : null;
            break;
          }

          const lenMode = cfg.angularLengthMode ?? 'none';

          let qEff = qIn;
          let wEff = wIn;

          if (lenMode === 'temp') {
            const tTarget = cfg.endTemp ?? startState.t + 5;
            const dI0 = (3600 * qIn) / G;
            const dD0 = (1000 * wIn) / G;
            const denom = dI0 - ((R_0 + CP_VAP * tTarget) * dD0) / 1000;
            const numer =
              settings.cpDry * tTarget +
              ((R_0 + CP_VAP * tTarget) * startState.d) / 1000 -
              startState.I;
            if (Math.abs(denom) > 1e-6) {
              const k = numer / denom;
              if (k < 0) {
                warnings.push(
                  'Заданная конечная температура лежит в обратном направлении луча процесса.'
                );
              }
              qEff = qIn * k;
              wEff = wIn * k;
            }
          }

          const iEnd = startState.I + (3600 * qEff) / G;
          const dEnd = Math.max(0, startState.d + (1000 * wEff) / G);
          const tEnd = tempFromID(iEnd, dEnd, settings.cpDry);
          endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);

          if (endState.saturated) {
            const tSat = saturationTempFromEnthalpy(iEnd, settings);
            const dSat = saturationHumidityRatio(tSat, settings.pressure);
            endState = buildStateFromTD(tSat, dSat, settings, 'mass', G);
            warnings.push('Луч процесса пересёк кривую насыщения (φ = 100%).');
          }

          Q = (G * (endState.I - startState.I)) / 3600;
          W = (G * (endState.d - startState.d)) / 1000;
          epsilon = Math.abs(wIn) > 1e-6 ? (3600 * qIn) / wIn : null;
          break;
        }

        case 'steam': {
          const mode = cfg.steamEndMode ?? 'rh';
          const steamT = cfg.steamTemp ?? 100;
          // Энтальпия пара при атмосферном давлении (IAPWS-95): 2675.6 кДж/кг при 100 °C
          const hSteam = steamEnthalpy(steamT);

          if (mode === 'rh') {
            const targetPhi = Math.min(100, Math.max(1, cfg.endPhi ?? 60));
            if (targetPhi < startState.phi) {
              warnings.push('Конечная влажность ниже начальной для процесса увлажнения паром.');
            }
            const tEnd = solveTempOnRayAtPhi(
              startState.I,
              startState.d,
              hSteam,
              targetPhi,
              settings,
              startState.t - 10,
              startState.t + 30
            );
            const ps = saturationVaporPressure(tEnd);
            const dEnd = humidityRatioFromPv((targetPhi / 100) * ps, settings.pressure);
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
          } else if (mode === 'd') {
            const dEnd = Math.max(startState.d, cfg.endD ?? startState.d + 3);
            const iEnd = startState.I + (hSteam * (dEnd - startState.d)) / 1000;
            const tEnd = tempFromID(iEnd, dEnd, settings.cpDry);
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
            if (endState.saturated) {
              warnings.push('Достигнуто насыщение (φ = 100%) при увлажнении паром.');
            }
          } else {
            const wAdd = Math.max(0, cfg.endW ?? 3);
            const dEnd = startState.d + (1000 * wAdd) / G;
            const iEnd = startState.I + (hSteam * (dEnd - startState.d)) / 1000;
            const tEnd = tempFromID(iEnd, dEnd, settings.cpDry);
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
            if (endState.saturated) {
              warnings.push('Заданное выделение влаги превышает предел насыщения (φ = 100%).');
            }
          }

          Q = (G * (endState.I - startState.I)) / 3600;
          W = (G * (endState.d - startState.d)) / 1000;
          epsilon = Math.abs(W) > 1e-5 ? (3600 * Q) / W : null;
          break;
        }

        case 'adiabatic_humidification': {
          const mode = cfg.adiabaticHumEndMode ?? 'rh';
          // Adiabatic humidification follows constant wet-bulb temperature: dI/dd = h_w(t_wb)
          const hWater = wetBulbMoistureEnthalpy(startState.t_wb);
          if (startState.t_wb < 0) {
            warnings.push('t_вт < 0 °C: при адиабатном процессе вода замерзает — расчёт условный (лёд).');
          }

          if (mode === 'temp') {
            const tEnd = cfg.endTemp ?? Math.max(startState.t_wb, startState.t - 5);
            if (tEnd > startState.t) {
              warnings.push('Конечная температура выше начальной для процесса адиабатного увлажнения.');
            }
            if (tEnd < startState.t_wb) {
              warnings.push(
                `Конечная температура ниже температуры мокрого термометра (${startState.t_wb.toFixed(1)} °C) — точка ограничена насыщением.`
              );
              const dSat = saturationHumidityRatio(startState.t_wb, settings.pressure);
              endState = buildStateFromTD(startState.t_wb, dSat, settings, 'mass', G);
            } else {
              const dEnd = solveDOnRayAtTemp(
                startState.I,
                startState.d,
                hWater,
                tEnd,
                settings.cpDry
              );
              endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
            }
          } else if (mode === 'rh') {
            const targetPhi = Math.min(100, Math.max(1, cfg.endPhi ?? 70));
            if (targetPhi < startState.phi) {
              warnings.push('Конечная влажность ниже начальной для процесса адиабатного увлажнения.');
            }
            const tEnd = solveTempOnRayAtPhi(
              startState.I,
              startState.d,
              hWater,
              targetPhi,
              settings,
              -40,
              startState.t + 5
            );
            const dEnd = humidityRatioFromPv(
              (targetPhi / 100) * saturationVaporPressure(tEnd),
              settings.pressure
            );
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
          } else if (mode === 'd') {
            const dEnd = Math.max(startState.d, cfg.endD ?? startState.d + 2);
            const iEnd = startState.I + (hWater * (dEnd - startState.d)) / 1000;
            const tEnd = tempFromID(iEnd, dEnd, settings.cpDry);
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
            if (endState.saturated) {
              warnings.push('Достигнуто насыщение (φ = 100%) при адиабатном увлажнении.');
            }
          } else {
            const wAdd = Math.max(0, cfg.endW ?? 2);
            const dEnd = startState.d + (1000 * wAdd) / G;
            const iEnd = startState.I + (hWater * (dEnd - startState.d)) / 1000;
            const tEnd = tempFromID(iEnd, dEnd, settings.cpDry);
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
            if (endState.saturated) {
              warnings.push('Заданное выделение влаги превышает предел насыщения (φ = 100%).');
            }
          }

          Q = (G * (endState.I - startState.I)) / 3600;
          W = (G * (endState.d - startState.d)) / 1000;
          epsilon = Math.abs(W) > 1e-5 ? (3600 * Q) / W : null;
          break;
        }

        case 'adiabatic_dehumidification': {
          const mode = cfg.adiabaticDehumEndMode ?? 'rh';
          const hWater = wetBulbMoistureEnthalpy(startState.t_wb);
          if (startState.t_wb < 0) {
            warnings.push('t_вт < 0 °C: расчёт адиабатного осушения условный (лёд).');
          }

          if (mode === 'rh') {
            const targetPhi = Math.min(100, Math.max(1, cfg.endPhi ?? 30));
            if (targetPhi > startState.phi) {
              warnings.push('Конечная влажность выше начальной для процесса адиабатного осушения.');
            }
            const tEnd = solveTempOnRayAtPhi(
              startState.I,
              startState.d,
              hWater,
              targetPhi,
              settings,
              startState.t - 5,
              95
            );
            const dEnd = humidityRatioFromPv(
              (targetPhi / 100) * saturationVaporPressure(tEnd),
              settings.pressure
            );
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
          } else if (mode === 'd') {
            const dEnd = Math.max(0, Math.min(startState.d, cfg.endD ?? Math.max(0.5, startState.d - 3)));
            const iEnd = startState.I + (hWater * (dEnd - startState.d)) / 1000;
            const tEnd = tempFromID(iEnd, dEnd, settings.cpDry);
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
          } else {
            const wRemove = Math.abs(cfg.endW ?? 2);
            const dEnd = Math.max(0, startState.d - (1000 * wRemove) / G);
            if (startState.d - (1000 * wRemove) / G < 0) {
              warnings.push('Поглощение влаги превышает исходное влагосодержание — ограничено d = 0.');
            }
            const iEnd = startState.I + (hWater * (dEnd - startState.d)) / 1000;
            const tEnd = tempFromID(iEnd, dEnd, settings.cpDry);
            endState = buildStateFromTD(tEnd, dEnd, settings, 'mass', G);
          }

          Q = (G * (endState.I - startState.I)) / 3600;
          W = (G * (endState.d - startState.d)) / 1000;
          epsilon = Math.abs(W) > 1e-5 ? (3600 * Q) / W : null;
          break;
        }

        case 'custom': {
          const endSpec = cfg.customEnd ?? { mode: 'rh', t: 25, phi: 50, d: 9.9, I: 50.5 };
          endState = resolveCustomEnd(endSpec, G, settings);
          Q = (G * (endState.I - startState.I)) / 3600;
          W = (G * (endState.d - startState.d)) / 1000;
          epsilon = Math.abs(W) > 1e-5 ? (3600 * Q) / W : null;
          break;
        }
      }
    } catch (e) {
      error = e instanceof Error ? e.message : 'Ошибка расчёта процесса';
    }

    if (startState.clamped || endState.clamped || flow2State?.clamped || exhaustEndState?.clamped) {
      warnings.push(
        `Температура вне допустимого диапазона ${T_MIN_VALID}…${T_MAX_VALID} °C — значение ограничено.`
      );
    }

    // Compute Sensible Heat (Q_sens) and Sensible Heat Ratio (SHR) from air-side enthalpy change
    const qForShr = Q_air ?? Q;
    if (qForShr !== null && Math.abs(qForShr) > 1e-5) {
      const dRefKg = Math.min(startState.d, endState.d) / 1000;
      Q_sens = (G * (settings.cpDry + CP_VAP * dRefKg) * (endState.t - startState.t)) / 3600;
      // SHR is physically meaningful for cooling, heating, recuperation, angular, and custom processes
      if (
        cfg.type === 'cooling' ||
        cfg.type === 'heating' ||
        cfg.type === 'recuperation' ||
        cfg.type === 'angular' ||
        cfg.type === 'custom'
      ) {
        const rawShr = Q_sens / qForShr;
        SHR = Number.isFinite(rawShr) ? rawShr : null;
      }
    }

    if (endNum === -1) {
      endNum = nextPointNum++;
    }
    if (exhaustEndState) {
      exhaustEndNum = nextPointNum++;
    }
    const evaluated: EvaluatedProcess = {
      config: cfg,
      startNum,
      flow2Num,
      endNum,
      exhaustEndNum,
      startState,
      flow2State,
      endState,
      exhaustEndState,
      Q,
      Q_sens,
      SHR,
      W,
      exhaustCondensateW,
      frostRisk,
      epsilon,
      coilTemp,
      error,
      warnings,
    };

    results.push(evaluated);
    evaluatedMap.set(cfg.id, evaluated);
  }

  return results;
}
