import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  FolderOpen,
  HelpCircle,
  MapPin,
  Moon,
  Plus,
  Printer,
  Save,
  Settings,
  Sun,
  Table2,
  Trash2,
  Wand2,
} from 'lucide-react';
import { type AhuBuildResult } from './engine/ahuBuilder';
import { findCityById } from './engine/cities';
import { PROJECT_PRESETS, type ProjectPreset } from './engine/presets';
import { evaluateProcesses } from './engine/processes';
import {
  DEFAULT_SETTINGS,
  DEFAULT_TOLERANCE_ZONE,
  type ChartSettings,
  type ProcessConfig,
} from './engine/types';
import { AhuSummaryPanel } from './components/AhuSummaryPanel';
import { AhuWizardModal } from './components/AhuWizardModal';
import { HelpModal } from './components/HelpModal';
import { PresetsModal } from './components/PresetsModal';
import { ProcessEditorModal } from './components/ProcessEditorModal';
import { ProcessTable } from './components/ProcessTable';
import { PsychroChart } from './components/PsychroChart';
import { SettingsModal } from './components/SettingsModal';
import { exportCsvReport, exportProjectJson } from './utils/export';

const STORAGE_KEY = 'id-diagram-app-state-v1';

function loadInitialState(): { settings: ChartSettings; processes: ProcessConfig[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.processes) && parsed.settings) {
        return {
          settings: {
            ...DEFAULT_SETTINGS,
            ...parsed.settings,
            // t-d (прямоугольная) удалена — сохранённое значение переводим на Рамзина
            projection: parsed.settings.projection === 'ashrae' ? 'ashrae' : 'ramzin',
            toleranceZone: {
              ...DEFAULT_TOLERANCE_ZONE,
              ...(parsed.settings.toleranceZone ?? {}),
            },
          },
          processes: parsed.processes,
        };
      }
    }
  } catch {
    // ignore corrupted localStorage
  }
  const starter = PROJECT_PRESETS[0];
  return {
    settings: { ...DEFAULT_SETTINGS, ...(starter.settings ?? {}) },
    processes: starter.processes,
  };
}

