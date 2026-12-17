import type { CityClimate } from '../engine/cities';

export interface LiveWeatherResult {
  cityName: string;
  t: number;          // °C
  phi: number;        // %
  pressurePa: number; // Pa (surface station pressure)
  observedAt: string;
}

/**
 * Получить текущую погоду (t, φ, Pб) через бесплатный Open-Meteo API (без API-ключа, с CORS).
 */
export async function fetchCurrentWeather(
  city: CityClimate | null,
  customCityName?: string
): Promise<LiveWeatherResult> {
  let lat: number;
  let lon: number;
  let resolvedName: string;

  if (city) {
    lat = city.lat;
    lon = city.lon;
    resolvedName = city.name;
  } else {
    const query = (customCityName ?? '').trim();
    if (!query) {
      throw new Error('Укажите название города в Настройках.');
    }
    const geoResp = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=ru&format=json`
    );
    if (!geoResp.ok) {
      throw new Error('Не удалось выполнить поиск города (Open-Meteo).');
    }
    const geoData = await geoResp.json();
    const hit = geoData?.results?.[0];
    if (!hit) {
      throw new Error(`Город «${query}» не найден.`);
    }
    lat = hit.latitude;
    lon = hit.longitude;
    resolvedName = hit.name;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,surface_pressure&timezone=auto`;

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error('Не удалось загрузить текущую погоду (Open-Meteo).');
  }
  const data = await resp.json();
  const cur = data?.current;
  if (
    !cur ||
    typeof cur.temperature_2m !== 'number' ||
    typeof cur.relative_humidity_2m !== 'number'
  ) {
    throw new Error('Неполный ответ от погодного сервиса.');
  }

  const pressurePa =
    typeof cur.surface_pressure === 'number'
      ? Math.round(cur.surface_pressure * 100)
      : 101325;

  return {
    cityName: resolvedName,
    t: Number(cur.temperature_2m.toFixed(1)),
    phi: Math.min(100, Math.max(1, Math.round(cur.relative_humidity_2m))),
    pressurePa,
    observedAt: typeof cur.time === 'string' ? cur.time : '',
  };
}
