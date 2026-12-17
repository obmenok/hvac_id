import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Droplet,
  Droplets,
  Fan,
  Flame,
  GitMerge,
  Link2,
  Loader2,
  MapPin,
  RefreshCw,
  Sliders,
  Snowflake,
  Sun,
  Thermometer,
  Unlink,
  Waves,
  Wind,
  X,
  Zap,
  Check,
} from 'lucide-react';
import { findCityById } from '../engine/cities';
import { evaluateProcesses } from '../engine/processes';
import { T_MAX_VALID, T_MIN_VALID } from '../engine/psychrometrics';
import type {
  ChartSettings,
  EvaluatedProcess,
  FlowMode,
  PointInput,
  PointInputMode,
  ProcessConfig,
  ProcessType,
} from '../engine/types';
import { PROCESS_META } from '../engine/types';
import { fmt } from '../utils/export';
import { fetchCurrentWeather } from '../utils/weather';
import { NumberField } from './NumberField';

const COLOR_SWATCHES = [
  '#e53935',
  '#1e88e5',
  '#8e24aa',
  '#f59e0b',
  '#10b981',
  '#0284c7',
  '#b45309',
  '#475569',
  '#ec4899',
  '#14b8a6',
];

function getTypeIcon(type: ProcessType, size = 22) {
  switch (type) {
    case 'heating':
      return <Flame size={size} />;
    case 'cooling':
      return <Snowflake size={size} />;
    case 'mixing':
      return <GitMerge size={size} />;
    case 'recuperation':
      return <RefreshCw size={size} />;
    case 'angular':
      return <Compass size={size} />;
    case 'steam':
      return <Cloud size={size} />;
    case 'adiabatic_humidification':
      return <Droplets size={size} />;
    case 'adiabatic_dehumidification':
      return <Droplet size={size} />;
    case 'custom':
      return <Sliders size={size} />;
  }
}

/** Стартовые t и φ нового процесса, когда предыдущего процесса, из которого можно продолжить цепочку, нет. */
const TYPE_DEFAULT_START: Record<ProcessType, { t: number; phi: number }> = {
  heating: { t: 0, phi: 50 },
  cooling: { t: 25, phi: 60 },
  mixing: { t: -10, phi: 80 },
  recuperation: { t: -20, phi: 80 },
  angular: { t: 18, phi: 50 },
  steam: { t: 20, phi: 30 },
  adiabatic_humidification: { t: 25, phi: 30 },
  adiabatic_dehumidification: { t: 25, phi: 60 },
  custom: { t: 10, phi: 50 },
};

