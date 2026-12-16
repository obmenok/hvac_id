import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  Plus,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { EvaluatedProcess } from '../engine/types';
import { PROCESS_META } from '../engine/types';
import { fmt } from '../utils/export';

interface ProcessTableProps {
  evaluated: EvaluatedProcess[];
  expanded: boolean;
  highlightedId: string | null;
  onHighlight: (id: string | null) => void;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
}

function StackedCell({
  a,
  b,
  center = false,
}: {
  a: string;
  b?: string;
  center?: boolean;
}) {
  if (b === undefined) {
    return <span className="mono">{a}</span>;
  }
  return (
    <div className={`stacked-val mono ${center ? 'center' : ''}`}>
      <span>{a}</span>
      <span className="stacked-divider" />
      <span>{b}</span>
    </div>
  );
}

export const ProcessTable: React.FC<ProcessTableProps> = ({
  evaluated,
  expanded,
  highlightedId,
  onHighlight,
  onAdd,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleVisible,
  onMove,
}) => {
  if (evaluated.length === 0) {
    return (
      <div className="empty-state">
        <p>Список процессов пуст. Добавьте первый процесс или выберите готовый пример.</p>
        <button className="btn btn-primary" onClick={onAdd}>
          <Plus size={16} />
          Добавить процесс
        </button>
      </div>
    );
  }

  // Compute summary metrics across visible processes
  let totalHeat = 0;
  let totalCool = 0;
  let totalHum = 0;
  let totalDehum = 0;
  const allWarnings: { name: string; msg: string }[] = [];

  for (const r of evaluated) {
    if (!r.config.visible) continue;
    if (r.Q !== null) {
      if (r.Q > 0) totalHeat += r.Q;
      else if (r.Q < 0) totalCool += Math.abs(r.Q);
    }
    if (r.W !== null) {
      if (r.W > 0) totalHum += r.W;
      else if (r.W < 0) totalDehum += Math.abs(r.W);
    }
    for (const w of r.warnings) {
      allWarnings.push({ name: r.config.name, msg: w });
    }
  }

  return (
    <>
      <div className="table-wrap">
        <table className="proc-table">
          <thead>
            <tr>
              <th rowSpan={2} className="sticky-col" style={{ textAlign: 'left', paddingLeft: 12 }}>
                Наименование
              </th>
              <th colSpan={expanded ? 12 : 4}>Начальная точка</th>
              <th colSpan={expanded ? 12 : 4}>Конечная точка</th>
              <th rowSpan={2}>Q, кВт</th>
              <th rowSpan={2}>W, кг/ч</th>
              {expanded && (
                <>
                  <th rowSpan={2}>ε, кДж/кг</th>
                  <th rowSpan={2}>tх, °C</th>
                </>
              )}
              <th rowSpan={2} style={{ width: 132 }}>
                Действия
              </th>
            </tr>
            <tr>
              <th>№</th>
              <th>t, °C</th>
              {expanded && (
                <>
                  <th>tвт, °C</th>
                  <th>tтр, °C</th>
                </>
              )}
              <th>φ, %</th>
              {expanded && (
                <>
                  <th>d, г/кг</th>
                  <th>I, кДж/кг</th>
                  <th title="Плотность влажного воздуха: ρ = ρ_сух · (1 + d/1000)">ρ, кг/м³</th>
                  <th>Pп, Па</th>
                  <th>Pн, Па</th>
                </>
              )}
              <th>L, м³/ч</th>
              {expanded && <th title="Массовый расход сухого воздуха">G сух., кг/ч</th>}

              <th>№</th>
              <th>t, °C</th>
              {expanded && (
                <>
                  <th>tвт, °C</th>
                  <th>tтр, °C</th>
                </>
              )}
              <th>φ, %</th>
              {expanded && (
                <>
                  <th>d, г/кг</th>
                  <th>I, кДж/кг</th>
                  <th title="Плотность влажного воздуха: ρ = ρ_сух · (1 + d/1000)">ρ, кг/м³</th>
                  <th>Pп, Па</th>
                  <th>Pн, Па</th>
                </>
              )}
              <th>L, м³/ч</th>
              {expanded && <th title="Массовый расход сухого воздуха">G сух., кг/ч</th>}
            </tr>
          </thead>
          <tbody>
            {evaluated.map((r, idx) => {
              const s = r.startState;
              const s2 = r.flow2State;
              const e = r.endState;
              const isHighlighted = highlightedId === r.config.id;
              const hasLink = Boolean(r.config.start.link || r.config.flow2?.link);

              return (
                <tr
                  key={r.config.id}
                  className={`${isHighlighted ? 'highlighted' : ''} ${
                    !r.config.visible ? 'hidden-row' : ''
                  }`}
                  onMouseEnter={() => onHighlight(r.config.id)}
                  onMouseLeave={() => onHighlight(null)}
                >
                  <td className="cell-left sticky-col">
                    <div className="proc-name-cell">
                      <span
                        className="color-dot"
                        style={{ backgroundColor: r.config.color }}
                      />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span className="proc-name-text">{r.config.name}</span>
                          {hasLink && (
                            <span className="link-chip" title="Связано с предыдущей точкой">
                              <Link2 size={10} />
                              ссылка
                            </span>
                          )}
                          {r.warnings.length > 0 && (
                            <span
                              title={r.warnings.join('\n')}
                              style={{ color: 'var(--warning)', display: 'inline-flex' }}
                            >
                              <AlertTriangle size={13} />
                            </span>
                          )}
                        </div>
                        <span className="proc-type-tag">
                          {PROCESS_META[r.config.type].label}
                        </span>
                      </div>
                    </div>
                  </td>

                  {/* Start Point */}
                  <td className="cell-center">
                    <StackedCell
                      a={String(r.startNum)}
                      b={r.flow2Num !== undefined ? String(r.flow2Num) : undefined}
                      center
                    />
                  </td>
                  <td>
                    <StackedCell a={fmt(s.t, 1)} b={s2 ? fmt(s2.t, 1) : undefined} />
                  </td>
                  {expanded && (
                    <>
                      <td>
                        <StackedCell a={fmt(s.t_wb, 1)} b={s2 ? fmt(s2.t_wb, 1) : undefined} />
                      </td>
                      <td>
                        <StackedCell a={fmt(s.t_dp, 1)} b={s2 ? fmt(s2.t_dp, 1) : undefined} />
                      </td>
                    </>
                  )}
                  <td>
                    <StackedCell a={fmt(s.phi, 1)} b={s2 ? fmt(s2.phi, 1) : undefined} />
                  </td>
                  {expanded && (
                    <>
                      <td>
                        <StackedCell a={fmt(s.d, 1)} b={s2 ? fmt(s2.d, 1) : undefined} />
                      </td>
                      <td>
                        <StackedCell a={fmt(s.I, 1)} b={s2 ? fmt(s2.I, 1) : undefined} />
                      </td>
                      <td>
                        <StackedCell a={fmt(s.rho, 3)} b={s2 ? fmt(s2.rho, 3) : undefined} />
                      </td>
                      <td>
                        <StackedCell a={fmt(s.p_v, 0)} b={s2 ? fmt(s2.p_v, 0) : undefined} />
                      </td>
                      <td>
                        <StackedCell a={fmt(s.p_s, 0)} b={s2 ? fmt(s2.p_s, 0) : undefined} />
                      </td>
                    </>
                  )}
                  <td>
                    <StackedCell a={fmt(s.L, 0)} b={s2 ? fmt(s2.L, 0) : undefined} />
                  </td>
                  {expanded && (
                    <td>
                      <StackedCell a={fmt(s.G, 0)} b={s2 ? fmt(s2.G, 0) : undefined} />
                    </td>
                  )}

                  {/* End Point */}
                  <td className="cell-center mono">{r.endNum}</td>
                  <td className="mono">{fmt(e.t, 1)}</td>
                  {expanded && (
                    <>
                      <td className="mono">{fmt(e.t_wb, 1)}</td>
                      <td className="mono">{fmt(e.t_dp, 1)}</td>
                    </>
                  )}
                  <td className="mono">{fmt(e.phi, 1)}</td>
                  {expanded && (
                    <>
                      <td className="mono">{fmt(e.d, 1)}</td>
                      <td className="mono">{fmt(e.I, 1)}</td>
                      <td className="mono">{fmt(e.rho, 3)}</td>
                      <td className="mono">{fmt(e.p_v, 0)}</td>
                      <td className="mono">{fmt(e.p_s, 0)}</td>
                    </>
                  )}
                  <td className="mono">{fmt(e.L, 0)}</td>
                  {expanded && <td className="mono">{fmt(e.G, 0)}</td>}

                  {/* Q, W, epsilon, t_x */}
                  <td
                    className={`mono ${
                      r.Q !== null && r.Q > 0.05
                        ? 'val-heat'
                        : r.Q !== null && r.Q < -0.05
                          ? 'val-cool'
                          : ''
                    }`}
                  >
                    {fmt(r.Q, 1)}
                  </td>
                  <td className="mono">{fmt(r.W, 1)}</td>
                  {expanded && (
                    <>
                      <td className="mono">{fmt(r.epsilon, 0)}</td>
                      <td className="mono">{fmt(r.coilTemp, 1)}</td>
                    </>
                  )}

                  {/* Actions */}
                  <td className="cell-center">
                    <div style={{ display: 'inline-flex', gap: 2 }}>
                      <button
                        className="btn btn-icon"
                        title={r.config.visible ? 'Скрыть на диаграмме' : 'Показать на диаграмме'}
                        onClick={() => onToggleVisible(r.config.id)}
                      >
                        {r.config.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button
                        className="btn btn-icon"
                        title="Редактировать"
                        onClick={() => onEdit(r.config.id)}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        className="btn btn-icon"
                        title="Дублировать"
                        onClick={() => onDuplicate(r.config.id)}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        className="btn btn-icon"
                        title="Выше"
                        disabled={idx === 0}
                        onClick={() => onMove(r.config.id, -1)}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        className="btn btn-icon"
                        title="Ниже"
                        disabled={idx === evaluated.length - 1}
                        onClick={() => onMove(r.config.id, 1)}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        className="btn btn-danger-ghost"
                        title="Удалить"
                        onClick={() => onDelete(r.config.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="summary-strip">
        <div className="summary-metrics">
          <div className="metric-item">
            <span className="metric-label">Σ Нагрев:</span>
            <span className="metric-value mono val-heat">{fmt(totalHeat, 2)} кВт</span>
          </div>
          <div className="metric-item">
            <span className="metric-label">Σ Охлаждение:</span>
            <span className="metric-value mono val-cool">{fmt(totalCool, 2)} кВт</span>
          </div>
          <div className="metric-item">
            <span className="metric-label">Σ Увлажнение:</span>
            <span className="metric-value mono">+{fmt(totalHum, 2)} кг/ч</span>
          </div>
          <div className="metric-item">
            <span className="metric-label">Σ Осушение (конденсат):</span>
            <span className="metric-value mono">-{fmt(totalDehum, 2)} кг/ч</span>
          </div>
        </div>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Всего процессов: <strong>{evaluated.length}</strong>
        </span>
      </div>

      {allWarnings.length > 0 && (
        <div className="warnings-bar">
          {allWarnings.map((w, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>
                <strong>{w.name}:</strong> {w.msg}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
