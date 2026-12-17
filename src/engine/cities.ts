export interface CityClimate {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  /** Среднее барометрическое давление, гПа (СП 131.13330.2025, табл. 6.1) */
  pressureHpa: number;
  /**
   * Параметры Б холодного периода (СП 131.13330.2025, табл. 5.1 и 16.1):
   * t — температура наиболее холодной пятидневки обеспеченностью 0,92;
   * phi — средняя месячная относительная влажность в 15 ч наиболее холодного месяца, %.
   */
  winterB: { t: number; phi: number };
  /**
   * Параметры Б тёплого периода (СП 131.13330.2025, табл. 6.1, 16.1 и 16.2):
   * t — температура воздуха обеспеченностью 0,98;
   * phi15 — средняя месячная относительная влажность в 15 ч наиболее тёплого месяца, %;
   * enthalpy / d — расчётные энтальпия I_0,98 (кДж/кг) и влагосодержание d_0,98 (г/кг) из табл. 16.2 (при наличии).
   */
  summerB: { t: number; phi15: number; enthalpy?: number; d?: number };
}

/**
 * Официальная справочная база из 81 метеостанции РФ по СП 131.13330.2025
 * «СНиП 23-01-99* Строительная климатология» (утв. приказом Минстроя России
 * от 08.08.2025 № 470/пр, дата введения 09.09.2025): таблицы 5.1, 6.1, 16.1, 16.2.
 */
