import React from 'react';
import { X } from 'lucide-react';
import { PROJECT_PRESETS, type ProjectPreset } from '../engine/presets';

interface PresetsModalProps {
  onSelect: (preset: ProjectPreset) => void;
  onClose: () => void;
}

export const PresetsModal: React.FC<PresetsModalProps> = ({ onSelect, onClose }) => {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal-card modal-sm" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Готовые примеры проектов</h2>
          <button type="button" className="btn btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <div className="preset-list">
            {PROJECT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="preset-item"
                onClick={() => {
                  onSelect(preset);
                  onClose();
                }}
              >
                <div className="preset-title">{preset.title}</div>
                <div className="preset-sub">{preset.subtitle}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
