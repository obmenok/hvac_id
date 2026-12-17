export type ProcessType =
  | 'heating'
  | 'cooling'
  | 'mixing'
  | 'recuperation'
  | 'angular'
  | 'steam'
  | 'adiabatic_humidification'
  | 'adiabatic_dehumidification'
  | 'custom';

export type PointInputMode = 'rh' | 'd' | 'I';
export type FlowMode = 'volumetric' | 'mass';
export type ChartProjection = 'ramzin' | 'ashrae';

export interface PointLink {
  processId: string;
  which: 'start' | 'end';
  inheritFlow: boolean;
}

export interface PointInput {
  mode: PointInputMode;
  t: number;
  phi: number;
  d: number;
  I: number;
  flowMode: FlowMode;
  flowValue: number;
  link?: PointLink | null;
}

export interface CustomEndPointInput {
  mode: PointInputMode;
  t: number;
  phi: number;
  d: number;
  I: number;
}

export interface ProcessConfig {
  id: string;
  type: ProcessType;
  name: string;
  color: string;
  visible: boolean;
  start: PointInput;

  // Mixing second stream
  flow2?: PointInput;

  // Heating / Cooling
  heatingEndMode?: 'temp' | 'power';
  coolingEndMode?: 'temp' | 'power';
  endTemp?: number;
  endPower?: number;
  coilTemp?: number; // t_x, °C

  // Angular coefficient
  angularMode?: 'forward' | 'room_airflow'; // 'forward' (start+L -> end) | 'room_airflow' (room+Q+W+t_sup -> supply & L)
  heatQ?: number; // кВт
  moistureW?: number; // кг/ч
  angularLengthMode?: 'none' | 'temp';
  supplyTemp?: number; // °C (for room_airflow mode)

  // Recuperation (heat & moisture recovery)
  etaTemp?: number;    // %, temperature effectiveness (0..100)
  etaMoisture?: number; // %, moisture effectiveness (0..100; 0 for plate/glycol, >0 for enthalpy rotor)
  frostTemp?: number;  // °C, frost threshold on exhaust outlet (default 0)

  // Steam / Adiabatic humidification / Adiabatic dehumidification
  steamEndMode?: 'rh' | 'd' | 'W';
  adiabaticHumEndMode?: 'temp' | 'rh' | 'd' | 'W';
  adiabaticDehumEndMode?: 'rh' | 'd' | 'W';
  endPhi?: number;
  endD?: number;
  endW?: number;
  steamTemp?: number; // °C (default 100°C saturated steam)

  // Custom
  customEnd?: CustomEndPointInput;
}

export interface AirState {
  t: number;       // °C, dry bulb
  t_wb: number;    // °C, wet bulb
  t_dp: number;    // °C, dew point
  phi: number;     // %, relative humidity
  d: number;       // g/kg dry air, humidity ratio
  I: number;       // kJ/kg dry air, specific enthalpy
  rho: number;     // kg/m³, humid air density (dry air + vapor per m³ of mixture)
  rho_da: number;  // kg/m³, dry air mass per m³ of mixture: (P - p_v)/(R·T)
  p_v: number;     // Pa, partial vapor pressure
  p_s: number;     // Pa, saturation vapor pressure
  L: number;       // m³/h, volumetric flow of humid air
  G: number;       // kg/h, mass flow of DRY air (basis of all balances)
  saturated?: boolean;
  clamped?: boolean; // temperature was outside T_MIN_VALID..T_MAX_VALID and has been limited
}

export interface EvaluatedProcess {
  config: ProcessConfig;
  startNum: number;
  flow2Num?: number;
  endNum: number;
  exhaustEndNum?: number;
  startState: AirState;
  flow2State?: AirState;
  endState: AirState;
  exhaustEndState?: AirState;
  Q: number | null;       // kW (total heat)
  Q_sens?: number | null; // kW (sensible heat)
  SHR?: number | null;    // Sensible Heat Ratio (Q_sens / Q)
  W: number | null;       // kg/h
  exhaustCondensateW?: number | null; // kg/h condensate on exhaust side of recuperator
  frostRisk?: 'none' | 'wall' | 'freeze';
  epsilon: number | null; // kJ/kg
  coilTemp?: number;      // °C
  error?: string;
  warnings: string[];
}

