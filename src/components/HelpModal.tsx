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
            <p>Совпадает со стандартом ASHRAE / IAPWS с точностью лучше 0.02% в диапазоне −80…+100 °C.</p>
          </div>

          <div className="formula-card">
            <h4>2. Влагосодержание d (г/кг с.в.) и парциальное давление пара Pп (Па)</h4>
            <code className="formula-code">
              Pп = (φ / 100) · Pн &nbsp;|&nbsp; d = 621.98 · Pп / (Pб − Pп)
            </code>
          </div>

          <div className="formula-card">
            <h4>3. Удельная энтальпия влажного воздуха I (кДж/кг с.в.) и плотность ρ (кг/м³)</h4>
            <code className="formula-code">
              I = cр · t + (2501 + 1.86 · t) · d / 1000 &nbsp;|&nbsp; ρ = Pб / (287.055 · (t + 273.15))
            </code>
            <p>
              Массовый расход сохраняется постоянным вдоль процесса: G = L₁ · ρ₁ = const, объёмный расход на выходе L₂ = G / ρ₂.
            </p>
          </div>

          <div className="formula-card">
            <h4>4. Тепловая мощность Q (кВт), влагообмен W (кг/ч) и угловой коэффициент ε (кДж/кг)</h4>
            <code className="formula-code">
              Q = G · (I₂ − I₁) / 3600 &nbsp;|&nbsp; W = G · (d₂ − d₁) / 1000 &nbsp;|&nbsp; ε = 3600 · Q / W
            </code>
          </div>

          <div className="formula-card">
            <h4>5. Физические модели 8 процессов</h4>
            <p>
              <strong>Нагрев:</strong> d = const. По конечной температуре или по мощности Q.
              <br />
              <strong>Охлаждение:</strong> если точка росы tтр ≤ tх (температура поверхности теплообменника), идёт сухое охлаждение (d = const). Если tтр &gt; tх, процесс идёт по прямому лучу на I-d диаграмме к точке насыщения на поверхности (tх, φ = 100%) с выпадением конденсата.
              <br />
              <strong>Смешение:</strong> Gсм = G₁ + G₂; dсм = (G₁d₁ + G₂d₂) / Gсм; Iсм = (G₁I₁ + G₂I₂) / Gсм.
              <br />
              <strong>Угловой коэффициент:</strong> задаётся ΔI = 3600·Q / G и Δd = 1000·W / G (при ограничении по температуре луч пропорционально масштабируется при сохранении ε).
              <br />
              <strong>Увлажнение паром:</strong> луч с наклоном энтальпии насыщенного пара hп ≈ 2675.6 кДж/кг (при 100 °C), что даёт небольшой прирост температуры ~0.4–0.6 °C.
              <br />
              <strong>Адиабатное увлажнение и осушение:</strong> процесс при постоянной температуре мокрого термометра tвт = const (ΔI / Δd = 4.186 · tвт).
              <br />
              <strong>Пользовательский:</strong> расчёт Q, W и ε между двумя произвольными точками.
            </p>
          </div>

          <div className="formula-card">
            <h4>6. Три канонических вида диаграммы влажного воздуха</h4>
            <p>
              • <strong>I-d (Рамзин / Молье, 135°):</strong> косоугольная система координат — вертикальные линии d = const (по оси X), наклонные изоэнтальпы I = const и восходящие вправо изотермы t = const. Растягивает рабочую область ненасыщенного воздуха (φ &lt; 100%).
              <br />
              • <strong>d-t (Карриер / ASHRAE, 90°):</strong> прямоугольная психометрическая диаграмма — температура t по горизонтали (X), влагосодержание d по вертикали (Y). Нагрев идёт горизонтально вправо, область тумана и шкала энтальпии I сверху слева над кривой φ = 100%.
              <br />
              • <strong>t-d (прямоугольная, 90°):</strong> прямоугольная диаграмма с поменянными осями — влагосодержание d по горизонтали (X), температура t по вертикали (Y), без косоугольного сдвига I-d.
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
