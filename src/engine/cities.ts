export interface CityClimate {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  altitude: number; // м над уровнем моря
  /** Параметры Б холодного периода (СП 131.13330.2020, табл. 3.1: пятидневка об. 0.92 + ср. φ холодн. мес.) */
  winterB: { t: number; phi: number };
  /** Параметры Б тёплого периода (СП 131.13330.2020, табл. 4.1: темп. об. 0.98 + φ в 15 ч тёпл. мес.) */
  summerB: { t: number; phi: number };
}

/**
 * Справочная база крупных городов РФ по СП 131.13330.2020 («Строительная климатология»).
 * При прохождении экспертизы проверяйте значения по актуальной редакции СП.
 */
export const RUSSIAN_CITIES: CityClimate[] = [
  { id: 'moscow', name: 'Москва', region: 'Москва', lat: 55.7558, lon: 37.6173, altitude: 156, winterB: { t: -26, phi: 84 }, summerB: { t: 26, phi: 57 } },
  { id: 'spb', name: 'Санкт-Петербург', region: 'Санкт-Петербург', lat: 59.9343, lon: 30.3351, altitude: 12, winterB: { t: -24, phi: 86 }, summerB: { t: 25, phi: 59 } },
  { id: 'kirov', name: 'Киров', region: 'Кировская обл.', lat: 58.6036, lon: 49.668, altitude: 158, winterB: { t: -32, phi: 85 }, summerB: { t: 25, phi: 55 } },
  { id: 'arkhangelsk', name: 'Архангельск', region: 'Архангельская обл.', lat: 64.5401, lon: 40.5433, altitude: 13, winterB: { t: -31, phi: 86 }, summerB: { t: 23, phi: 61 } },
  { id: 'astrakhan', name: 'Астрахань', region: 'Астраханская обл.', lat: 46.3497, lon: 48.0408, altitude: -20, winterB: { t: -20, phi: 83 }, summerB: { t: 34, phi: 37 } },
  { id: 'barnaul', name: 'Барнаул', region: 'Алтайский край', lat: 53.3548, lon: 83.7698, altitude: 184, winterB: { t: -38, phi: 78 }, summerB: { t: 29, phi: 51 } },
  { id: 'belgorod', name: 'Белгород', region: 'Белгородская обл.', lat: 50.5954, lon: 36.5873, altitude: 130, winterB: { t: -23, phi: 84 }, summerB: { t: 28, phi: 48 } },
  { id: 'vladivostok', name: 'Владивосток', region: 'Приморский край', lat: 43.1155, lon: 131.8855, altitude: 138, winterB: { t: -22, phi: 63 }, summerB: { t: 25, phi: 79 } },
  { id: 'volgograd', name: 'Волгоград', region: 'Волгоградская обл.', lat: 48.708, lon: 44.5133, altitude: 80, winterB: { t: -23, phi: 84 }, summerB: { t: 33, phi: 37 } },
  { id: 'voronezh', name: 'Воронеж', region: 'Воронежская обл.', lat: 51.672, lon: 39.1843, altitude: 149, winterB: { t: -24, phi: 84 }, summerB: { t: 29, phi: 47 } },
  { id: 'ekaterinburg', name: 'Екатеринбург', region: 'Свердловская обл.', lat: 56.8389, lon: 60.6057, altitude: 270, winterB: { t: -35, phi: 79 }, summerB: { t: 28, phi: 47 } },
  { id: 'izhevsk', name: 'Ижевск', region: 'Удмуртия', lat: 56.8519, lon: 53.2045, altitude: 145, winterB: { t: -33, phi: 83 }, summerB: { t: 27, phi: 52 } },
  { id: 'irkutsk', name: 'Иркутск', region: 'Иркутская обл.', lat: 52.2869, lon: 104.305, altitude: 467, winterB: { t: -36, phi: 82 }, summerB: { t: 27, phi: 52 } },
  { id: 'kazan', name: 'Казань', region: 'Татарстан', lat: 55.7961, lon: 49.1064, altitude: 116, winterB: { t: -31, phi: 84 }, summerB: { t: 27, phi: 53 } },
  { id: 'kaliningrad', name: 'Калининград', region: 'Калининградская обл.', lat: 54.7104, lon: 20.4522, altitude: 21, winterB: { t: -18, phi: 86 }, summerB: { t: 25, phi: 63 } },
  { id: 'kemerovo', name: 'Кемерово', region: 'Кемеровская обл.', lat: 55.3547, lon: 86.0873, altitude: 148, winterB: { t: -39, phi: 80 }, summerB: { t: 28, phi: 54 } },
  { id: 'krasnodar', name: 'Краснодар', region: 'Краснодарский край', lat: 45.0355, lon: 38.9753, altitude: 29, winterB: { t: -18, phi: 82 }, summerB: { t: 33, phi: 51 } },
  { id: 'krasnoyarsk', name: 'Красноярск', region: 'Красноярский край', lat: 56.0153, lon: 92.8932, altitude: 276, winterB: { t: -37, phi: 76 }, summerB: { t: 28, phi: 51 } },
  { id: 'lipetsk', name: 'Липецк', region: 'Липецкая обл.', lat: 52.6088, lon: 39.5992, altitude: 160, winterB: { t: -25, phi: 84 }, summerB: { t: 28, phi: 49 } },
  { id: 'makhachkala', name: 'Махачкала', region: 'Дагестан', lat: 42.9849, lon: 47.5047, altitude: 14, winterB: { t: -11, phi: 82 }, summerB: { t: 31, phi: 59 } },
  { id: 'murmansk', name: 'Мурманск', region: 'Мурманская обл.', lat: 68.9585, lon: 33.0827, altitude: 51, winterB: { t: -27, phi: 84 }, summerB: { t: 21, phi: 64 } },
  { id: 'nab_chelny', name: 'Набережные Челны', region: 'Татарстан', lat: 55.7436, lon: 52.3958, altitude: 100, winterB: { t: -32, phi: 83 }, summerB: { t: 28, phi: 51 } },
  { id: 'nnovgorod', name: 'Нижний Новгород', region: 'Нижегородская обл.', lat: 56.3269, lon: 44.0059, altitude: 157, winterB: { t: -27, phi: 84 }, summerB: { t: 27, phi: 53 } },
  { id: 'novokuznetsk', name: 'Новокузнецк', region: 'Кемеровская обл.', lat: 53.7596, lon: 87.1216, altitude: 205, winterB: { t: -38, phi: 79 }, summerB: { t: 28, phi: 53 } },
  { id: 'novosibirsk', name: 'Новосибирск', region: 'Новосибирская обл.', lat: 55.0084, lon: 82.9357, altitude: 177, winterB: { t: -39, phi: 80 }, summerB: { t: 28, phi: 50 } },
  { id: 'omsk', name: 'Омск', region: 'Омская обл.', lat: 54.9885, lon: 73.3242, altitude: 120, winterB: { t: -37, phi: 79 }, summerB: { t: 29, phi: 49 } },
  { id: 'orenburg', name: 'Оренбург', region: 'Оренбургская обл.', lat: 51.7682, lon: 55.0969, altitude: 117, winterB: { t: -31, phi: 81 }, summerB: { t: 32, phi: 38 } },
  { id: 'penza', name: 'Пенза', region: 'Пензенская обл.', lat: 53.1959, lon: 45.0183, altitude: 174, winterB: { t: -28, phi: 84 }, summerB: { t: 28, phi: 48 } },
  { id: 'perm', name: 'Пермь', region: 'Пермский край', lat: 58.0105, lon: 56.2502, altitude: 171, winterB: { t: -35, phi: 82 }, summerB: { t: 27, phi: 52 } },
  { id: 'rostov', name: 'Ростов-на-Дону', region: 'Ростовская обл.', lat: 47.2357, lon: 39.7015, altitude: 77, winterB: { t: -18, phi: 83 }, summerB: { t: 32, phi: 40 } },
  { id: 'ryazan', name: 'Рязань', region: 'Рязанская обл.', lat: 54.6292, lon: 39.7364, altitude: 130, winterB: { t: -26, phi: 84 }, summerB: { t: 27, phi: 53 } },
  { id: 'samara', name: 'Самара', region: 'Самарская обл.', lat: 53.1959, lon: 50.1002, altitude: 137, winterB: { t: -27, phi: 83 }, summerB: { t: 30, phi: 43 } },
  { id: 'saratov', name: 'Саратов', region: 'Саратовская обл.', lat: 51.5336, lon: 46.0343, altitude: 156, winterB: { t: -26, phi: 84 }, summerB: { t: 31, phi: 42 } },
  { id: 'sochi', name: 'Сочи', region: 'Краснодарский край', lat: 43.5855, lon: 39.7231, altitude: 57, winterB: { t: -3, phi: 74 }, summerB: { t: 29, phi: 72 } },
  { id: 'surgut', name: 'Сургут', region: 'ХМАО — Югра', lat: 61.254, lon: 73.3962, altitude: 43, winterB: { t: -43, phi: 80 }, summerB: { t: 26, phi: 55 } },
  { id: 'syktyvkar', name: 'Сыктывкар', region: 'Республика Коми', lat: 61.6688, lon: 50.8365, altitude: 119, winterB: { t: -36, phi: 84 }, summerB: { t: 25, phi: 54 } },
  { id: 'tolyatti', name: 'Тольятти', region: 'Самарская обл.', lat: 53.5078, lon: 49.4204, altitude: 90, winterB: { t: -28, phi: 83 }, summerB: { t: 29, phi: 45 } },
  { id: 'tomsk', name: 'Томск', region: 'Томская обл.', lat: 56.4977, lon: 84.9744, altitude: 141, winterB: { t: -40, phi: 80 }, summerB: { t: 27, phi: 55 } },
  { id: 'tula', name: 'Тула', region: 'Тульская обл.', lat: 54.1931, lon: 37.6173, altitude: 170, winterB: { t: -26, phi: 84 }, summerB: { t: 27, phi: 54 } },
  { id: 'tyumen', name: 'Тюмень', region: 'Тюменская обл.', lat: 57.1522, lon: 65.5272, altitude: 102, winterB: { t: -37, phi: 79 }, summerB: { t: 28, phi: 52 } },
  { id: 'ulyanovsk', name: 'Ульяновск', region: 'Ульяновская обл.', lat: 54.3142, lon: 48.4031, altitude: 140, winterB: { t: -30, phi: 84 }, summerB: { t: 28, phi: 49 } },
  { id: 'ufa', name: 'Уфа', region: 'Башкортостан', lat: 54.7388, lon: 55.9721, altitude: 158, winterB: { t: -33, phi: 81 }, summerB: { t: 29, phi: 47 } },
  { id: 'khabarovsk', name: 'Хабаровск', region: 'Хабаровский край', lat: 48.4827, lon: 135.0838, altitude: 72, winterB: { t: -31, phi: 75 }, summerB: { t: 28, phi: 65 } },
  { id: 'chelyabinsk', name: 'Челябинск', region: 'Челябинская обл.', lat: 55.1644, lon: 61.4368, altitude: 228, winterB: { t: -34, phi: 79 }, summerB: { t: 29, phi: 46 } },
  { id: 'yakutsk', name: 'Якутск', region: 'Республика Саха', lat: 62.0355, lon: 129.6755, altitude: 101, winterB: { t: -52, phi: 75 }, summerB: { t: 29, phi: 43 } },
  { id: 'yaroslavl', name: 'Ярославль', region: 'Ярославская обл.', lat: 57.6261, lon: 39.8845, altitude: 100, winterB: { t: -29, phi: 85 }, summerB: { t: 26, phi: 56 } },
];

export function findCityById(cityId?: string | null): CityClimate | null {
  if (!cityId) return null;
  return RUSSIAN_CITIES.find((c) => c.id === cityId) ?? null;
}
