import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { pressureFromAltitude } from '../engine/psychrometrics';
import { DEFAULT_SETTINGS, type ChartSettings } from '../engine/types';
import { NumberField } from './NumberField';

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
                ASHRAE / ГОСТ: 1.006 (в SoftHVAC по умолчанию 1.015)
              </span>
            </label>
            <NumberField
              min={0.95}
              max={1.1}
              value={settings.cpDry}
              onChange={(cpDry) => onChange({ ...settings, cpDry })}
            />
          </div>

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
