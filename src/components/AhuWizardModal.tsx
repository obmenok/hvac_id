import React, { useMemo, useState } from 'react';
import {
  Check,
  Flame,
  Info,
  MapPin,
  RefreshCw,
  Snowflake,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildAhuChain,
  createDefaultAhuConfig,
  type AhuBuildResult,
  type AhuSeason,
  type AhuWizardConfig,
  type HumidifierType,
  type SummerControlMode,
} from '../engine/ahuBuilder';
import { RUSSIAN_CITIES, findCityById } from '../engine/cities';
import type { ChartSettings } from '../engine/types';
import { fmt } from '../utils/export';
import { NumberField } from './NumberField';

interface AhuWizardModalProps {
  settings: ChartSettings;
  onApply: (result: AhuBuildResult, cityId: string, pressurePa: number) => void;
  onClose: () => void;
}

const RECUP_PRESETS = [
  { label: 'Пластинч. 65/0%', et: 65, ed: 0, tf: 0 },
  { label: 'Ротор конд. 78/0%', et: 78, ed: 0, tf: -3 },
  { label: 'Ротор энт. 80/65%', et: 80, ed: 65, tf: -3 },
  { label: 'Гликоль 55/0%', et: 55, ed: 0, tf: 0 },
];

export const AhuWizardModal: React.FC<AhuWizardModalProps> = ({
  settings,
  onApply,
  onClose,
}) => {
  const [cfg, setCfg] = useState<AhuWizardConfig>(() =>
    createDefaultAhuConfig('winter', settings.cityId)
  );
  const [citySearch, setCitySearch] = useState('');

  const selectedCity = findCityById(cfg.cityId);

  const filteredCities = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (!q) return RUSSIAN_CITIES;
    return RUSSIAN_CITIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.region.toLowerCase().includes(q)
    );
  }, [citySearch]);

  const effectivePressure = selectedCity ? selectedCity.pressureHpa * 100 : settings.pressure;

  const previewSettings = useMemo<ChartSettings>(
    () => ({ ...settings, pressure: effectivePressure }),
    [settings, effectivePressure]
  );

  const buildResult = useMemo(
    () => buildAhuChain(cfg, previewSettings),
    [cfg, previewSettings]
  );

  const handleSeasonChange = (season: AhuSeason) => {
    const fresh = createDefaultAhuConfig(season, cfg.cityId);
    setCfg({
      ...fresh,
      supplyFlowL: cfg.supplyFlowL,
      exhaustFlowL: cfg.exhaustFlowL,
      useRecuperation: cfg.useRecuperation,
      recupEtaT: cfg.recupEtaT,
      recupEtaD: cfg.recupEtaD,
      recupFrostTemp: cfg.recupFrostTemp,
    });
  };

  const handleCityChange = (cityId: string) => {
    const city = findCityById(cityId);
    if (!city) return;
    if (cfg.season === 'winter') {
      setCfg({
        ...cfg,
        cityId,
        outdoorMode: 'rh',
        outdoorT: city.winterB.t,
        outdoorPhi: city.winterB.phi,
      });
    } else {
      const hasI = city.summerB.enthalpy !== undefined;
      setCfg({
        ...cfg,
        cityId,
        outdoorMode: hasI ? 'I' : 'rh',
        outdoorT: city.summerB.t,
        outdoorPhi: city.summerB.phi15,
        outdoorI: city.summerB.enthalpy ?? cfg.outdoorI,
      });
    }
  };

  const totals = useMemo(() => {
    let heat = 0;
    let cool = 0;
    let recup = 0;
    let hum = 0;
    for (const ev of buildResult.evaluated) {
      if (ev.config.type === 'recuperation' && ev.Q !== null) recup += Math.abs(ev.Q);
      else if (ev.config.type === 'heating' && ev.Q !== null && ev.Q > 0) heat += ev.Q;
      else if (ev.config.type === 'cooling' && ev.Q !== null && ev.Q < 0) cool += Math.abs(ev.Q);
      if (ev.W !== null && ev.W > 0 && ev.config.type !== 'recuperation') hum += ev.W;
    }
    return { heat, cool, recup, hum };
  }, [buildResult]);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal-card" style={{ maxWidth: 880 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Wand2 size={18} style={{ color: 'var(--primary)' }} />
            Собрать приточно-вытяжную установку (ПВУ)
          </h2>
          <button type="button" className="btn btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Season switcher */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <div className="segmented">
              <button
                type="button"
                className={cfg.season === 'winter' ? 'active' : ''}
                onClick={() => handleSeasonChange('winter')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Snowflake size={14} />
                Зима (расч. Б)
              </button>
              <button
                type="button"
                className={cfg.season === 'summer' ? 'active' : ''}
                onClick={() => handleSeasonChange('summer')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Sun size={14} />
                Лето (расч. Б)
              </button>
            </div>
            {selectedCity && (
              <span className="pill-badge mono">
                <MapPin size={11} />
                {selectedCity.name} • Pб = {selectedCity.pressureHpa * 100} Па (СП 131.13330.2025)
              </span>
            )}
          </div>

          <div className="editor-grid">
            {/* LEFT COLUMN: Outdoor air, flows, room & supply targets */}
            <div>
              <h3 className="section-title">Наружный воздух и расходы</h3>
              <div className="field-row" style={{ marginBottom: 6 }}>
                <input
                  type="text"
                  className="field-input wide"
                  placeholder="Поиск города (СП 131.13330.2025)..."
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                />
              </div>
              <div className="field-row">
                <select
                  className="field-select"
                  value={cfg.cityId}
                  onChange={(e) => handleCityChange(e.target.value)}
                >
                  {filteredCities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.region})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-row">
                <label>Температура наружного воздуха t нар., °C</label>
                <NumberField
                  min={-60}
                  max={60}
                  value={cfg.outdoorT}
                  onChange={(outdoorT) => setCfg({ ...cfg, outdoorT })}
                />
              </div>

              {cfg.outdoorMode === 'I' ? (
                <div className="field-row">
                  <label>
                    Энтальпия нар. воздуха I, кДж/кг
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                      Табл. 16.2 СП 131.13330.2025 •{' '}
                      <button
                        type="button"
                        className="inline-link-btn"
                        onClick={() => setCfg({ ...cfg, outdoorMode: 'rh' })}
                      >
                        задать через φ
                      </button>
                    </span>
                  </label>
                  <NumberField
                    value={cfg.outdoorI}
                    onChange={(outdoorI) => setCfg({ ...cfg, outdoorI })}
                  />
                </div>
              ) : (
                <div className="field-row">
                  <label>
                    Отн. влажность нар. воздуха φ нар., %
                    {selectedCity?.summerB.enthalpy !== undefined && cfg.season === 'summer' && (
                      <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                        <button
                          type="button"
                          className="inline-link-btn"
                          onClick={() =>
                            setCfg({
                              ...cfg,
                              outdoorMode: 'I',
                              outdoorI: selectedCity.summerB.enthalpy!,
                            })
                          }
                        >
                          вернуть I = {selectedCity.summerB.enthalpy} кДж/кг (табл. 16.2)
                        </button>
                      </span>
                    )}
                  </label>
                  <NumberField
                    min={1}
                    max={100}
                    value={cfg.outdoorPhi}
                    onChange={(outdoorPhi) => setCfg({ ...cfg, outdoorPhi })}
                  />
                </div>
              )}

              <div className="field-row">
                <label>Расход приточного воздуха L прит., м³/ч</label>
                <NumberField
                  min={100}
                  value={cfg.supplyFlowL}
                  onChange={(supplyFlowL) =>
                    setCfg({
                      ...cfg,
                      supplyFlowL,
                      exhaustFlowL: cfg.exhaustFlowL === cfg.supplyFlowL ? supplyFlowL : cfg.exhaustFlowL,
                    })
                  }
                />
              </div>

              <h3 className="section-title" style={{ marginTop: 14 }}>
                Целевой приток и помещение
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="field-row">
                  <label>t прит., °C</label>
                  <NumberField
                    style={{ width: 78 }}
                    min={5}
                    max={60}
                    value={cfg.supplyT}
                    onChange={(supplyT) => setCfg({ ...cfg, supplyT })}
                  />
                </div>
                <div className="field-row">
                  <label>φ прит., %</label>
                  <NumberField
                    style={{ width: 78 }}
                    min={10}
                    max={95}
                    value={cfg.supplyPhi}
                    onChange={(supplyPhi) => setCfg({ ...cfg, supplyPhi })}
                  />
                </div>
                <div className="field-row">
                  <label>t вытяж., °C</label>
                  <NumberField
                    style={{ width: 78 }}
                    min={5}
                    max={50}
                    value={cfg.roomT}
                    onChange={(roomT) => setCfg({ ...cfg, roomT })}
                  />
                </div>
                <div className="field-row">
                  <label>φ вытяж., %</label>
                  <NumberField
                    style={{ width: 78 }}
                    min={10}
                    max={95}
                    value={cfg.roomPhi}
                    onChange={(roomPhi) => setCfg({ ...cfg, roomPhi })}
                  />
                </div>
              </div>
              {cfg.useRecuperation && (
                <div className="field-row">
                  <label>Расход вытяжки L выт., м³/ч</label>
                  <NumberField
                    min={100}
                    value={cfg.exhaustFlowL}
                    onChange={(exhaustFlowL) => setCfg({ ...cfg, exhaustFlowL })}
                  />
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: AHU Sections */}
            <div>
              <h3 className="section-title">Секции установки</h3>

              {/* Recuperator block */}
              <div className="wizard-section-box">
                <label className="checkbox-row" style={{ fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={cfg.useRecuperation}
                    onChange={(e) => setCfg({ ...cfg, useRecuperation: e.target.checked })}
                  />
                  <RefreshCw size={14} style={{ color: '#0d9488' }} />
                  Рекуператор тепла / влаги
                </label>

                {cfg.useRecuperation && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                      {RECUP_PRESETS.map((rp) => (
                        <button
                          key={rp.label}
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: 11.5, padding: '3px 7px' }}
                          onClick={() =>
                            setCfg({
                              ...cfg,
                              recupEtaT: rp.et,
                              recupEtaD: rp.ed,
                              recupFrostTemp: rp.tf,
                            })
                          }
                        >
                          {rp.label}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                      <div className="field-row" style={{ marginBottom: 4, gap: 5 }}>
                        <label style={{ fontSize: 12, whiteSpace: 'nowrap' }}>ηt, %</label>
                        <NumberField
                          style={{ width: 56, padding: '5px 6px' }}
                          min={0}
                          max={95}
                          value={cfg.recupEtaT}
                          onChange={(recupEtaT) => setCfg({ ...cfg, recupEtaT })}
                        />
                      </div>
                      <div className="field-row" style={{ marginBottom: 4, gap: 5 }}>
                        <label style={{ fontSize: 12, whiteSpace: 'nowrap' }}>ηd, %</label>
                        <NumberField
                          style={{ width: 56, padding: '5px 6px' }}
                          min={0}
                          max={95}
                          value={cfg.recupEtaD}
                          onChange={(recupEtaD) => setCfg({ ...cfg, recupEtaD })}
                        />
                      </div>
                      <div className="field-row" style={{ marginBottom: 4, gap: 5 }}>
                        <label style={{ fontSize: 12, whiteSpace: 'nowrap' }}>t обм, °C</label>
                        <NumberField
                          style={{ width: 56, padding: '5px 6px' }}
                          min={-15}
                          max={10}
                          value={cfg.recupFrostTemp}
                          onChange={(recupFrostTemp) => setCfg({ ...cfg, recupFrostTemp })}
                        />
                      </div>
                    </div>

                    {cfg.season === 'winter' && (
                      <label className="checkbox-row" style={{ marginTop: 6, fontSize: 12.5 }}>
                        <input
                          type="checkbox"
                          checked={cfg.autoFrostPreheat}
                          onChange={(e) => setCfg({ ...cfg, autoFrostPreheat: e.target.checked })}
                        />
                        Автоподбор преднагрева для защиты от обмерзания
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Winter Humidification block */}
              {cfg.season === 'winter' && (
                <div className="wizard-section-box">
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Flame size={14} style={{ color: '#e53935' }} />
                    Нагрев и увлажнение (до {cfg.supplyT} °C / {cfg.supplyPhi}%)
                  </div>
                  <div className="segmented" style={{ width: '100%' }}>
                    {(
                      [
                        { id: 'none', label: 'Без увлажнения' },
                        { id: 'steam', label: 'Паровое' },
                        { id: 'adiabatic', label: 'Адиабатное (сотовый)' },
                      ] as { id: HumidifierType; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        style={{ flex: 1 }}
                        className={cfg.humidifier === opt.id ? 'active' : ''}
                        onClick={() => setCfg({ ...cfg, humidifier: opt.id })}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {cfg.humidifier === 'adiabatic' && (
                    <div className="field-row" style={{ marginTop: 10, marginBottom: 0 }}>
                      <label style={{ fontSize: 12.5 }}>Влажность на выходе увлажнителя, %</label>
                      <NumberField
                        style={{ width: 74 }}
                        min={50}
                        max={95}
                        value={cfg.adiabaticMaxPhi}
                        onChange={(adiabaticMaxPhi) => setCfg({ ...cfg, adiabaticMaxPhi })}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Summer Cooling block */}
              {cfg.season === 'summer' && (
                <div className="wizard-section-box">
                  <label className="checkbox-row" style={{ fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={cfg.useCooling}
                      onChange={(e) => setCfg({ ...cfg, useCooling: e.target.checked })}
                    />
                    <Snowflake size={14} style={{ color: '#1e88e5' }} />
                    Секция охлаждения / осушения
                  </label>

                  {cfg.useCooling && (
                    <div style={{ marginTop: 10 }}>
                      <div className="segmented" style={{ width: '100%', marginBottom: 10 }}>
                        {(
                          [
                            { id: 'temp', label: 'Охлаждение до t прит.' },
                            { id: 'dehum_reheat', label: 'Осушение до φ + догрев' },
                          ] as { id: SummerControlMode; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            style={{ flex: 1 }}
                            className={cfg.summerControl === opt.id ? 'active' : ''}
                            onClick={() => setCfg({ ...cfg, summerControl: opt.id })}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div className="field-row" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: 12.5 }}>
                          Температура поверхности охладителя tх, °C
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                            Вода 7/12: ~9–10 °C • Фреон DX: ~5–7 °C
                          </span>
                        </label>
                        <NumberField
                          style={{ width: 74 }}
                          min={0}
                          max={20}
                          value={cfg.coilTemp}
                          onChange={(coilTemp) => setCfg({ ...cfg, coilTemp })}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <label className="checkbox-row" style={{ marginTop: 10 }}>
                <input
                  type="checkbox"
                  checked={cfg.applyToleranceZone}
                  onChange={(e) => setCfg({ ...cfg, applyToleranceZone: e.target.checked })}
                />
                Включить зону допуска вокруг целевого притока (±2 °C, ±10 %)
              </label>
            </div>
          </div>

          {/* Live Chain Preview */}
          <div className="wizard-preview-box">
            <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--primary)', marginBottom: 6 }}>
              Сформированная цепочка ({buildResult.evaluated.length} ступ.):
            </div>
            <div className="wizard-chain-chips">
              {buildResult.evaluated.map((ev, idx) => (
                <React.Fragment key={ev.config.id}>
                  <span className="wizard-step-chip">
                    <span className="color-dot" style={{ backgroundColor: ev.config.color, width: 8, height: 8 }} />
                    <span>{ev.config.name}</span>
                    <span className="mono" style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                      ({fmt(ev.endState.t, 1)} °C, {fmt(ev.endState.phi, 0)}%)
                    </span>
                  </span>
                  {idx < buildResult.evaluated.length - 1 && (
                    <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>→</span>
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="wizard-totals mono">
              {totals.heat > 0.05 && (
                <span className="val-heat">Калориферы: {fmt(totals.heat, 1)} кВт</span>
              )}
              {totals.cool > 0.05 && (
                <span className="val-cool">Охлаждение: {fmt(totals.cool, 1)} кВт</span>
              )}
              {totals.recup > 0.05 && (
                <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                  Рекуперация: {fmt(totals.recup, 1)} кВт
                </span>
              )}
              {totals.hum > 0.05 && <span>Увлажнение: +{fmt(totals.hum, 1)} кг/ч</span>}
            </div>

            {buildResult.notes.length > 0 && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {buildResult.notes.map((n, i) => (
                  <div key={i} style={{ fontSize: 11.5, color: 'var(--text-secondary)', display: 'flex', gap: 5, alignItems: 'flex-start' }}>
                    <Info size={13} style={{ flexShrink: 0, marginTop: 2, color: 'var(--primary)' }} />
                    <span>{n}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onApply(buildResult, cfg.cityId, effectivePressure);
              onClose();
            }}
          >
            <Check size={15} />
            Построить ПВУ на диаграмме
          </button>
        </div>
      </div>
    </div>
  );
};
