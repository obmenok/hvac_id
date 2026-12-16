import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { pressureFromAltitude } from '../engine/psychrometrics';
import {
  DEFAULT_SETTINGS,
  DEFAULT_TOLERANCE_ZONE,
  type ChartSettings,
  type ToleranceZone,
} from '../engine/types';
import { NumberField } from './NumberField';

const ZONE_PRESETS: { name: string; zone: Omit<ToleranceZone, 'enabled'> }[] = [
  {
    name: 'Комфорт (ГОСТ 30494)',
    zone: { label: 'Комфорт (ГОСТ 30494)', tMin: 20, tMax: 24, phiMin: 30, phiMax: 60 },
  },
  {
    name: 'Чистое помещение',
    zone: { label: 'Чистое помещение', tMin: 20, tMax: 22, phiMin: 40, phiMax: 50 },
  },
  {
    name: 'Офис (лето)',
    zone: { label: 'Офис (лето)', tMin: 22, tMax: 25, phiMin: 30, phiMax: 60 },
  },
  {
    name: 'Сушильная камера',
    zone: { label: 'Сушильная камера', tMin: 55, tMax: 65, phiMin: 4, phiMax: 12 },
  },
];

interface SettingsModalProps {
  settings: ChartSettings;
  onChange: (next: ChartSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const [altitude, setAltitude] = useState(0);
  const tz = settings.toleranceZone ?? DEFAULT_TOLERANCE_ZONE;
  const updateZone = (patch: Partial<ToleranceZone>) =>
    onChange({ ...settings, toleranceZone: { ...tz, ...patch } });

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal-card modal-sm" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Настройки расчёта и диаграммы</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <h3 className="section-title">Физические константы</h3>

          <div className="field-row">
            <label>
              Барометрическое давление Pб, Па
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)' }}>
                Нормальное на уровне моря: 101 325 Па (760 мм рт. ст.)
              </span>
            </label>
            <NumberField
              min={50000}
              max={120000}
              value={settings.pressure}
              onChange={(pressure) => onChange({ ...settings, pressure })}
            />
          </div>

          <div className="field-row">
            <label>Пересчитать Pб по высоте над уровнем моря, м</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <NumberField
                style={{ width: 85 }}
                value={altitude}
                onChange={setAltitude}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onChange({ ...settings, pressure: pressureFromAltitude(altitude) })}
              >
                Применить
              </button>
            </div>
          </div>

          <div className="field-row">
            <label>
              Удельная теплоёмкость сухого воздуха cр, кДж/(кг·K)
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)' }}>
                Стандартное значение ASHRAE / ГОСТ: 1.006 кДж/(кг·K)
              </span>
            </label>
            <NumberField
              min={0.95}
              max={1.1}
              value={settings.cpDry}
              onChange={(cpDry) => onChange({ ...settings, cpDry })}
            />
          </div>

          <label className="checkbox-row" style={{ marginTop: 4, marginBottom: 8 }}>
            <input
              type="checkbox"
              checked={Boolean(settings.includeCondensateEnthalpy)}
              onChange={(e) =>
                onChange({ ...settings, includeCondensateEnthalpy: e.target.checked })
              }
            />
            Учитывать энтальпию уносимого конденсата в Q охлаждения (~0.5–1 %)
          </label>

          <h3 className="section-title" style={{ marginTop: 18 }}>
            Диапазоны осей диаграммы
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field-row">
              <label>t min, °C</label>
              <NumberField
                style={{ width: 82 }}
                value={settings.tMin}
                onChange={(tMin) => onChange({ ...settings, tMin })}
              />
            </div>
            <div className="field-row">
              <label>t max, °C</label>
              <NumberField
                style={{ width: 82 }}
                value={settings.tMax}
                onChange={(tMax) => onChange({ ...settings, tMax })}
              />
            </div>
            <div className="field-row">
              <label>d min, г/кг</label>
              <NumberField
                min={0}
                style={{ width: 82 }}
                value={settings.dMin}
                onChange={(dMin) => onChange({ ...settings, dMin })}
              />
            </div>
            <div className="field-row">
              <label>d max, г/кг</label>
              <NumberField
                min={5}
                style={{ width: 82 }}
                value={settings.dMax}
                onChange={(dMax) => onChange({ ...settings, dMax })}
              />
            </div>
          </div>

          <h3 className="section-title" style={{ marginTop: 14 }}>
            Зона допуска / комфорта на диаграмме
          </h3>
          <label className="checkbox-row" style={{ marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={tz.enabled}
              onChange={(e) => updateZone({ enabled: e.target.checked })}
            />
            Показать криволинейную зону допуска (t, φ) и проверять выход точек
          </label>
          {tz.enabled && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {ZONE_PRESETS.map((zp) => (
                  <button
                    key={zp.name}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => updateZone({ ...zp.zone, enabled: true })}
                  >
                    {zp.name}
                  </button>
                ))}
              </div>
              <div className="field-row">
                <label style={{ flex: '0 0 110px' }}>Подпись зоны</label>
                <input
                  type="text"
                  className="field-input wide"
                  value={tz.label}
                  onChange={(e) => updateZone({ label: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="field-row">
                  <label>t min, °C</label>
                  <NumberField
                    style={{ width: 82 }}
                    value={tz.tMin}
                    onChange={(tMin) => updateZone({ tMin })}
                  />
                </div>
                <div className="field-row">
                  <label>t max, °C</label>
                  <NumberField
                    style={{ width: 82 }}
                    value={tz.tMax}
                    onChange={(tMax) => updateZone({ tMax })}
                  />
                </div>
                <div className="field-row">
                  <label>φ min, %</label>
                  <NumberField
                    min={1}
                    max={100}
                    style={{ width: 82 }}
                    value={tz.phiMin}
                    onChange={(phiMin) => updateZone({ phiMin })}
                  />
                </div>
                <div className="field-row">
                  <label>φ max, %</label>
                  <NumberField
                    min={1}
                    max={100}
                    style={{ width: 82 }}
                    value={tz.phiMax}
                    onChange={(phiMax) => updateZone({ phiMax })}
                  />
                </div>
              </div>
            </div>
          )}

          <h3 className="section-title" style={{ marginTop: 14 }}>
            Отображение
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.showPointNumbers}
                onChange={(e) =>
                  onChange({ ...settings, showPointNumbers: e.target.checked })
                }
              />
              Показывать номера точек на диаграмме
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.showWetBulbLines}
                onChange={(e) =>
                  onChange({ ...settings, showWetBulbLines: e.target.checked })
                }
              />
              Показывать линии температуры мокрого термометра (tвт)
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.darkMode}
                onChange={(e) => onChange({ ...settings, darkMode: e.target.checked })}
              />
              Тёмная тема интерфейса
            </label>
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onChange({ ...DEFAULT_SETTINGS, darkMode: settings.darkMode })}
          >
            <RotateCcw size={14} />
            Сбросить по умолчанию
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
