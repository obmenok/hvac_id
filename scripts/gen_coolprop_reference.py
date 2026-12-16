#!/usr/bin/env python3
"""
Генерирует src/engine/fixtures/coolpropReference.ts — независимые эталонные значения для тестов движка.

Источники (CoolProp):
  * влажный воздух — HAPropsSI (ASHRAE RP-1485, реальный газ с коэффициентом усиления);
  * вода и пар      — PropsSI('Water'), IAPWS-95.

Запуск (нужен только для обновления фикстуры):
    pip install CoolProp
    python3 scripts/gen_coolprop_reference.py
"""
import json
from pathlib import Path

import CoolProp
from CoolProp.CoolProp import HAPropsSI, PropsSI

TEMPS = [-30, -10, 0, 10, 20, 30, 40, 50]
PHIS = [20, 50, 80, 100]
PRESSURES = [101325.0, 89875.0]  # уровень моря и ~1000 м

rows = []
for P in PRESSURES:
    h0 = HAPropsSI('H', 'T', 273.15, 'W', 0.0, 'P', P)  # отсчёт: сухой воздух 0 °C
    for t in TEMPS:
        for phi in PHIS:
            T = t + 273.15
            r = phi / 100.0
            W = HAPropsSI('W', 'T', T, 'R', r, 'P', P)
            vda = HAPropsSI('Vda', 'T', T, 'R', r, 'P', P)  # м³ на кг сухого воздуха
            rows.append({
                't': t, 'phi': phi, 'pressure': P,
                'd': round(W * 1000, 6),
                'H': round((HAPropsSI('H', 'T', T, 'R', r, 'P', P) - h0) / 1000, 5),
                'twb': round(HAPropsSI('B', 'T', T, 'R', r, 'P', P) - 273.15, 4),
                'tdp': round(HAPropsSI('D', 'T', T, 'R', r, 'P', P) - 273.15, 4),
                'rhoDa': round(1.0 / vda, 6),
                'rho': round((1.0 + W) / vda, 6),
            })

ps = [{'t': t, 'ps': round(PropsSI('P', 'T', t + 273.15, 'Q', 0.0, 'Water'), 3)}
      for t in [1, 10, 20, 30, 40, 60, 80, 95]]

hl0 = PropsSI('H', 'T', 273.16, 'Q', 0.0, 'Water')  # отсчёт: жидкая вода 0.01 °C
steam = [{'t': 100, 'h': round((PropsSI('H', 'P', 101325.0, 'Q', 1.0, 'Water') - hl0) / 1000, 2)}]
steam += [{'t': t, 'h': round((PropsSI('H', 'T', t + 273.15, 'P', 101325.0, 'Water') - hl0) / 1000, 2)}
          for t in [105, 110, 120, 150, 200]]

out = Path(__file__).resolve().parent.parent / 'src' / 'engine' / 'fixtures' / 'coolpropReference.ts'
out.write_text(
    f"""// АВТОГЕНЕРАЦИЯ: scripts/gen_coolprop_reference.py (CoolProp {CoolProp.__version__}). Не править вручную.

export interface HumidAirReference {{
  t: number; // °C
  phi: number; // %
  pressure: number; // Па
  d: number; // г/кг сухого воздуха
  H: number; // кДж/кг сухого воздуха (0 при t = 0 °C, d = 0)
  twb: number; // °C
  tdp: number; // °C
  rhoDa: number; // кг сухого воздуха на м³ смеси
  rho: number; // кг/м³ влажного воздуха
}}

export const HUMID_AIR_REFERENCE: HumidAirReference[] = {json.dumps(rows, ensure_ascii=False)};

/** Давление насыщения над водой по IAPWS-95, Па. */
export const WATER_SATURATION_REFERENCE: {{ t: number; ps: number }}[] = {json.dumps(ps)};

/** Энтальпия пара при 101325 Па по IAPWS-95, кДж/кг (отсчёт: жидкая вода при 0.01 °C). */
export const STEAM_ENTHALPY_REFERENCE: {{ t: number; h: number }}[] = {json.dumps(steam)};
""",
    encoding='utf-8',
)
print('rows', len(rows), '->', out)