export function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const [settings, setSettings] = useState<ChartSettings>(initial.settings);
  const [processes, setProcesses] = useState<ProcessConfig[]>(initial.processes);
  const [expandedTable, setExpandedTable] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const [editorTarget, setEditorTarget] = useState<'new' | ProcessConfig | null>(null);
  const [showAhuWizard, setShowAhuWizard] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showPresets, setShowPresets] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync dark mode attribute & persist state in localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.darkMode ? 'dark' : 'light');
  }, [settings.darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, processes }));
    } catch {
      // ignore storage quota errors
    }
  }, [settings, processes]);

  const evaluated = useMemo(
    () => evaluateProcesses(processes, settings),
    [processes, settings]
  );

  const updateSettings = (patch: Partial<ChartSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveProcess = (proc: ProcessConfig) => {
    setProcesses((prev) => {
      const exists = prev.some((p) => p.id === proc.id);
      if (exists) {
        return prev.map((p) => (p.id === proc.id ? proc : p));
      }
      return [...prev, proc];
    });
    setEditorTarget(null);
  };

  const handleEditById = (id: string) => {
    const found = processes.find((p) => p.id === id);
    if (found) setEditorTarget(found);
  };

  const handleDuplicate = (id: string) => {
    const found = processes.find((p) => p.id === id);
    if (!found) return;
    const copy: ProcessConfig = {
      ...JSON.parse(JSON.stringify(found)),
      id: `proc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${found.name} (копия)`,
    };
    setProcesses((prev) => [...prev, copy]);
  };

  const handleDelete = (id: string) => {
    setProcesses((prev) =>
      prev
        .filter((p) => p.id !== id)
        .map((p) => ({
          ...p,
          start: p.start.link?.processId === id ? { ...p.start, link: null } : p.start,
          flow2:
            p.flow2 && p.flow2.link?.processId === id
              ? { ...p.flow2, link: null }
              : p.flow2,
        }))
    );
  };

  const handleToggleVisible = (id: string) => {
    setProcesses((prev) =>
      prev.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p))
    );
  };

  const handleMove = (id: string, dir: -1 | 1) => {
    setProcesses((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleApplyPreset = (preset: ProjectPreset) => {
    setProcesses(JSON.parse(JSON.stringify(preset.processes)));
    if (preset.settings) {
      updateSettings(preset.settings);
    }
  };

  const handleApplyAhuWizard = (
    result: AhuBuildResult,
    cityId: string,
    pressurePa: number
  ) => {
    setProcesses(result.processes);
    updateSettings({
      cityId,
      pressure: pressurePa,
      ...result.suggestedRange,
      ...(result.suggestedZone ? { toleranceZone: result.suggestedZone } : {}),
    });
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.processes)) {
          setProcesses(parsed.processes);
          if (parsed.settings) {
            setSettings({
              ...DEFAULT_SETTINGS,
              ...parsed.settings,
              projection: parsed.settings.projection === 'ashrae' ? 'ashrae' : 'ramzin',
              toleranceZone: {
                ...DEFAULT_TOLERANCE_ZONE,
                ...(parsed.settings.toleranceZone ?? {}),
              },
            });
          }
        }
      } catch {
        alert('Не удалось прочитать файл проекта JSON.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activeCityLabel =
    findCityById(settings.cityId)?.name ??
    ((settings.customCityName ?? '').trim() || 'Город не задан');

  return (
    <div className="app-shell">
      {/* Print-only engineering report header */}
      <div className="print-only print-header">
        <div>
          <h1>Отчёт расчёта процессов обработки воздуха</h1>
          <p>
            {activeCityLabel !== 'Город не задан' ? `Город: ${activeCityLabel} • ` : ''}
            Барометрическое давление Pб = {settings.pressure} Па • cр = {settings.cpDry} кДж/(кг·K)
            {settings.includeCondensateEnthalpy ? ' • с учётом энтальпии конденсата' : ''}
            {settings.toleranceZone?.enabled
              ? ` • Зона допуска: ${settings.toleranceZone.label} (${settings.toleranceZone.tMin}…${settings.toleranceZone.tMax} °C, ${settings.toleranceZone.phiMin}…${settings.toleranceZone.phiMax} %)`
              : ''}
          </p>
        </div>
        <span className="mono">{new Date().toLocaleDateString('ru-RU')}</span>
      </div>

      {/* Top Navigation Bar */}
      <header className="topbar no-print">
        <div className="topbar-brand">
          <div className="brand-icon">I-d</div>
          <div>
            <h1 className="brand-title">I-d диаграмма</h1>
            <div className="brand-meta">
              <button
                type="button"
                className="pill-badge pill-btn"
                onClick={() => setShowSettings(true)}
                title="Изменить город объекта и давление в Настройках"
              >
                <MapPin size={11} />
                {activeCityLabel}
              </button>
              <span className="pill-badge mono">Pб = {settings.pressure} Па</span>
              <span className="pill-badge">
                {settings.projection === 'ramzin'
                  ? 'I-d (Рамзин, 135°)'
                  : 'd-t (Карриер / ASHRAE)'}
              </span>
            </div>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowAhuWizard(true)}
            title="Собрать полную цепочку приточно-вытяжной установки по параметрам города из СП 131.13330.2025"
          >
            <Wand2 size={15} />
            Собрать ПВУ
          </button>
          <button type="button" className="btn" onClick={() => setShowPresets(true)}>
            <BookOpen size={15} />
            Примеры
          </button>
          <button type="button" className="btn" onClick={() => setShowSettings(true)}>
            <Settings size={15} />
            Настройки
          </button>
          <button type="button" className="btn" onClick={() => setShowHelp(true)}>
            <HelpCircle size={15} />
            Справка
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => window.print()}
            title="Печать или сохранение полного отчёта с диаграммой в PDF"
          >
            <Printer size={15} />
            Печать / PDF
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => exportProjectJson(processes, settings)}
            title="Сохранить проект в JSON"
          >
            <Save size={15} />
            Сохранить
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
            title="Загрузить проект из JSON"
          >
            <FolderOpen size={15} />
            Открыть
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleImportJson}
          />
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => updateSettings({ darkMode: !settings.darkMode })}
            title={settings.darkMode ? 'Светлая тема' : 'Тёмная тема'}
          >
            {settings.darkMode ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-container">
        {/* Processes Table Card */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Процессы обработки воздуха</h2>
            <div className="card-toolbar no-print">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setEditorTarget('new')}
              >
                <Plus size={15} />
                Добавить процесс
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setExpandedTable((v) => !v)}
                title="Переключить компактный / подробный вид таблицы"
              >
                <Table2 size={14} />
                {expandedTable ? 'Компактная таблица' : 'Все параметры'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={evaluated.length === 0}
                onClick={() => exportCsvReport(evaluated, settings)}
              >
                <FileSpreadsheet size={14} />
                Отчёт CSV (Excel)
              </button>
              {processes.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setProcesses([])}
                  title="Очистить список процессов"
                >
                  <Trash2 size={14} />
                  Очистить
                </button>
              )}
            </div>
          </div>

          <ProcessTable
            evaluated={evaluated}
            expanded={expandedTable}
            toleranceZone={settings.toleranceZone}
            highlightedId={highlightedId}
            onHighlight={setHighlightedId}
            onAdd={() => setEditorTarget('new')}
            onEdit={handleEditById}
            onDuplicate={handleDuplicate}
            onDelete={handleDelete}
            onToggleVisible={handleToggleVisible}
            onMove={handleMove}
          />
        </section>

        {/* AHU Equipment & Carrier Summary Card */}
        <AhuSummaryPanel evaluated={evaluated} />

        {/* Interactive I-d Diagram Card */}
        <PsychroChart
          evaluated={evaluated}
          settings={settings}
          highlightedId={highlightedId}
          onHighlight={setHighlightedId}
          onEditProcess={handleEditById}
          onUpdateSettings={updateSettings}
        />
      </main>

      {/* Modals */}
      {editorTarget && (
        <ProcessEditorModal
          initialProcess={editorTarget === 'new' ? null : editorTarget}
          allProcesses={processes}
          evaluatedProcesses={evaluated}
          settings={settings}
          onUpdatePressure={(pressure) => updateSettings({ pressure })}
          onSave={handleSaveProcess}
          onClose={() => setEditorTarget(null)}
        />
      )}

      {showAhuWizard && (
        <AhuWizardModal
          settings={settings}
          onApply={handleApplyAhuWizard}
          onClose={() => setShowAhuWizard(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showPresets && (
        <PresetsModal
          onSelect={handleApplyPreset}
          onClose={() => setShowPresets(false)}
        />
      )}

      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
    </div>
  );
}

export default App;
