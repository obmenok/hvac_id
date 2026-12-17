import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  Flame,
  Gauge,
  RefreshCw,
  Snowflake,
} from 'lucide-react';
import {
  COOL_CARRIERS,
  HEAT_CARRIERS,
  computeAhuSummary,
} from '../engine/summary';
import type { EvaluatedProcess } from '../engine/types';
import { fmt } from '../utils/export';

interface AhuSummaryPanelProps {
  evaluated: EvaluatedProcess[];
}

export const AhuSummaryPanel: React.FC<AhuSummaryPanelProps> = ({ evaluated }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [safetyFactor, setSafetyFactor] = useState(1.1);
  const [heatCarrierId, setHeatCarrierId] = useState('water_80_60');
  const [coolCarrierId, setCoolCarrierId] = useState('water_7_12');

  const summary = useMemo(
    () =>
      computeAhuSummary(evaluated, {
        safetyFactor,
        heatCarrierId,
        coolCarrierId,
      }),
    [evaluated, safetyFactor, heatCarrierId, coolCarrierId]
  );

  const visibleCount = evaluated.filter((e) => e.config.visible).length;
  if (visibleCount === 0) return null;

  const hasAnyLoad =
    summary.heaterKw > 0.01 ||
    summary.coolerKw > 0.01 ||
    summary.recupAbsKw > 0.01 ||
    summary.totalHumKgH > 0.01 ||
    summary.totalCondensateKgH > 0.01 ||
    summary.adsorptionDehumKgH > 0.01 ||
    summary.hasRoomProcess;

  if (!hasAnyLoad) return null;

  const safetyPct = Math.round((safetyFactor - 1) * 100);

  return (
    <section className="card summary-panel-card">
      <div className="card-header">
        <h2 className="card-title">
          <Gauge size={16} style={{ color: 'var(--primary)' }} />
          Сводка по установке и подбор теплоносителей
          <span className="print-only mono" style={{ fontSize: 11, fontWeight: 400, marginLeft: 8 }}>
            (запас мощности: +{safetyPct} %)
          </span>
        </h2>

        <div className="card-toolbar no-print">
          <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            Запас мощности:
            <select
              className="field-select"
              style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
              value={safetyFactor}
              onChange={(e) => setSafetyFactor(Number(e.target.value))}
            >
              <option value={1}>0% (без запаса)</option>
              <option value={1.05}>+5% (×1.05)</option>
              <option value={1.1}>+10% (×1.10)</option>
              <option value={1.15}>+15% (×1.15)</option>
              <option value={1.2}>+20% (×1.20)</option>
            </select>
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            {collapsed ? 'Развернуть' : 'Свернуть'}
          </button>
        </div>
      </div>

      <div className={`summary-grid-body ${collapsed ? 'collapsed-screen' : ''}`}>
        <div className="resource-grid">
          {/* 1. Heating & Heat Carrier */}
          <div className={`resource-card ${summary.heaterKw <= 0.01 ? 'muted' : ''}`}>
            <div className="resource-card-head">
              <Flame size={15} style={{ color: '#dc2626' }} />
              <span>Теплоснабжение (калориферы)</span>
            </div>
            {summary.heaterKw > 0.01 ? (
              <>
                <div className="resource-main mono val-heat">
                  {fmt(summary.heaterDesignKw, 2)} кВт
                  {safetyPct > 0 && (
                    <span className="resource-sub-inline">
                      (расч. {fmt(summary.heaterKw, 2)} кВт +{safetyPct}%)
                    </span>
                  )}
                </div>
                {summary.heaterStages.length > 1 && (
                  <div className="resource-breakdown">
                    {summary.heaterStages.map((s, i) => (
                      <span key={i}>
                        {s.name}: <strong className="mono">{fmt(s.qKw, 1)} кВт</strong>
                      </span>
                    ))}
                  </div>
                )}
                <div className="resource-carrier-row no-print">
                  <select
                    className="field-select"
                    style={{ padding: '4px 7px', fontSize: 12 }}
                    value={heatCarrierId}
                    onChange={(e) => setHeatCarrierId(e.target.value)}
                  >
                    {HEAT_CARRIERS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="resource-carrier-print print-only">
                  Теплоноситель: {summary.heatCarrier.label}
                </div>
                <div className="resource-result mono">
                  {summary.heatElectricCurrentA !== null ? (
                    <>
                      Ток ТЭН (380 В, 3ф): <strong>{fmt(summary.heatElectricCurrentA, 1)} А</strong>
                    </>
                  ) : (
                    <>
                      Расход: <strong>{fmt(summary.heatFlowM3H, 2)} м³/ч</strong>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        ({fmt(summary.heatFlowKgH, 0)} кг/ч)
                      </span>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="resource-empty">Нагрев калориферами не задействован</div>
            )}
          </div>

          {/* 2. Cooling & Cool Carrier */}
          <div className={`resource-card ${summary.coolerKw <= 0.01 ? 'muted' : ''}`}>
            <div className="resource-card-head">
              <Snowflake size={15} style={{ color: '#0284c7' }} />
              <span>Холодоснабжение (охладитель)</span>
            </div>
            {summary.coolerKw > 0.01 ? (
              <>
                <div className="resource-main mono val-cool">
                  {fmt(summary.coolerDesignKw, 2)} кВт
                  {safetyPct > 0 && (
                    <span className="resource-sub-inline">
                      (расч. {fmt(summary.coolerKw, 2)} кВт +{safetyPct}%)
                    </span>
                  )}
                </div>
                <div className="resource-breakdown mono">
                  <span>Явн.: {fmt(summary.coolerSensKw, 1)} кВт</span>
                  <span>Скр.: {fmt(summary.coolerLatentKw, 1)} кВт</span>
                  {summary.coolerShr !== null && <span>SHR = {fmt(summary.coolerShr, 2)}</span>}
                </div>
                <div className="resource-carrier-row no-print">
                  <select
                    className="field-select"
                    style={{ padding: '4px 7px', fontSize: 12 }}
                    value={coolCarrierId}
                    onChange={(e) => setCoolCarrierId(e.target.value)}
                  >
                    {COOL_CARRIERS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="resource-carrier-print print-only">
                  Холодоноситель: {summary.coolCarrier.label}
                </div>
                <div className="resource-result mono">
                  {summary.coolCarrier.isDx ? (
                    <>Прямое испарение хладагента (ККБ / DX)</>
                  ) : (
                    <>
                      Расход: <strong>{fmt(summary.coolFlowM3H, 2)} м³/ч</strong>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        ({fmt(summary.coolFlowKgH, 0)} кг/ч)
                      </span>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="resource-empty">Охлаждение не задействовано</div>
            )}
          </div>

          {/* 3. Recuperation Savings */}
          <div className={`resource-card ${summary.recupAbsKw <= 0.01 ? 'muted' : ''}`}>
            <div className="resource-card-head">
              <RefreshCw size={15} style={{ color: '#0d9488' }} />
              <span>Рекуперация (энергосбережение)</span>
            </div>
            {summary.recupAbsKw > 0.01 ? (
              <>
                <div className="resource-main mono" style={{ color: 'var(--success)' }}>
                  {fmt(summary.recupAbsKw, 2)} кВт
                  {summary.recupSavingsPct !== null && (
                    <span className="resource-sub-inline">
                      (экономия {fmt(summary.recupSavingsPct, 0)}%{' '}
                      {summary.recupMode === 'heat' ? 'тепла' : 'холода'})
                    </span>
                  )}
                </div>
                <div className="resource-breakdown">
                  <span>
                    Режим:{' '}
                    <strong>
                      {summary.recupMode === 'heat' ? 'Утилизация тепла (зима)' : 'Утилизация холода (лето)'}
                    </strong>
                  </span>
                  {summary.recupCondensateKgH > 0.01 && (
                    <span>
                      Конденсат вытяжки:{' '}
                      <strong className="mono">{fmt(summary.recupCondensateKgH, 2)} кг/ч</strong>
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="resource-empty">Рекуператор не установлен</div>
            )}
          </div>

          {/* 4. Water, Steam, Drainage & Room */}
          <div className="resource-card">
            <div className="resource-card-head">
              <Droplets size={15} style={{ color: '#0284c7' }} />
              <span>Увлажнение, дренаж и помещение</span>
            </div>
            <div className="resource-list">
              {summary.steamKgH > 0.01 && (
                <div className="resource-kv">
                  <span>Расход пара:</span>
                  <strong className="mono">
                    {fmt(summary.steamKgH, 2)} кг/ч ({fmt(summary.steamPowerKw, 1)} кВт)
                  </strong>
                </div>
              )}
              {summary.adiabaticWaterKgH > 0.01 && (
                <div className="resource-kv">
                  <span>Вода (адиаб. увл.):</span>
                  <strong className="mono">{fmt(summary.adiabaticWaterKgH, 2)} л/ч</strong>
                </div>
              )}
              {summary.totalCondensateKgH > 0.01 && (
                <div className="resource-kv">
                  <span>Дренаж конденсата:</span>
                  <strong className="mono">{fmt(summary.totalCondensateKgH, 2)} л/ч</strong>
                </div>
              )}
              {summary.adsorptionDehumKgH > 0.01 && (
                <div className="resource-kv">
                  <span>Адсорбц. осушение:</span>
                  <strong className="mono">{fmt(summary.adsorptionDehumKgH, 2)} кг/ч</strong>
                </div>
              )}
              {summary.hasRoomProcess && (
                <div className="resource-kv" title="Тепло- и влагоизбытки помещения (не входят в нагрузку калорифера)">
                  <span>Помещение (луч ε):</span>
                  <strong className="mono">
                    {fmt(summary.roomHeatKw, 1)} кВт / {fmt(summary.roomMoistureKgH, 1)} кг/ч
                  </strong>
                </div>
              )}
              {summary.steamKgH <= 0.01 &&
                summary.adiabaticWaterKgH <= 0.01 &&
                summary.totalCondensateKgH <= 0.01 &&
                summary.adsorptionDehumKgH <= 0.01 &&
                !summary.hasRoomProcess && (
                  <div className="resource-empty">Влагообмен и дренаж отсутствуют</div>
                )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
