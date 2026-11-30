// Open-Meteo current conditions + quail scenting model.

export interface Conditions {
  temperature: number; // °F
  feelsLike: number; // °F
  humidity: number; // %
  dewPoint: number; // °F
  pressure: number; // inHg, sea-level adjusted (what a barometer reads)
  windSpeed: number; // mph
  windDirection: number; // degrees
  windGusts: number; // mph
  weatherCode: number;
  description: string;
  fetchedAt: string;
}

const WEATHER_CODES: Record<number, string> = {
  0: "Clear",
  1: "Mainly Clear",
  2: "Partly Cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Freezing Fog",
  51: "Light Drizzle",
  53: "Drizzle",
  55: "Heavy Drizzle",
  56: "Freezing Drizzle",
  57: "Freezing Drizzle",
  61: "Light Rain",
  63: "Rain",
  65: "Heavy Rain",
  66: "Freezing Rain",
  67: "Freezing Rain",
  71: "Light Snow",
  73: "Snow",
  75: "Heavy Snow",
  77: "Snow Grains",
  80: "Light Showers",
  81: "Showers",
  82: "Heavy Showers",
  85: "Snow Showers",
  86: "Snow Showers",
  95: "Thunderstorm",
  96: "Thunderstorm w/ Hail",
  99: "Thunderstorm w/ Hail",
};

export function describeWeatherCode(code: number): string {
  return WEATHER_CODES[code] ?? "Unknown";
}

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

export function compass(deg: number): string {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export function buildWeatherUrl(lat: number, lng: number): string {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    current:
      "temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code",
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    timezone: "auto",
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

const HPA_PER_INHG = 33.8639;

export async function fetchConditions(lat: number, lng: number): Promise<Conditions> {
  const res = await fetch(buildWeatherUrl(lat, lng));
  if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
  const json = await res.json();
  return parseConditions(json);
}

interface OpenMeteoResponse {
  current?: Record<string, number | string | null>;
  current_units?: Record<string, string>;
}

export function parseConditions(json: OpenMeteoResponse): Conditions {
  const c = json?.current;
  if (!c) throw new Error("Unexpected weather response");
  const units = json.current_units ?? {};
  // Open-Meteo reports pressure in hPa. Prefer sea-level pressure (pressure_msl):
  // the 30.1 inHg "high pressure" threshold is a barometer (sea-level) reading,
  // and raw surface pressure reads low at elevation.
  const key = c.pressure_msl != null ? "pressure_msl" : "surface_pressure";
  const rawPressure = Number(c[key]);
  const pressure = String(units[key] ?? "hPa").toLowerCase().includes("inhg")
    ? rawPressure
    : rawPressure / HPA_PER_INHG;
  return {
    temperature: Number(c.temperature_2m),
    feelsLike: Number(c.apparent_temperature),
    humidity: Number(c.relative_humidity_2m),
    dewPoint: Number(c.dew_point_2m),
    pressure,
    windSpeed: Number(c.wind_speed_10m),
    windDirection: Number(c.wind_direction_10m),
    windGusts: Number(c.wind_gusts_10m),
    weatherCode: Number(c.weather_code),
    description: describeWeatherCode(Number(c.weather_code)),
    fetchedAt: new Date().toISOString(),
  };
}

const HOURLY_VARS =
  "temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code";

/**
 * Weather for a past date. The forecast API covers roughly the last few months, but its newest days are the most
 * reliable; the archive (reanalysis) lags about five days. Recent dates use the forecast API, older ones the archive.
 */
export function buildPastWeatherUrl(lat: number, lng: number, date: string, today: string): string {
  const daysAgo = Math.round((Date.parse(today) - Date.parse(date)) / 864e5);
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    hourly: HOURLY_VARS,
    start_date: date,
    end_date: date,
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    timezone: "auto",
  });
  return daysAgo <= 6 ? `https://api.open-meteo.com/v1/forecast?${params}` : `https://archive-api.open-meteo.com/v1/archive?${params}`;
}

interface HourlyResponse {
  hourly?: Record<string, (number | string | null)[]>;
  hourly_units?: Record<string, string>;
}

/** Conditions at a local hour (default 8 AM, a typical hunt start) from an hourly response. */
export function parsePastConditions(json: HourlyResponse, date: string, hour = 8): Conditions {
  const h = json?.hourly;
  const times = (h?.time ?? []) as string[];
  const want = `${date}T${String(hour).padStart(2, "0")}:00`;
  const i = times.indexOf(want);
  if (!h || i < 0) throw new Error("No weather for that date");
  const at: Record<string, number | string | null> = {};
  for (const [k, v] of Object.entries(h)) at[k] = v[i];
  if (at.temperature_2m == null) throw new Error("No weather for that date");
  return { ...parseConditions({ current: at, current_units: json.hourly_units }), fetchedAt: new Date().toISOString() };
}

export async function fetchPastConditions(lat: number, lng: number, date: string, today: string, hour = 8): Promise<Conditions> {
  const res = await fetch(buildPastWeatherUrl(lat, lng, date, today));
  if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
  return parsePastConditions(await res.json(), date, hour);
}

