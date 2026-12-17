import React from 'react';
import { X } from 'lucide-react';

interface HelpModalProps {
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Справка и используемые формулы</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="formula-card">
            <h4>1. Давление насыщенного водяного пара Pн (Па) — формула Huang (2018)</h4>
            <code className="formula-code">
              t &gt; 0 °C: Pн = exp(34.494 − 4924.99 / (t + 237.1)) / (t + 105)^1.57
            </code>
            <code className="formula-code">
              t ≤ 0 °C: Pн = exp(43.494 − 6545.8 / (t + 278)) / (t + 868)^2
            </code>
            <p>
              Совпадает со стандартом ASHRAE / IAPWS с точностью лучше 0.01% в рабочем диапазоне −60…+95 °C.
            </p>
          </div>

          <div className="formula-card">
            <h4>2. Влагосодержание d (г/кг с.в.) и парциальное давление пара Pп (Па)</h4>
            <code className="formula-code">
              Pп = (φ / 100) · Pн &nbsp;|&nbsp; d = 621.98 · Pп / (Pб − Pп)
            </code>
          </div>

          <div className="formula-card">
            <h4>3. Энтальпия I (кДж/кг с.в.), плотность ρ и расход сухого воздуха G сух.</h4>
            <code className="formula-code">
              I = cр · t + (2501 + 1.86 · t) · d / 1000
            </code>
            <code className="formula-code">
              ρ_сух = (Pб − Pп) / (287.055 · (t + 273.15)) &nbsp;|&nbsp; ρ = ρ_сух · (1 + d / 1000)
            </code>
            <p>
              Все балансы построены на постоянном массовом расходе <strong>сухого</strong> воздуха:{' '}
              <code>G_сух = L₁ · ρ_сух,1 = const</code>, объёмный расход влажного воздуха на выходе{' '}
              <code>L₂ = G_сух / ρ_сух,2</code>. В таблице <code>ρ</code> — плотность влажного воздуха.
            </p>
          </div>

          <div className="formula-card">
            <h4>4. Тепловая мощность Q (кВт), влагообмен W (кг/ч) и угловой коэффициент ε (кДж/кг)</h4>
            <code className="formula-code">
              Q = G_сух · (I₂ − I₁) / 3600 &nbsp;|&nbsp; W = G_сух · (d₂ − d₁) / 1000 &nbsp;|&nbsp; ε = 3600 · Q / W
            </code>
          </div>

          <div className="formula-card">
            <h4>5. Физические модели 9 процессов</h4>
            <p>
              <strong>Нагрев:</strong> d = const. По конечной температуре или по мощности Q.
              <br />
              <strong>Охлаждение:</strong> если точка росы tтр ≤ tх (температура поверхности теплообменника), идёт сухое охлаждение (d = const, SHR = 1). Если tтр &gt; tх, процесс идёт по прямому лучу на I-d диаграмме к точке насыщения на поверхности (tх, φ = 100%) с выпадением конденсата и расчётом доли явного тепла SHR.
              <br />
              <strong>Смешение:</strong> Gсм = G₁ + G₂; dсм = (G₁d₁ + G₂d₂) / Gсм; Iсм = (G₁I₁ + G₂I₂) / Gсм.
              <br />
              <strong>Рекуперация:</strong> утилизация тепла и влаги между притоком и вытяжкой по эффективности ηt, ηd (относительно min(G₁, G₃) по EN 308). Считает оба выходных потока, экономию Q, конденсат на вытяжке и предупреждает о риске обмерзания.
              <br />
              <strong>Угловой коэффициент:</strong> прямой расчёт (ΔI = 3600·Q / G_сух, Δd = 1000·W / G_сух) или <em>обратная задача подбора расхода</em> — по параметрам помещения, Q, W и температуре притока t прит. вычисляются требуемый расход L и точка притока.
              <br />
              <strong>Увлажнение паром:</strong> луч с энтальпией пара hп = 2675.6 + 2.0·(tп − 100) кДж/кг (IAPWS-95), что даёт небольшой прирост температуры ~0.4–0.6 °C при tп = 100 °C.
              <br />
              <strong>Адиабатное увлажнение и осушение:</strong> процесс при постоянной температуре мокрого термометра tвт = const (hв = 4.186·tвт при tвт ≥ 0 и −333.4 + 2.1·tвт для льда при tвт &lt; 0).
              <br />
              <strong>Пользовательский:</strong> расчёт Q, W и ε между двумя произвольными точками.
            </p>
          </div>

          <div className="formula-card">
            <h4>6. Два канонических вида диаграммы влажного воздуха</h4>
            <p>
              • <strong>I-d (Рамзин / Молье, 135°):</strong> классическая косоугольная система координат — вертикальные линии d = const (по оси X), наклонные изоэнтальпы I = const, горизонтальная изотерма t = 0 °C (t &gt; 0 веером вверх-вправо, t &lt; 0 вниз-вправо). Растягивает рабочую область ненасыщенного воздуха (φ &lt; 100%).
              <br />
              • <strong>d-t (Карриер / ASHRAE, 90°):</strong> прямоугольная психометрическая диаграмма — температура t по горизонтали (X), влагосодержание d по вертикали (Y). Нагрев идёт горизонтально вправо, область тумана и шкала энтальпии I сверху слева над кривой φ = 100%.
            </p>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
};