export const RUSSIAN_CITIES: CityClimate[] = [
  { id: 'moscow', name: 'Москва', region: 'Москва', lat: 55.7558, lon: 37.6173, pressureHpa: 997, winterB: { t: -23, phi: 76 }, summerB: { t: 26, phi15: 55, enthalpy: 57.8, d: 12.2 } },
  { id: 'spb', name: 'Санкт-Петербург', region: 'Санкт-Петербург', lat: 59.9343, lon: 30.3351, pressureHpa: 1013, winterB: { t: -23, phi: 81 }, summerB: { t: 24, phi15: 57, enthalpy: 56.5, d: 12.8 } },
  { id: 'kirov', name: 'Киров', region: 'Кировская обл.', lat: 58.6036, lon: 49.668, pressureHpa: 995, winterB: { t: -31, phi: 83 }, summerB: { t: 25, phi15: 56 } },
  { id: 'abakan', name: 'Абакан', region: 'Хакасия', lat: 53.7224, lon: 91.4438, pressureHpa: 989, winterB: { t: -36, phi: 73 }, summerB: { t: 27, phi15: 46 } },
  { id: 'anadyr', name: 'Анадырь', region: 'Чукотский АО', lat: 64.7337, lon: 177.5089, pressureHpa: 1005, winterB: { t: -38, phi: 80 }, summerB: { t: 16, phi15: 73 } },
  { id: 'arkhangelsk', name: 'Архангельск', region: 'Архангельская обл.', lat: 64.5401, lon: 40.5433, pressureHpa: 1011, winterB: { t: -33, phi: 82 }, summerB: { t: 23, phi15: 59 } },
  { id: 'astrakhan', name: 'Астрахань', region: 'Астраханская обл.', lat: 46.3497, lon: 48.0408, pressureHpa: 1021, winterB: { t: -19, phi: 69 }, summerB: { t: 33, phi15: 34, enthalpy: 63.6, d: 11.7 } },
  { id: 'barnaul', name: 'Барнаул', region: 'Алтайский край', lat: 53.3548, lon: 83.7698, pressureHpa: 998, winterB: { t: -34, phi: 70 }, summerB: { t: 27, phi15: 49 } },
  { id: 'belgorod', name: 'Белгород', region: 'Белгородская обл.', lat: 50.5954, lon: 36.5873, pressureHpa: 991, winterB: { t: -22, phi: 83 }, summerB: { t: 28, phi15: 51 } },
  { id: 'blagoveshchensk', name: 'Благовещенск', region: 'Амурская обл.', lat: 50.2907, lon: 127.5272, pressureHpa: 997, winterB: { t: -32, phi: 61 }, summerB: { t: 28, phi15: 59, enthalpy: 64.1, d: 13.9 } },
  { id: 'bryansk', name: 'Брянск', region: 'Брянская обл.', lat: 53.2436, lon: 34.3634, pressureHpa: 990, winterB: { t: -22, phi: 78 }, summerB: { t: 26, phi15: 55 } },
  { id: 'veliky_novgorod', name: 'Великий Новгород', region: 'Новгородская обл.', lat: 58.5218, lon: 31.2755, pressureHpa: 1011, winterB: { t: -27, phi: 80 }, summerB: { t: 24, phi15: 59 } },
  { id: 'vladivostok', name: 'Владивосток', region: 'Приморский край', lat: 43.1155, lon: 131.8855, pressureHpa: 993, winterB: { t: -22, phi: 52 }, summerB: { t: 23, phi15: 78, enthalpy: 62.1, d: 15.2 } },
  { id: 'vladikavkaz', name: 'Владикавказ', region: 'Северная Осетия', lat: 43.0212, lon: 44.6819, pressureHpa: 936, winterB: { t: -15, phi: 70 }, summerB: { t: 27, phi15: 56, enthalpy: 61.8, d: 13.1 } },
  { id: 'vladimir', name: 'Владимир', region: 'Владимирская обл.', lat: 56.1291, lon: 40.4066, pressureHpa: 995, winterB: { t: -28, phi: 82 }, summerB: { t: 26, phi15: 57 } },
  { id: 'volgograd', name: 'Волгоград', region: 'Волгоградская обл.', lat: 48.708, lon: 44.5133, pressureHpa: 1004, winterB: { t: -21, phi: 77 }, summerB: { t: 31, phi15: 33, enthalpy: 56.2, d: 9.4 } },
  { id: 'vologda', name: 'Вологда', region: 'Вологодская обл.', lat: 59.2205, lon: 39.8915, pressureHpa: 999, winterB: { t: -32, phi: 80 }, summerB: { t: 24, phi15: 56 } },
  { id: 'voronezh', name: 'Воронеж', region: 'Воронежская обл.', lat: 51.672, lon: 39.1843, pressureHpa: 999, winterB: { t: -23, phi: 78 }, summerB: { t: 28, phi15: 51, enthalpy: 58.0, d: 11.4 } },
  { id: 'grozny', name: 'Грозный', region: 'Чеченская Республика', lat: 43.3189, lon: 45.6981, pressureHpa: 996, winterB: { t: -17, phi: 79 }, summerB: { t: 31, phi15: 44, enthalpy: 65.1, d: 13.1 } },
  { id: 'ekaterinburg', name: 'Екатеринбург', region: 'Свердловская обл.', lat: 56.8389, lon: 60.6057, pressureHpa: 982, winterB: { t: -30, phi: 72 }, summerB: { t: 26, phi15: 50, enthalpy: 53.5, d: 10.1 } },
  { id: 'ivanovo', name: 'Иваново', region: 'Ивановская обл.', lat: 57.0004, lon: 40.9739, pressureHpa: 1000, winterB: { t: -28, phi: 83 }, summerB: { t: 25, phi15: 56 } },
  { id: 'izhevsk', name: 'Ижевск', region: 'Удмуртия', lat: 56.8519, lon: 53.2045, pressureHpa: 997, winterB: { t: -30, phi: 77 }, summerB: { t: 26, phi15: 51 } },
  { id: 'irkutsk', name: 'Иркутск', region: 'Иркутская обл.', lat: 52.2869, lon: 104.305, pressureHpa: 963, winterB: { t: -33, phi: 74 }, summerB: { t: 25, phi15: 56, enthalpy: 53.9, d: 10.9 } },
  { id: 'yoshkar_ola', name: 'Йошкар-Ола', region: 'Марий Эл', lat: 56.6344, lon: 47.8999, pressureHpa: 1003, winterB: { t: -30, phi: 78 }, summerB: { t: 27, phi15: 53 } },
  { id: 'kazan', name: 'Казань', region: 'Татарстан', lat: 55.7961, lon: 49.1064, pressureHpa: 1002, winterB: { t: -28, phi: 77 }, summerB: { t: 27, phi15: 50, enthalpy: 57.0, d: 11.5 } },
  { id: 'kaliningrad', name: 'Калининград', region: 'Калининградская обл.', lat: 54.7104, lon: 20.4522, pressureHpa: 1013, winterB: { t: -18, phi: 80 }, summerB: { t: 25, phi15: 58, enthalpy: 55.0, d: 11.7 } },
  { id: 'kaluga', name: 'Калуга', region: 'Калужская обл.', lat: 54.5138, lon: 36.2612, pressureHpa: 991, winterB: { t: -24, phi: 81 }, summerB: { t: 25, phi15: 58 } },
  { id: 'kemerovo', name: 'Кемерово', region: 'Кемеровская обл.', lat: 55.3547, lon: 86.0873, pressureHpa: 1001, winterB: { t: -37, phi: 71 }, summerB: { t: 26, phi15: 52 } },
  { id: 'kostroma', name: 'Кострома', region: 'Костромская обл.', lat: 57.7679, lon: 40.9269, pressureHpa: 999, winterB: { t: -29, phi: 80 }, summerB: { t: 25, phi15: 57 } },
  { id: 'krasnodar', name: 'Краснодар', region: 'Краснодарский край', lat: 45.0355, lon: 38.9753, pressureHpa: 1013, winterB: { t: -15, phi: 71 }, summerB: { t: 31, phi15: 43, enthalpy: 64.6, d: 12.6 } },
  { id: 'krasnoyarsk', name: 'Красноярск', region: 'Красноярский край', lat: 56.0153, lon: 92.8932, pressureHpa: 985, winterB: { t: -37, phi: 70 }, summerB: { t: 25, phi15: 54, enthalpy: 54.7, d: 11.3 } },
  { id: 'kurgan', name: 'Курган', region: 'Курганская обл.', lat: 55.441, lon: 65.3411, pressureHpa: 1008, winterB: { t: -33, phi: 75 }, summerB: { t: 28, phi15: 48 } },
  { id: 'kursk', name: 'Курск', region: 'Курская обл.', lat: 51.7304, lon: 36.1926, pressureHpa: 987, winterB: { t: -22, phi: 78 }, summerB: { t: 27, phi15: 50 } },
  { id: 'kyzyl', name: 'Кызыл', region: 'Тыва', lat: 51.7191, lon: 94.4378, pressureHpa: 947, winterB: { t: -40, phi: 73 }, summerB: { t: 28, phi15: 37 } },
  { id: 'lipetsk', name: 'Липецк', region: 'Липецкая обл.', lat: 52.6088, lon: 39.5992, pressureHpa: 995, winterB: { t: -25, phi: 83 }, summerB: { t: 27, phi15: 51 } },
  { id: 'magadan', name: 'Магадан', region: 'Магаданская обл.', lat: 59.5682, lon: 150.8085, pressureHpa: 996, winterB: { t: -27, phi: 59 }, summerB: { t: 15, phi15: 76 } },
  { id: 'makhachkala', name: 'Махачкала', region: 'Дагестан', lat: 42.9849, lon: 47.5047, pressureHpa: 1018, winterB: { t: -16, phi: 75 }, summerB: { t: 29, phi15: 61 } },
  { id: 'mineralnye_vody', name: 'Минеральные Воды', region: 'Ставропольский край', lat: 44.2102, lon: 43.1354, pressureHpa: 980, winterB: { t: -18, phi: 74 }, summerB: { t: 31, phi15: 41, enthalpy: 62.1, d: 11.9 } },
  { id: 'murmansk', name: 'Мурманск', region: 'Мурманская обл.', lat: 68.9585, lon: 33.0827, pressureHpa: 1004, winterB: { t: -28, phi: 83 }, summerB: { t: 20, phi15: 62 } },
  { id: 'nnovgorod', name: 'Нижний Новгород', region: 'Нижегородская обл.', lat: 56.3269, lon: 44.0059, pressureHpa: 997, winterB: { t: -26, phi: 78 }, summerB: { t: 26, phi15: 53, enthalpy: 57.0, d: 11.9 } },
  { id: 'novosibirsk', name: 'Новосибирск', region: 'Новосибирская обл.', lat: 55.0084, lon: 82.9357, pressureHpa: 1003, winterB: { t: -36, phi: 73 }, summerB: { t: 26, phi15: 51, enthalpy: 54.6, d: 10.9 } },
  { id: 'norilsk', name: 'Норильск', region: 'Красноярский край', lat: 69.3558, lon: 88.1893, pressureHpa: 1005, winterB: { t: -46, phi: 77 }, summerB: { t: 21, phi15: 57 } },
  { id: 'omsk', name: 'Омск', region: 'Омская обл.', lat: 54.9885, lon: 73.3242, pressureHpa: 1003, winterB: { t: -34, phi: 74 }, summerB: { t: 27, phi15: 49, enthalpy: 54.3, d: 10.7 } },
  { id: 'orenburg', name: 'Оренбург', region: 'Оренбургская обл.', lat: 51.7682, lon: 55.0969, pressureHpa: 1004, winterB: { t: -29, phi: 75 }, summerB: { t: 31, phi15: 38, enthalpy: 56.1, d: 9.6 } },
  { id: 'penza', name: 'Пенза', region: 'Пензенская обл.', lat: 53.1959, lon: 45.0183, pressureHpa: 996, winterB: { t: -26, phi: 76 }, summerB: { t: 28, phi15: 48 } },
  { id: 'perm', name: 'Пермь', region: 'Пермский край', lat: 58.0105, lon: 56.2502, pressureHpa: 995, winterB: { t: -32, phi: 77 }, summerB: { t: 26, phi15: 54, enthalpy: 54.8, d: 11.2 } },
  { id: 'petrozavodsk', name: 'Петрозаводск', region: 'Карелия', lat: 61.785, lon: 34.3469, pressureHpa: 999, winterB: { t: -29, phi: 83 }, summerB: { t: 22, phi15: 62 } },
  { id: 'petropavlovsk_kamchatsky', name: 'Петропавловск-Камчатский', region: 'Камчатский край', lat: 53.0245, lon: 158.6435, pressureHpa: 1000, winterB: { t: -16, phi: 64 }, summerB: { t: 19, phi15: 73, enthalpy: 41.2, d: 9.0 } },
  { id: 'pskov', name: 'Псков', region: 'Псковская обл.', lat: 57.8193, lon: 28.3318, pressureHpa: 1009, winterB: { t: -24, phi: 81 }, summerB: { t: 25, phi15: 56 } },
  { id: 'rostov', name: 'Ростов-на-Дону', region: 'Ростовская обл.', lat: 47.2357, lon: 39.7015, pressureHpa: 1008, winterB: { t: -18, phi: 75 }, summerB: { t: 30, phi15: 41, enthalpy: 60.6, d: 11.5 } },
  { id: 'ryazan', name: 'Рязань', region: 'Рязанская обл.', lat: 54.6292, lon: 39.7364, pressureHpa: 997, winterB: { t: -24, phi: 77 }, summerB: { t: 26, phi15: 52 } },
  { id: 'salekhard', name: 'Салехард', region: 'ЯНАО', lat: 66.5299, lon: 66.6145, pressureHpa: 1010, winterB: { t: -42, phi: 79 }, summerB: { t: 21, phi15: 59 } },
  { id: 'samara', name: 'Самара', region: 'Самарская обл.', lat: 53.1959, lon: 50.1002, pressureHpa: 1001, winterB: { t: -27, phi: 80 }, summerB: { t: 31, phi15: 48 } },
  { id: 'saransk', name: 'Саранск', region: 'Мордовия', lat: 54.1874, lon: 45.1839, pressureHpa: 993, winterB: { t: -27, phi: 81 }, summerB: { t: 27, phi15: 53 } },
  { id: 'saratov', name: 'Саратов', region: 'Саратовская обл.', lat: 51.5336, lon: 46.0343, pressureHpa: 1001, winterB: { t: -23, phi: 77 }, summerB: { t: 29, phi15: 38, enthalpy: 56.6, d: 10.4 } },
  { id: 'sevastopol', name: 'Севастополь', region: 'Севастополь', lat: 44.6167, lon: 33.5254, pressureHpa: 1015, winterB: { t: -7, phi: 73 }, summerB: { t: 31, phi15: 61, enthalpy: 67.3, d: 15.5 } },
  { id: 'simferopol', name: 'Симферополь', region: 'Крым', lat: 44.9521, lon: 34.1024, pressureHpa: 994, winterB: { t: -13, phi: 74 }, summerB: { t: 29, phi15: 42, enthalpy: 56.3, d: 11.0 } },
  { id: 'smolensk', name: 'Смоленск', region: 'Смоленская обл.', lat: 54.7826, lon: 32.0453, pressureHpa: 987, winterB: { t: -23, phi: 79 }, summerB: { t: 24, phi15: 58 } },
  { id: 'sochi', name: 'Сочи', region: 'Краснодарский край', lat: 43.5855, lon: 39.7231, pressureHpa: 1009, winterB: { t: -2, phi: 69 }, summerB: { t: 28, phi15: 67, enthalpy: 73.8, d: 17.6 } },
  { id: 'stavropol', name: 'Ставрополь', region: 'Ставропольский край', lat: 45.0445, lon: 41.969, pressureHpa: 963, winterB: { t: -18, phi: 78 }, summerB: { t: 31, phi15: 41, enthalpy: 58.8, d: 11.1 } },
  { id: 'surgut', name: 'Сургут', region: 'ХМАО — Югра', lat: 61.254, lon: 73.3962, pressureHpa: 1005, winterB: { t: -42, phi: 78 }, summerB: { t: 26, phi15: 59 } },
  { id: 'syktyvkar', name: 'Сыктывкар', region: 'Коми', lat: 61.6688, lon: 50.8365, pressureHpa: 999, winterB: { t: -35, phi: 80 }, summerB: { t: 24, phi15: 55 } },
  { id: 'tambov', name: 'Тамбов', region: 'Тамбовская обл.', lat: 52.7212, lon: 41.4523, pressureHpa: 999, winterB: { t: -25, phi: 79 }, summerB: { t: 28, phi15: 51 } },
  { id: 'tver', name: 'Тверь', region: 'Тверская обл.', lat: 56.8587, lon: 35.9176, pressureHpa: 997, winterB: { t: -26, phi: 82 }, summerB: { t: 25, phi15: 56 } },
  { id: 'tomsk', name: 'Томск', region: 'Томская обл.', lat: 56.4977, lon: 84.9744, pressureHpa: 1001, winterB: { t: -37, phi: 74 }, summerB: { t: 25, phi15: 55 } },
  { id: 'tula', name: 'Тула', region: 'Тульская обл.', lat: 54.1931, lon: 37.6173, pressureHpa: 993, winterB: { t: -24, phi: 80 }, summerB: { t: 26, phi15: 55 } },
  { id: 'tyumen', name: 'Тюмень', region: 'Тюменская обл.', lat: 57.1522, lon: 65.5272, pressureHpa: 1004, winterB: { t: -33, phi: 74 }, summerB: { t: 26, phi15: 53, enthalpy: 55.1, d: 11.2 } },
  { id: 'ulan_ude', name: 'Улан-Удэ', region: 'Бурятия', lat: 51.8348, lon: 107.5845, pressureHpa: 957, winterB: { t: -34, phi: 69 }, summerB: { t: 27, phi15: 46 } },
  { id: 'ulyanovsk', name: 'Ульяновск', region: 'Ульяновская обл.', lat: 54.3142, lon: 48.4031, pressureHpa: 1001, winterB: { t: -29, phi: 81 }, summerB: { t: 28, phi15: 50 } },
  { id: 'ufa', name: 'Уфа', region: 'Башкортостан', lat: 54.7388, lon: 55.9721, pressureHpa: 1005, winterB: { t: -31, phi: 75 }, summerB: { t: 28, phi15: 50, enthalpy: 56.9, d: 11.2 } },
  { id: 'feodosiya', name: 'Феодосия', region: 'Крым', lat: 45.0319, lon: 35.3824, pressureHpa: 1013, winterB: { t: -11, phi: 74 }, summerB: { t: 29, phi15: 53, enthalpy: 65.9, d: 14.0 } },
  { id: 'khabarovsk', name: 'Хабаровск', region: 'Хабаровский край', lat: 48.4827, lon: 135.0838, pressureHpa: 1002, winterB: { t: -29, phi: 64 }, summerB: { t: 27, phi15: 62, enthalpy: 64.0, d: 14.5 } },
  { id: 'khanty_mansiysk', name: 'Ханты-Мансийск', region: 'ХМАО — Югра', lat: 61.0032, lon: 69.0189, pressureHpa: 1009, winterB: { t: -40, phi: 79 }, summerB: { t: 24, phi15: 57 } },
  { id: 'cheboksary', name: 'Чебоксары', region: 'Чувашия', lat: 56.1463, lon: 47.2511, pressureHpa: 996, winterB: { t: -29, phi: 82 }, summerB: { t: 26, phi15: 54 } },
  { id: 'chelyabinsk', name: 'Челябинск', region: 'Челябинская обл.', lat: 55.1644, lon: 61.4368, pressureHpa: 989, winterB: { t: -31, phi: 73 }, summerB: { t: 27, phi15: 54, enthalpy: 52.5, d: 10.1 } },
  { id: 'chita', name: 'Чита', region: 'Забайкальский край', lat: 52.0515, lon: 113.4712, pressureHpa: 936, winterB: { t: -36, phi: 67 }, summerB: { t: 26, phi15: 47 } },
  { id: 'elista', name: 'Элиста', region: 'Калмыкия', lat: 46.3078, lon: 44.2558, pressureHpa: 998, winterB: { t: -21, phi: 82 }, summerB: { t: 32, phi15: 32, enthalpy: 61.9, d: 11.3 } },
  { id: 'yuzhno_sakhalinsk', name: 'Южно-Сахалинск', region: 'Сахалинская обл.', lat: 46.9591, lon: 142.738, pressureHpa: 1009, winterB: { t: -21, phi: 69 }, summerB: { t: 23, phi15: 71, enthalpy: 56.0, d: 13.0 } },
  { id: 'yakutsk', name: 'Якутск', region: 'Саха (Якутия)', lat: 62.0355, lon: 129.6755, pressureHpa: 1003, winterB: { t: -51, phi: 74 }, summerB: { t: 27, phi15: 44 } },
  { id: 'yalta', name: 'Ялта', region: 'Крым', lat: 44.4952, lon: 34.1663, pressureHpa: 1007, winterB: { t: -4, phi: 72 }, summerB: { t: 31, phi15: 56, enthalpy: 65.2, d: 14.2 } },
  { id: 'yaroslavl', name: 'Ярославль', region: 'Ярославская обл.', lat: 57.6261, lon: 39.8845, pressureHpa: 1002, winterB: { t: -29, phi: 82 }, summerB: { t: 25, phi15: 58 } },
];

export function findCityById(cityId?: string | null): CityClimate | null {
  if (!cityId) return null;
  return RUSSIAN_CITIES.find((c) => c.id === cityId) ?? null;
}