/** Text values used to pre-fill a hunt's weather fields. */
export function huntWeatherFields(c: Conditions) {
  return {
    weather: c.description,
    temperature: `${Math.round(c.temperature)}°F`,
    wind: `${compass(c.windDirection)} ${Math.round(c.windSpeed)} mph${
      c.windGusts > c.windSpeed + 2 ? `, gusts ${Math.round(c.windGusts)}` : ""
    }`,
    barometric_pressure: `${c.pressure.toFixed(2)} inHg`,
  };
}

export type ScentRating = "Excellent" | "Good" | "Fair" | "Poor";

export interface ScentScore {
  score: number;
  rating: ScentRating;
  factors: { label: string; points: number; max: number }[];
}

export function scentingScore(c: Pick<Conditions, "temperature" | "humidity" | "windSpeed" | "dewPoint">): ScentScore {
  const { temperature: t, humidity: h, windSpeed: w, dewPoint: dp } = c;
  const temp = t >= 35 && t <= 55 ? 3 : t >= 25 && t <= 65 ? 2 : t >= 15 && t <= 75 ? 1 : 0;
  const hum = h >= 60 && h <= 90 ? 3 : h >= 40 && h <= 95 ? 2 : h >= 30 ? 1 : 0;
  const wind = w < 8 ? 2 : w <= 15 ? 1 : 0;
  const dew = dp >= 30 && dp <= 50 ? 2 : dp >= 20 && dp <= 60 ? 1 : 0;
  const score = temp + hum + wind + dew;
  const rating: ScentRating = score >= 8 ? "Excellent" : score >= 6 ? "Good" : score >= 4 ? "Fair" : "Poor";
  return {
    score,
    rating,
    factors: [
      { label: "Temperature", points: temp, max: 3 },
      { label: "Humidity", points: hum, max: 3 },
      { label: "Wind", points: wind, max: 2 },
      { label: "Dew point", points: dew, max: 2 },
    ],
  };
}

export function pressureNote(inHg: number): { level: "high" | "normal" | "low"; text: string } {
  if (inHg >= 30.1)
    return {
      level: "high",
      text: "High pressure — favorable. Georgia plantation data shows coveys/hour rising after a rapid pressure rise that leaves the barometer high.",
    };
  if (inHg >= 29.8) return { level: "normal", text: "Normal pressure — typical covey activity expected." };
  return { level: "low", text: "Low pressure — birds may be less active; expect fewer coveys per hour." };
}

// ---- 7-day hunting forecast -------------------------------------------------------------------

export interface DayForecast {
  date: string; // YYYY-MM-DD (property's local time)
  /** Average of the 7–10 am hours, when most hunts start. */
  morning: { temperature: number; humidity: number; dewPoint: number; windSpeed: number };
  scent: ScentScore;
  rainChance: number; // max % over the morning
  high: number;
  low: number;
  description: string;
}

export function buildForecastUrl(lat: number, lng: number): string {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    hourly: "temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,precipitation_probability,weather_code",
    daily: "temperature_2m_max,temperature_2m_min,weather_code",
    forecast_days: "7",
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    timezone: "auto",
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

interface ForecastResponse {
  hourly: {
    time: string[];
    temperature_2m: number[];
    relative_humidity_2m: number[];
    dew_point_2m: number[];
    wind_speed_10m: number[];
    precipitation_probability?: (number | null)[];
  };
  daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[] };
}

export function parseForecast(json: ForecastResponse): DayForecast[] {
  const h = json.hourly;
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return json.daily.time.map((date, i) => {
    const idx = h.time.map((t, j) => [t, j] as const).filter(([t]) => t.startsWith(date) && +t.slice(11, 13) >= 7 && +t.slice(11, 13) <= 10).map(([, j]) => j);
    const pick = (arr: number[]) => (idx.length ? avg(idx.map((j) => arr[j])) : NaN);
    const morning = {
      temperature: Math.round(pick(h.temperature_2m)),
      humidity: Math.round(pick(h.relative_humidity_2m)),
      dewPoint: Math.round(pick(h.dew_point_2m)),
      windSpeed: Math.round(pick(h.wind_speed_10m)),
    };
    return {
      date,
      morning,
      scent: scentingScore(morning),
      rainChance: Math.max(0, ...idx.map((j) => h.precipitation_probability?.[j] ?? 0)),
      high: Math.round(json.daily.temperature_2m_max[i]),
      low: Math.round(json.daily.temperature_2m_min[i]),
      description: describeWeatherCode(json.daily.weather_code[i]),
    };
  });
}

export async function fetchForecast(lat: number, lng: number): Promise<DayForecast[]> {
  const res = await fetch(buildForecastUrl(lat, lng));
  if (!res.ok) throw new Error(`Forecast request failed (${res.status})`);
  return parseForecast(await res.json());
}

/** Best upcoming hunting mornings: good scenting, little rain. */
export function bestMornings(days: DayForecast[], count = 2): DayForecast[] {
  return [...days]
    .filter((d) => d.rainChance < 50)
    .sort((a, b) => b.scent.score - a.scent.score || a.rainChance - b.rainChance)
    .slice(0, count)
    .filter((d) => d.scent.score >= 6);
}