export function createDefaultProcess(
  type: ProcessType,
  existingCount: number,
  lastEvaluated?: EvaluatedProcess
): ProcessConfig {
  const id = `proc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const meta = PROCESS_META[type];
  const baseName = existingCount === 0 ? meta.label : `${meta.label} ${existingCount + 1}`;

  const defaultStart: PointInput = lastEvaluated
    ? {
        mode: 'rh',
        t: Number(lastEvaluated.endState.t.toFixed(1)),
        phi: Number(lastEvaluated.endState.phi.toFixed(1)),
        d: Number(lastEvaluated.endState.d.toFixed(1)),
        I: Number(lastEvaluated.endState.I.toFixed(1)),
        flowMode: 'volumetric',
        flowValue: Math.round(lastEvaluated.endState.L),
        link: null,
      }
    : {
        mode: 'rh',
        t: TYPE_DEFAULT_START[type].t,
        phi: TYPE_DEFAULT_START[type].phi,
        d: 6,
        I: 35,
        flowMode: 'volumetric',
        flowValue: 1000,
        link: null,
      };

  const base: ProcessConfig = {
    id,
    type,
    name: baseName,
    color: meta.defaultColor,
    visible: true,
    start: defaultStart,
  };

  switch (type) {
    case 'heating':
      return { ...base, heatingEndMode: 'temp', endTemp: Math.round(defaultStart.t + 20), endPower: 10 };
    case 'cooling': {
      const targetT = Math.max(T_MIN_VALID, Math.round(defaultStart.t - 10));
      const defaultCoil = Math.min(6, Math.round(defaultStart.t - 12));
      return {
        ...base,
        coolingEndMode: 'temp',
        endTemp: Math.max(defaultCoil + 2, targetT),
        endPower: 10,
        coilTemp: defaultCoil,
      };
    }
    case 'mixing':
      return {
        ...base,
        flow2: {
          mode: 'rh',
          t: 22,
          phi: 40,
          d: 6.6,
          I: 39,
          flowMode: 'volumetric',
          flowValue: 2000,
          link: null,
        },
      };
    case 'recuperation':
      return {
        ...base,
        flow2: {
          mode: 'rh',
          t: 22,
          phi: 40,
          d: 6.6,
          I: 38.8,
          flowMode: 'volumetric',
          flowValue: defaultStart.flowValue,
          link: null,
        },
        etaTemp: 70,
        etaMoisture: 0,
        frostTemp: 0,
      };
    case 'angular':
      return {
        ...base,
        angularMode: 'forward',
        heatQ: 5,
        moistureW: 2,
        angularLengthMode: 'none',
        endTemp: Math.round(defaultStart.t + 6),
        supplyTemp: Math.max(T_MIN_VALID, Math.round(defaultStart.t - 6)),
      };
    case 'steam':
      return {
        ...base,
        steamEndMode: 'rh',
        endPhi: Math.min(95, Math.max(60, Math.round(defaultStart.phi + 20))),
        endD: Number((defaultStart.d + 3).toFixed(1)),
        endW: 4,
        steamTemp: 100,
      };
    case 'adiabatic_humidification':
      return {
        ...base,
        adiabaticHumEndMode: 'rh',
        endTemp: Math.max(T_MIN_VALID, Math.round(defaultStart.t - 5)),
        endPhi: Math.min(95, Math.max(70, Math.round(defaultStart.phi + 25))),
        endD: Number((defaultStart.d + 3).toFixed(1)),
        endW: 3,
      };
    case 'adiabatic_dehumidification':
      return {
        ...base,
        adiabaticDehumEndMode: 'rh',
        endPhi: Math.max(10, Math.min(30, Math.round(defaultStart.phi - 20))),
        endD: Number(Math.max(0.5, defaultStart.d - 3).toFixed(1)),
        endW: 3,
      };
    case 'custom':
      return {
        ...base,
        customEnd: { mode: 'rh', t: 25, phi: 50, d: 9.9, I: 50.3 },
      };
  }
}

interface PointBlockProps {
  title: string;
  point: PointInput;
  onChange: (next: PointInput) => void;
  linkableProcesses: EvaluatedProcess[];
  settings: ChartSettings;
  onUpdatePressure?: (pressurePa: number) => void;
  hideFlow?: boolean;
  showOutdoorFill?: boolean;
}

const PointBlock: React.FC<PointBlockProps> = ({
  title,
  point,
  onChange,
  linkableProcesses,
  settings,
  onUpdatePressure,
  hideFlow = false,
  showOutdoorFill = true,
}) => {
  const isLinked = Boolean(point.link);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherMsg, setWeatherMsg] = useState<{ text: string; isError?: boolean; pressurePa?: number } | null>(null);

  const selectedCity = findCityById(settings.cityId);
  const activeCityName = selectedCity
    ? selectedCity.name
    : (settings.customCityName ?? '').trim() || 'Город не задан';

  const setMode = (mode: PointInputMode) => onChange({ ...point, mode });
  const setFlowMode = (flowMode: FlowMode) => onChange({ ...point, flowMode });

  const handleLoadLiveWeather = async () => {
    setWeatherLoading(true);
    setWeatherMsg(null);
    try {
      const w = await fetchCurrentWeather(selectedCity, settings.customCityName);
      onChange({ ...point, mode: 'rh', t: w.t, phi: w.phi });
      setWeatherMsg({
        text: `${w.cityName}: ${w.t} °C, ${w.phi}%, Pб = ${w.pressurePa} Па`,
        pressurePa: w.pressurePa,
      });
    } catch (err) {
      setWeatherMsg({
        text: err instanceof Error ? err.message : 'Ошибка загрузки погоды',
        isError: true,
      });
    } finally {
      setWeatherLoading(false);
    }
  };

  return (
    <div>
      <h3 className="section-title">{title}</h3>

      {!isLinked && (
        <>
          <div className="mode-tiles">
            <button
              type="button"
              className={`mode-tile ${point.mode === 'rh' ? 'active' : ''}`}
              onClick={() => setMode('rh')}
            >
              <Droplet size={16} />
              <span>По отн. влажности</span>
            </button>
            <button
              type="button"
              className={`mode-tile ${point.mode === 'd' ? 'active' : ''}`}
              onClick={() => setMode('d')}
            >
              <Droplets size={16} />
              <span>По влагосод.</span>
            </button>
            <button
              type="button"
              className={`mode-tile ${point.mode === 'I' ? 'active' : ''}`}
              onClick={() => setMode('I')}
            >
              <Waves size={16} />
              <span>По энтальпии</span>
            </button>
          </div>

          <div className="field-row">
            <label>Температура t, °C</label>
            <NumberField
              min={T_MIN_VALID}
              max={T_MAX_VALID}
              value={point.t}
              onChange={(t) => onChange({ ...point, t })}
            />
          </div>

          {point.mode === 'rh' && (
            <div className="field-row">
              <label>Относительная влажность φ, %</label>
              <NumberField
                min={0}
                max={100}
                value={point.phi}
                onChange={(phi) => onChange({ ...point, phi })}
              />
            </div>
          )}

          {point.mode === 'd' && (
            <div className="field-row">
              <label>Влагосодержание d, г/кг</label>
              <NumberField
                min={0}
                value={point.d}
                onChange={(d) => onChange({ ...point, d })}
              />
            </div>
          )}

          {point.mode === 'I' && (
            <div className="field-row">
              <label>Энтальпия I, кДж/кг</label>
              <NumberField
                value={point.I}
                onChange={(I) => onChange({ ...point, I })}
              />
            </div>
          )}

          {/* Outdoor air quick-fill bar (СП 131.13330 + Open-Meteo) */}
          {showOutdoorFill && (
            <div className="outdoor-bar">
              <div className="outdoor-bar-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={12} />
                  Наружный воздух · <strong>{activeCityName}</strong>
                </span>
              </div>
              <div className="outdoor-bar-actions">
                {selectedCity && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title={`СП 131.13330.2025, табл. 5.1 и 16.1 (параметры Б, пятидневка об. 0,92): ${selectedCity.winterB.t} °C, φ₁₅ = ${selectedCity.winterB.phi}%`}
                      onClick={() => {
                        setWeatherMsg(null);
                        onChange({
                          ...point,
                          mode: 'rh',
                          t: selectedCity.winterB.t,
                          phi: selectedCity.winterB.phi,
                        });
                      }}
                    >
                      <Snowflake size={13} />
                      Зима (Б)
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title={
                        selectedCity.summerB.enthalpy !== undefined
                          ? `СП 131.13330.2025, табл. 6.1 и 16.2 (параметры Б, об. 0,98): +${selectedCity.summerB.t} °C, I = ${selectedCity.summerB.enthalpy} кДж/кг (d = ${selectedCity.summerB.d} г/кг)`
                          : `СП 131.13330.2025, табл. 6.1 (параметры Б, об. 0,98): +${selectedCity.summerB.t} °C, φ₁₅ = ${selectedCity.summerB.phi15}%`
                      }
                      onClick={() => {
                        setWeatherMsg(null);
                        if (selectedCity.summerB.enthalpy !== undefined) {
                          onChange({
                            ...point,
                            mode: 'I',
                            t: selectedCity.summerB.t,
                            I: selectedCity.summerB.enthalpy,
                            d: selectedCity.summerB.d ?? point.d,
                            phi: selectedCity.summerB.phi15,
                          });
                        } else {
                          onChange({
                            ...point,
                            mode: 'rh',
                            t: selectedCity.summerB.t,
                            phi: selectedCity.summerB.phi15,
                          });
                        }
                      }}
                    >
                      <Sun size={13} />
                      Лето (Б)
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={weatherLoading}
                  title="Загрузить фактическую температуру и влажность сейчас (Open-Meteo)"
                  onClick={handleLoadLiveWeather}
                >
                  {weatherLoading ? <Loader2 size={13} className="spin" /> : <Cloud size={13} />}
                  Сейчас
                </button>
              </div>
              {weatherMsg && (
                <div
                  style={{
                    fontSize: 11.5,
                    color: weatherMsg.isError ? 'var(--danger)' : 'var(--text-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="mono">{weatherMsg.text}</span>
                  {weatherMsg.pressurePa &&
                    onUpdatePressure &&
                    Math.abs(weatherMsg.pressurePa - settings.pressure) >= 50 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => onUpdatePressure(weatherMsg.pressurePa!)}
                      >
                        Применить Pб
                      </button>
                    )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Link to previous process */}
      {linkableProcesses.length > 0 && (
        <div className="link-box">
          {!isLinked ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const last = linkableProcesses[linkableProcesses.length - 1];
                onChange({
                  ...point,
                  link: { processId: last.config.id, which: 'end', inheritFlow: true },
                });
              }}
            >
              <Link2 size={14} />
              Добавить ссылку на точку процесса
            </button>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>
                  Привязано к точке:
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onChange({ ...point, link: null })}
                >
                  <Unlink size={13} />
                  Отвязать
                </button>
              </div>
              <select
                className="field-select"
                value={`${point.link!.processId}:${point.link!.which}`}
                onChange={(e) => {
                  const [processId, which] = e.target.value.split(':') as [
                    string,
                    'start' | 'end',
                  ];
                  onChange({
                    ...point,
                    link: { ...point.link!, processId, which },
                  });
                }}
              >
                {linkableProcesses.map((lp) => (
                  <React.Fragment key={lp.config.id}>
                    <option value={`${lp.config.id}:end`}>
                      Точка №{lp.endNum} — Конец «{lp.config.name}» ({fmt(lp.endState.t, 1)} °C,{' '}
                      {fmt(lp.endState.phi, 1)}%, {fmt(lp.endState.L, 0)} м³/ч)
                    </option>
                    <option value={`${lp.config.id}:start`}>
                      Точка №{lp.startNum} — Начало «{lp.config.name}» ({fmt(lp.startState.t, 1)} °C,{' '}
                      {fmt(lp.startState.phi, 1)}%)
                    </option>
                  </React.Fragment>
                ))}
              </select>
              {!hideFlow && (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={point.link!.inheritFlow}
                    onChange={(e) =>
                      onChange({
                        ...point,
                        link: { ...point.link!, inheritFlow: e.target.checked },
                      })
                    }
                  />
                  Наследовать массовый расход воздуха G
                </label>
              )}
            </>
          )}
        </div>
      )}

      {/* Air Flow section */}
      {!hideFlow && (!isLinked || !point.link?.inheritFlow) && (
        <div style={{ marginTop: 14 }}>
          <h3 className="section-title">Расход воздуха</h3>
          <div className="mode-tiles">
            <button
              type="button"
              className={`mode-tile ${point.flowMode === 'volumetric' ? 'active' : ''}`}
              onClick={() => setFlowMode('volumetric')}
            >
              <Fan size={16} />
              <span>Объёмный</span>
            </button>
            <button
              type="button"
              className={`mode-tile ${point.flowMode === 'mass' ? 'active' : ''}`}
              onClick={() => setFlowMode('mass')}
            >
              <Wind size={16} />
              <span>Массовый</span>
            </button>
          </div>
          <div className="field-row">
            <label>
              {point.flowMode === 'volumetric'
                ? 'Расход воздуха L, м³/ч'
                : 'Массовый расход сухого воздуха G сух., кг/ч'}
            </label>
            <NumberField
              min={1}
              value={point.flowValue}
              onChange={(flowValue) => onChange({ ...point, flowValue: Math.max(1, flowValue) })}
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface ProcessEditorModalProps {
  initialProcess: ProcessConfig | null; // null => creating new (start at type picker)
  allProcesses: ProcessConfig[];
  evaluatedProcesses: EvaluatedProcess[];
  settings: ChartSettings;
  onUpdatePressure?: (pressurePa: number) => void;
  onSave: (proc: ProcessConfig) => void;
  onClose: () => void;
}

export const ProcessEditorModal: React.FC<ProcessEditorModalProps> = ({
  initialProcess,
  allProcesses,
  evaluatedProcesses,
  settings,
  onUpdatePressure,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<ProcessConfig | null>(initialProcess);
  const [showExtra, setShowExtra] = useState(false);

  // Only allow linking to processes BEFORE this one in the list (prevents cycles!)
  const linkableProcesses = useMemo(() => {
    if (!draft) return evaluatedProcesses;
    const idx = allProcesses.findIndex((p) => p.id === draft.id);
    if (idx === -1) return evaluatedProcesses;
    return evaluatedProcesses.slice(0, idx);
  }, [allProcesses, evaluatedProcesses, draft]);

  // Live preview evaluation
  const preview = useMemo(() => {
    if (!draft) return null;
    const idx = allProcesses.findIndex((p) => p.id === draft.id);
    const list =
      idx === -1
        ? [...allProcesses, draft]
        : allProcesses.map((p, i) => (i === idx ? draft : p));
    const evals = evaluateProcesses(list, settings);
    return evals.find((e) => e.config.id === draft.id) ?? null;
  }, [draft, allProcesses, settings]);

  const handleSelectType = (type: ProcessType) => {
    const lastEval = evaluatedProcesses[evaluatedProcesses.length - 1];
    setDraft(createDefaultProcess(type, allProcesses.length, lastEval));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    onSave(draft);
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            {draft && !initialProcess && (
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setDraft(null)}
                title="Назад к выбору типа процесса"
              >
                <ArrowLeft size={18} />
              </button>
            )}
            {draft ? PROCESS_META[draft.type].label : 'Выберите тип процесса'}
          </h2>
          <button type="button" className="btn btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {!draft ? (
          <div className="modal-body">
            <div className="type-grid">
              {(Object.keys(PROCESS_META) as ProcessType[]).map((type) => {
                const meta = PROCESS_META[type];
                return (
                  <button
                    key={type}
                    type="button"
                    className="type-tile"
                    onClick={() => handleSelectType(type)}
                  >
                    <div
                      className="type-tile-icon"
                      style={{ backgroundColor: meta.defaultColor }}
                    >
                      {getTypeIcon(type)}
                    </div>
                    <span className="type-tile-title">{meta.label}</span>
                    <span className="type-tile-desc">{meta.description}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div className="modal-body">
              <div className="editor-grid">
                {/* LEFT COLUMN: Start point (or Stream 1 / Supply / Room) */}
                <PointBlock
                  title={
                    draft.type === 'mixing'
                      ? 'Точка первого потока'
                      : draft.type === 'recuperation'
                        ? 'Приточный воздух (наружный)'
                        : draft.type === 'angular' && draft.angularMode === 'room_airflow'
                          ? 'Помещение (удаляемый воздух)'
                          : 'Начальная точка'
                  }
                  point={draft.start}
                  onChange={(start) => setDraft({ ...draft, start })}
                  linkableProcesses={linkableProcesses}
                  settings={settings}
                  onUpdatePressure={onUpdatePressure}
                  hideFlow={draft.type === 'angular' && draft.angularMode === 'room_airflow'}
                  showOutdoorFill={!(draft.type === 'angular' && draft.angularMode === 'room_airflow')}
                />

                {/* RIGHT COLUMN: End point / Stream 2 / Exhaust */}
                <div>
                  {(draft.type === 'mixing' || draft.type === 'recuperation') && draft.flow2 && (
                    <PointBlock
                      title={
                        draft.type === 'recuperation'
                          ? 'Вытяжной воздух (удаляемый)'
                          : 'Точка второго потока'
                      }
                      point={draft.flow2}
                      onChange={(flow2) => setDraft({ ...draft, flow2 })}
                      linkableProcesses={linkableProcesses}
                      settings={settings}
                      onUpdatePressure={onUpdatePressure}
                      showOutdoorFill={draft.type === 'mixing'}
                    />
                  )}

                  {draft.type === 'heating' && (
                    <>
                      <h3 className="section-title">Конечная точка</h3>
                      <div className="mode-tiles">
                        <button
                          type="button"
                          className={`mode-tile ${draft.heatingEndMode !== 'power' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, heatingEndMode: 'temp' })}
                        >
                          <Thermometer size={16} />
                          <span>По температуре</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.heatingEndMode === 'power' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, heatingEndMode: 'power' })}
                        >
                          <Zap size={16} />
                          <span>По мощности</span>
                        </button>
                      </div>
                      {draft.heatingEndMode === 'power' ? (
                        <div className="field-row">
                          <label>Мощность нагрева Q, кВт</label>
                          <NumberField
                            value={draft.endPower ?? 10}
                            onChange={(endPower) => setDraft({ ...draft, endPower })}
                          />
                        </div>
                      ) : (
                        <div className="field-row">
                          <label>Конечная температура t, °C</label>
                          <NumberField
                            min={T_MIN_VALID}
                            max={T_MAX_VALID}
                            value={draft.endTemp ?? 20}
                            onChange={(endTemp) => setDraft({ ...draft, endTemp })}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {draft.type === 'cooling' && (
                    <>
                      <h3 className="section-title">Конечная точка</h3>
                      <div className="mode-tiles">
                        <button
                          type="button"
                          className={`mode-tile ${draft.coolingEndMode !== 'power' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, coolingEndMode: 'temp' })}
                        >
                          <Thermometer size={16} />
                          <span>По температуре</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.coolingEndMode === 'power' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, coolingEndMode: 'power' })}
                        >
                          <Zap size={16} />
                          <span>По мощности</span>
                        </button>
                      </div>
                      {draft.coolingEndMode === 'power' ? (
                        <div className="field-row">
                          <label>Холодопроизводительность Q, кВт</label>
                          <NumberField
                            value={draft.endPower ?? 10}
                            onChange={(endPower) => setDraft({ ...draft, endPower })}
                          />
                        </div>
                      ) : (
                        <div className="field-row">
                          <label>Конечная температура t, °C</label>
                          <NumberField
                            min={T_MIN_VALID}
                            max={T_MAX_VALID}
                            value={draft.endTemp ?? 14}
                            onChange={(endTemp) => setDraft({ ...draft, endTemp })}
                          />
                        </div>
                      )}
                      <div className="field-row">
                        <label>
                          Температура поверхности охладителя tх, °C
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                            Вода: 9–11 °C • Фреон: 5–7 °C
                          </span>
                        </label>
                        <NumberField
                          min={T_MIN_VALID}
                          max={T_MAX_VALID}
                          value={draft.coilTemp ?? 6}
                          onChange={(coilTemp) => setDraft({ ...draft, coilTemp })}
                        />
                      </div>
                    </>
                  )}

                  {draft.type === 'angular' && (
                    <>
                      <h3 className="section-title">Режим расчёта луча ε</h3>
                      <div className="mode-tiles">
                        <button
                          type="button"
                          className={`mode-tile ${draft.angularMode !== 'room_airflow' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, angularMode: 'forward' })}
                        >
                          <Compass size={16} />
                          <span>Прямой (по расходу L)</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.angularMode === 'room_airflow' ? 'active' : ''}`}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              angularMode: 'room_airflow',
                              supplyTemp:
                                draft.supplyTemp ??
                                Math.max(T_MIN_VALID, Math.round(draft.start.t - 6)),
                            })
                          }
                        >
                          <Fan size={16} />
                          <span>Подбор расхода L</span>
                        </button>
                      </div>

                      <div className="field-row">
                        <label>
                          Выделяемое полное тепло Q, кВт
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                            Для поглощения / теплопотерь — со знаком минус
                          </span>
                        </label>
                        <NumberField
                          value={draft.heatQ ?? 5}
                          onChange={(heatQ) => setDraft({ ...draft, heatQ })}
                        />
                      </div>
                      <div className="field-row">
                        <label>
                          Выделяемая влага W, кг/ч
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                            Для поглощения — со знаком минус
                          </span>
                        </label>
                        <NumberField
                          value={draft.moistureW ?? 2}
                          onChange={(moistureW) => setDraft({ ...draft, moistureW })}
                        />
                      </div>

                      {draft.angularMode === 'room_airflow' ? (
                        <div className="field-row" style={{ marginTop: 12 }}>
                          <label>
                            Температура притока t прит., °C
                            <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                              Перепад Δt = t пом. − t прит. ={' '}
                              {fmt(draft.start.t - (draft.supplyTemp ?? draft.start.t - 6), 1)} K
                            </span>
                          </label>
                          <NumberField
                            min={T_MIN_VALID}
                            max={T_MAX_VALID}
                            value={draft.supplyTemp ?? Math.round(draft.start.t - 6)}
                            onChange={(supplyTemp) => setDraft({ ...draft, supplyTemp })}
                          />
                        </div>
                      ) : (
                        <>
                          <h3 className="section-title" style={{ marginTop: 14 }}>
                            Изменение длины процесса
                          </h3>
                          <div className="mode-tiles">
                            <button
                              type="button"
                              className={`mode-tile ${draft.angularLengthMode === 'temp' ? 'active' : ''}`}
                              onClick={() => setDraft({ ...draft, angularLengthMode: 'temp' })}
                            >
                              <Thermometer size={16} />
                              <span>По температуре</span>
                            </button>
                            <button
                              type="button"
                              className={`mode-tile ${draft.angularLengthMode !== 'temp' ? 'active' : ''}`}
                              onClick={() => setDraft({ ...draft, angularLengthMode: 'none' })}
                            >
                              <X size={16} />
                              <span>Нет</span>
                            </button>
                          </div>
                          {draft.angularLengthMode === 'temp' && (
                            <div className="field-row">
                              <label>Целевая температура t, °C</label>
                              <NumberField
                                min={T_MIN_VALID}
                                max={T_MAX_VALID}
                                value={draft.endTemp ?? 24}
                                onChange={(endTemp) => setDraft({ ...draft, endTemp })}
                              />
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}

                  {draft.type === 'steam' && (
                    <>
                      <h3 className="section-title">Конечная точка</h3>
                      <div className="mode-tiles">
                        <button
                          type="button"
                          className={`mode-tile ${draft.steamEndMode === 'rh' || !draft.steamEndMode ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, steamEndMode: 'rh' })}
                        >
                          <Droplet size={16} />
                          <span>По отн. влажности</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.steamEndMode === 'd' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, steamEndMode: 'd' })}
                        >
                          <Droplets size={16} />
                          <span>По влагосод.</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.steamEndMode === 'W' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, steamEndMode: 'W' })}
                        >
                          <Cloud size={16} />
                          <span>По выделению влаги</span>
                        </button>
                      </div>

                      {(draft.steamEndMode === 'rh' || !draft.steamEndMode) && (
                        <div className="field-row">
                          <label>Относительная влажность φ, %</label>
                          <NumberField
                            min={1}
                            max={100}
                            value={draft.endPhi ?? 60}
                            onChange={(endPhi) => setDraft({ ...draft, endPhi })}
                          />
                        </div>
                      )}
                      {draft.steamEndMode === 'd' && (
                        <div className="field-row">
                          <label>Конечное влагосодержание d, г/кг</label>
                          <NumberField
                            min={0}
                            value={draft.endD ?? 9}
                            onChange={(endD) => setDraft({ ...draft, endD })}
                          />
                        </div>
                      )}
                      {draft.steamEndMode === 'W' && (
                        <div className="field-row">
                          <label>Выделение пара W, кг/ч</label>
                          <NumberField
                            min={0}
                            value={draft.endW ?? 4}
                            onChange={(endW) => setDraft({ ...draft, endW })}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {draft.type === 'adiabatic_humidification' && (
                    <>
                      <h3 className="section-title">Конечная точка</h3>
                      <div className="mode-tiles">
                        <button
                          type="button"
                          className={`mode-tile ${draft.adiabaticHumEndMode === 'temp' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, adiabaticHumEndMode: 'temp' })}
                        >
                          <Thermometer size={16} />
                          <span>По температуре</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.adiabaticHumEndMode === 'rh' || !draft.adiabaticHumEndMode ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, adiabaticHumEndMode: 'rh' })}
                        >
                          <Droplet size={16} />
                          <span>По отн. влажности</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.adiabaticHumEndMode === 'd' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, adiabaticHumEndMode: 'd' })}
                        >
                          <Droplets size={16} />
                          <span>По влагосод.</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.adiabaticHumEndMode === 'W' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, adiabaticHumEndMode: 'W' })}
                        >
                          <Cloud size={16} />
                          <span>По выделению влаги</span>
                        </button>
                      </div>

                      {draft.adiabaticHumEndMode === 'temp' && (
                        <div className="field-row">
                          <label>Конечная температура t, °C</label>
                          <NumberField
                            min={T_MIN_VALID}
                            max={T_MAX_VALID}
                            value={draft.endTemp ?? 18}
                            onChange={(endTemp) => setDraft({ ...draft, endTemp })}
                          />
                        </div>
                      )}
                      {(draft.adiabaticHumEndMode === 'rh' || !draft.adiabaticHumEndMode) && (
                        <div className="field-row">
                          <label>Относительная влажность φ, %</label>
                          <NumberField
                            min={1}
                            max={100}
                            value={draft.endPhi ?? 70}
                            onChange={(endPhi) => setDraft({ ...draft, endPhi })}
                          />
                        </div>
                      )}
                      {draft.adiabaticHumEndMode === 'd' && (
                        <div className="field-row">
                          <label>Конечное влагосодержание d, г/кг</label>
                          <NumberField
                            min={0}
                            value={draft.endD ?? 9}
                            onChange={(endD) => setDraft({ ...draft, endD })}
                          />
                        </div>
                      )}
                      {draft.adiabaticHumEndMode === 'W' && (
                        <div className="field-row">
                          <label>Выделение влаги W, кг/ч</label>
                          <NumberField
                            min={0}
                            value={draft.endW ?? 3}
                            onChange={(endW) => setDraft({ ...draft, endW })}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {draft.type === 'adiabatic_dehumidification' && (
                    <>
                      <h3 className="section-title">Конечная точка</h3>
                      <div className="mode-tiles">
                        <button
                          type="button"
                          className={`mode-tile ${draft.adiabaticDehumEndMode === 'rh' || !draft.adiabaticDehumEndMode ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, adiabaticDehumEndMode: 'rh' })}
                        >
                          <Droplet size={16} />
                          <span>По отн. влажности</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.adiabaticDehumEndMode === 'd' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, adiabaticDehumEndMode: 'd' })}
                        >
                          <Droplets size={16} />
                          <span>По влагосод.</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.adiabaticDehumEndMode === 'W' ? 'active' : ''}`}
                          onClick={() => setDraft({ ...draft, adiabaticDehumEndMode: 'W' })}
                        >
                          <Cloud size={16} />
                          <span>По поглощению влаги</span>
                        </button>
                      </div>

                      {(draft.adiabaticDehumEndMode === 'rh' || !draft.adiabaticDehumEndMode) && (
                        <div className="field-row">
                          <label>Относительная влажность φ, %</label>
                          <NumberField
                            min={1}
                            max={100}
                            value={draft.endPhi ?? 30}
                            onChange={(endPhi) => setDraft({ ...draft, endPhi })}
                          />
                        </div>
                      )}
                      {draft.adiabaticDehumEndMode === 'd' && (
                        <div className="field-row">
                          <label>Конечное влагосодержание d, г/кг</label>
                          <NumberField
                            min={0}
                            value={draft.endD ?? 8}
                            onChange={(endD) => setDraft({ ...draft, endD })}
                          />
                        </div>
                      )}
                      {draft.adiabaticDehumEndMode === 'W' && (
                        <div className="field-row">
                          <label>Поглощение влаги W, кг/ч</label>
                          <NumberField
                            min={0}
                            value={draft.endW ?? 3}
                            onChange={(endW) => setDraft({ ...draft, endW })}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {draft.type === 'custom' && draft.customEnd && (
                    <>
                      <h3 className="section-title">Конечная точка</h3>
                      <div className="mode-tiles">
                        <button
                          type="button"
                          className={`mode-tile ${draft.customEnd.mode === 'rh' ? 'active' : ''}`}
                          onClick={() =>
                            setDraft({ ...draft, customEnd: { ...draft.customEnd!, mode: 'rh' } })
                          }
                        >
                          <Droplet size={16} />
                          <span>По отн. влажности</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.customEnd.mode === 'd' ? 'active' : ''}`}
                          onClick={() =>
                            setDraft({ ...draft, customEnd: { ...draft.customEnd!, mode: 'd' } })
                          }
                        >
                          <Droplets size={16} />
                          <span>По влагосод.</span>
                        </button>
                        <button
                          type="button"
                          className={`mode-tile ${draft.customEnd.mode === 'I' ? 'active' : ''}`}
                          onClick={() =>
                            setDraft({ ...draft, customEnd: { ...draft.customEnd!, mode: 'I' } })
                          }
                        >
                          <Waves size={16} />
                          <span>По энтальпии</span>
                        </button>
                      </div>

                      <div className="field-row">
                        <label>Температура t, °C</label>
                        <NumberField
                          min={T_MIN_VALID}
                          max={T_MAX_VALID}
                          value={draft.customEnd.t}
                          onChange={(t) =>
                            setDraft({
                              ...draft,
                              customEnd: { ...draft.customEnd!, t },
                            })
                          }
                        />
                      </div>

                      {draft.customEnd.mode === 'rh' && (
                        <div className="field-row">
                          <label>Относительная влажность φ, %</label>
                          <NumberField
                            min={0}
                            max={100}
                            value={draft.customEnd.phi}
                            onChange={(phi) =>
                              setDraft({
                                ...draft,
                                customEnd: { ...draft.customEnd!, phi },
                              })
                            }
                          />
                        </div>
                      )}
                      {draft.customEnd.mode === 'd' && (
                        <div className="field-row">
                          <label>Влагосодержание d, г/кг</label>
                          <NumberField
                            min={0}
                            value={draft.customEnd.d}
                            onChange={(d) =>
                              setDraft({
                                ...draft,
                                customEnd: { ...draft.customEnd!, d },
                              })
                            }
                          />
                        </div>
                      )}
                      {draft.customEnd.mode === 'I' && (
                        <div className="field-row">
                          <label>Энтальпия I, кДж/кг</label>
                          <NumberField
                            value={draft.customEnd.I}
                            onChange={(I) =>
                              setDraft({
                                ...draft,
                                customEnd: { ...draft.customEnd!, I },
                              })
                            }
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Recuperator effectiveness parameters */}
              {draft.type === 'recuperation' && (
                <div
                  style={{
                    marginTop: 14,
                    padding: '12px 14px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--surface-subtle)',
                  }}
                >
                  <h3 className="section-title" style={{ marginBottom: 8 }}>
                    Параметры рекуператора
                  </h3>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                    {[
                      { label: 'Пластинчатый (65% / 0%)', et: 65, ed: 0, tf: 0 },
                      { label: 'Роторный конд. (78% / 0%)', et: 78, ed: 0, tf: -3 },
                      { label: 'Роторный энтальп. (80% / 65%)', et: 80, ed: 65, tf: -3 },
                      { label: 'Гликолевый (55% / 0%)', et: 55, ed: 0, tf: 0 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            etaTemp: preset.et,
                            etaMoisture: preset.ed,
                            frostTemp: preset.tf,
                          })
                        }
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                    <div className="field-row" style={{ marginBottom: 0 }}>
                      <label>КПД по темп. ηt, %</label>
                      <NumberField
                        min={0}
                        max={100}
                        style={{ width: 76 }}
                        value={draft.etaTemp ?? 70}
                        onChange={(etaTemp) => setDraft({ ...draft, etaTemp })}
                      />
                    </div>
                    <div className="field-row" style={{ marginBottom: 0 }}>
                      <label>КПД по влаге ηd, %</label>
                      <NumberField
                        min={0}
                        max={100}
                        style={{ width: 76 }}
                        value={draft.etaMoisture ?? 0}
                        onChange={(etaMoisture) => setDraft({ ...draft, etaMoisture })}
                      />
                    </div>
                    <div className="field-row" style={{ marginBottom: 0 }}>
                      <label>Порог обмерз. tобм, °C</label>
                      <NumberField
                        min={-20}
                        max={10}
                        style={{ width: 76 }}
                        value={draft.frostTemp ?? 0}
                        onChange={(frostTemp) => setDraft({ ...draft, frostTemp })}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Live Calculation Preview */}
              {preview && (
                <div className="preview-strip">
                  <strong style={{ color: 'var(--primary)' }}>Предварительный расчёт:</strong>
                  {draft.type === 'angular' && draft.angularMode === 'room_airflow' ? (
                    <>
                      <span className="mono">
                        L прит. = <strong>{fmt(preview.startState.L, 0)} м³/ч</strong>
                      </span>
                      <span className="mono">
                        G сух. = <strong>{fmt(preview.startState.G, 0)} кг/ч</strong>
                      </span>
                      <span className="mono">
                        φ прит. = <strong>{fmt(preview.startState.phi, 1)} %</strong>
                      </span>
                      <span className="mono">
                        d прит. = <strong>{fmt(preview.startState.d, 1)} г/кг</strong>
                      </span>
                      {preview.epsilon !== null && (
                        <span className="mono">
                          ε = <strong>{fmt(preview.epsilon, 0)} кДж/кг</strong>
                        </span>
                      )}
                    </>
                  ) : draft.type === 'recuperation' ? (
                    <>
                      <span className="mono">
                        Приток вых.: <strong>{fmt(preview.endState.t, 1)} °C</strong>,{' '}
                        {fmt(preview.endState.phi, 1)} %
                      </span>
                      {preview.exhaustEndState && (
                        <span className="mono">
                          Вытяжка вых.: <strong>{fmt(preview.exhaustEndState.t, 1)} °C</strong>,{' '}
                          {fmt(preview.exhaustEndState.phi, 1)} %
                        </span>
                      )}
                      {preview.Q !== null && (
                        <span className="mono">
                          Q рек. = <strong>{fmt(preview.Q, 2)} кВт</strong>
                        </span>
                      )}
                      {preview.frostRisk === 'freeze' && (
                        <span className="zone-badge warn">Риск обмерзания</span>
                      )}
                      {preview.frostRisk === 'wall' && (
                        <span className="zone-badge warn">Риск льда (оценка стенки)</span>
                      )}
                      {preview.frostRisk === 'none' && (
                        <span className="zone-badge ok">Без риска обмерзания</span>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="mono">
                        t₂ = <strong>{fmt(preview.endState.t, 1)} °C</strong>
                      </span>
                      <span className="mono">
                        φ₂ = <strong>{fmt(preview.endState.phi, 1)} %</strong>
                      </span>
                      <span className="mono">
                        d₂ = <strong>{fmt(preview.endState.d, 1)} г/кг</strong>
                      </span>
                      <span className="mono">
                        I₂ = <strong>{fmt(preview.endState.I, 1)} кДж/кг</strong>
                      </span>
                      {preview.Q !== null && (
                        <span className="mono">
                          Q = <strong>{fmt(preview.Q, 2)} кВт</strong>
                        </span>
                      )}
                      {preview.SHR !== null &&
                        preview.SHR !== undefined &&
                        draft.type === 'cooling' && (
                          <span className="mono" title="Доля явного тепла (Sensible Heat Ratio)">
                            SHR = <strong>{fmt(preview.SHR, 2)}</strong>
                          </span>
                        )}
                      {preview.W !== null && (
                        <span className="mono">
                          W = <strong>{fmt(preview.W, 2)} кг/ч</strong>
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Extra Settings (ДОПОЛНИТЕЛЬНО) */}
              <button
                type="button"
                className="extra-toggle"
                onClick={() => setShowExtra((v) => !v)}
              >
                ДОПОЛНИТЕЛЬНО {showExtra ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showExtra && (
                <div className="extra-box">
                  <div>
                    <div className="field-row" style={{ marginBottom: 8 }}>
                      <label style={{ flex: '0 0 155px' }}>Наименование</label>
                      <input
                        type="text"
                        className="field-input wide"
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      />
                    </div>
                    {draft.type === 'steam' && (
                      <div className="field-row" style={{ marginBottom: 0 }}>
                        <label style={{ flex: '0 0 155px' }}>Температура пара, °C</label>
                        <NumberField
                          min={100}
                          max={250}
                          value={draft.steamTemp ?? 100}
                          onChange={(steamTemp) => setDraft({ ...draft, steamTemp })}
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                      Цвет на диаграмме
                    </div>
                    <div className="color-swatches">
                      {COLOR_SWATCHES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={`swatch-btn ${draft.color === c ? 'active' : ''}`}
                          style={{ backgroundColor: c }}
                          onClick={() => setDraft({ ...draft, color: c })}
                        />
                      ))}
                      <input
                        type="color"
                        value={draft.color}
                        onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                        style={{ width: 26, height: 26, border: 'none', background: 'none', cursor: 'pointer' }}
                        title="Произвольный цвет"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn" onClick={onClose}>
                Отмена
              </button>
              <button type="submit" className="btn btn-primary">
                <Check size={15} />
                OK
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