export interface ToleranceZone {
  enabled: boolean;
  label: string;
  tMin: number;
  tMax: number;
  phiMin: number;
  phiMax: number;
}

export interface ChartSettings {
  cityId?: string;        // ID города из RUSSIAN_CITIES или 'custom'
  customCityName?: string;
  pressure: number;       // Pa (default 101325)
  cpDry: number;          // kJ/(kg·K) (default 1.006)
  includeCondensateEnthalpy?: boolean;
  projection: ChartProjection;
  showPointNumbers: boolean;
  showWetBulbLines: boolean;
  darkMode: boolean;
  dMin: number;
  dMax: number;
  tMin: number;
  tMax: number;
  toleranceZone?: ToleranceZone;
}

export const DEFAULT_TOLERANCE_ZONE: ToleranceZone = {
  enabled: false,
  label: 'Зона комфорта (ГОСТ 30494)',
  tMin: 20,
  tMax: 24,
  phiMin: 30,
  phiMax: 60,
};

export const DEFAULT_SETTINGS: ChartSettings = {
  cityId: 'moscow',
  customCityName: '',
  pressure: 101325,
  cpDry: 1.006,
  includeCondensateEnthalpy: false,
  projection: 'ramzin',
  showPointNumbers: true,
  showWetBulbLines: false,
  darkMode: false,
  dMin: 0,
  dMax: 28,
  tMin: -30,
  tMax: 60,
  toleranceZone: DEFAULT_TOLERANCE_ZONE,
};

export const PROCESS_META: Record<
  ProcessType,
  {
    label: string;
    shortLabel: string;
    defaultColor: string;
    description: string;
  }
> = {
  heating: {
    label: 'Нагрев',
    shortLabel: 'Нагрев',
    defaultColor: '#e53935',
    description: 'Увеличение температуры при постоянном влагосодержании (d = const).',
  },
  cooling: {
    label: 'Охлаждение',
    shortLabel: 'Охлаждение',
    defaultColor: '#1e88e5',
    description:
      'Снижение температуры в поверхностном воздухоохладителе с учётом температуры его поверхности tх (сухое охлаждение или охлаждение с осушением).',
  },
  mixing: {
    label: 'Смешение',
    shortLabel: 'Смешение',
    defaultColor: '#8e24aa',
    description: 'Адиабатное смешение двух потоков воздуха по балансу массы, влаги и энтальпии.',
  },
  recuperation: {
    label: 'Рекуперация',
    shortLabel: 'Рекуп.',
    defaultColor: '#0d9488',
    description:
      'Утилизация тепла и влаги между притоком и вытяжкой (η_t, η_d) с расчётом экономии Q и проверкой на обмерзание.',
  },
  angular: {
    label: 'Угловой коэффициент',
    shortLabel: 'Луч ε',
    defaultColor: '#f59e0b',
    description:
      'Процесс с заданными тепло- и влаговыделениями (Q, W), направление луча ε = 3600·Q / W.',
  },
  steam: {
    label: 'Увлажнение паром',
    shortLabel: 'Пар',
    defaultColor: '#10b981',
    description:
      'Изотермическое увлажнение насыщенным водяным паром (незначительный рост температуры за счёт энтальпии пара).',
  },
  adiabatic_humidification: {
    label: 'Адиабатное увлажнение',
    shortLabel: 'Адиаб. увл.',
    defaultColor: '#0284c7',
    description:
      'Испарительное охлаждение и увлажнение в оросительной камере или сотовом увлажнителе (tвт ≈ const, I ≈ const).',
  },
  adiabatic_dehumidification: {
    label: 'Адиабатное осушение',
    shortLabel: 'Адиаб. осуш.',
    defaultColor: '#b45309',
    description:
      'Адсорбционное осушение с ростом температуры воздуха при почти постоянной энтальпии (tвт ≈ const).',
  },
  custom: {
    label: 'Пользовательский',
    shortLabel: 'Польз.',
    defaultColor: '#475569',
    description: 'Произвольный процесс между двумя заданными состояниями воздуха.',
  },
};
