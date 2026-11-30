import { test } from "node:test";
import assert from "node:assert/strict";
import { detectStops, nearestPointIndex } from "../lib/tracks.ts";
import { buildPastWeatherUrl, parsePastConditions } from "../lib/weather.ts";
import type { TrackPoint } from "../types/database.ts";

// A dog trotting east, standing 60 s (a point), then moving on. ~0.0001° lng ≈ 9.5 m here.
const t0 = 1_700_000_000;
const track: TrackPoint[] = [
  [-85.7000, 31.95, t0],
  [-85.6995, 31.95, t0 + 10],
  [-85.6990, 31.95, t0 + 20],
  [-85.69899, 31.95001, t0 + 40],
  [-85.69901, 31.94999, t0 + 60],
  [-85.69900, 31.95000, t0 + 80],
  [-85.6985, 31.95, t0 + 90],
  [-85.6980, 31.95, t0 + 100],
];

test("detectStops finds where the dog stood still long enough", () => {
  const stops = detectStops(track);
  assert.equal(stops.length, 1);
  assert.equal(stops[0].start, t0 + 20);
  assert.equal(stops[0].seconds, 60);
  assert.ok(Math.abs(stops[0].lng - -85.699) < 0.0001);
  assert.equal(detectStops(track, 90).length, 0, "a 60 s stand is under a 90 s threshold");
});

test("a tap snaps to the nearest track point", () => {
  assert.equal(nearestPointIndex(track, 31.9501, -85.6981), 7);
  assert.equal(nearestPointIndex([], 31.95, -85.7), -1);
});

test("past weather uses the forecast API for recent days and the archive for older ones", () => {
  assert.match(buildPastWeatherUrl(31.9, -85.7, "2026-11-27", "2026-11-30"), /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?.*start_date=2026-11-27&end_date=2026-11-27/);
  assert.match(buildPastWeatherUrl(31.9, -85.7, "2026-01-10", "2026-11-30"), /^https:\/\/archive-api\.open-meteo\.com\/v1\/archive\?/);
});

test("past weather reads the 8 AM hour and converts pressure", () => {
  const hours = Array.from({ length: 24 }, (_, i) => `2026-11-27T${String(i).padStart(2, "0")}:00`);
  const col = (v: number) => hours.map((_, i) => (i === 8 ? v : 0));
  const c = parsePastConditions(
    {
      hourly: {
        time: hours,
        temperature_2m: col(41),
        relative_humidity_2m: col(80),
        dew_point_2m: col(35),
        apparent_temperature: col(37),
        surface_pressure: col(1005),
        pressure_msl: col(1021),
        wind_speed_10m: col(6),
        wind_direction_10m: col(315),
        wind_gusts_10m: col(12),
        weather_code: col(2),
      },
      hourly_units: { pressure_msl: "hPa" },
    },
    "2026-11-27",
  );
  assert.equal(c.temperature, 41);
  assert.equal(c.description, "Partly Cloudy");
  assert.ok(Math.abs(c.pressure - 30.15) < 0.01);
  assert.throws(() => parsePastConditions({ hourly: { time: hours } }, "2026-11-28"));
});

import { localTimestamp, weatherLine } from "../lib/scouting.ts";

test("a past covey's date and time become a timestamp in local time", () => {
  const iso = localTimestamp("2026-11-21", "07:45");
  const d = new Date(iso);
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 10);
  assert.equal(d.getDate(), 21);
  assert.equal(d.getHours(), 7);
  assert.equal(d.getMinutes(), 45);
  assert.equal(new Date(localTimestamp("2026-11-21", "")).getHours(), 8, "no time = 8 AM");
});

test("weather is kept as one readable line", () => {
  assert.equal(weatherLine({ weather: "Clear", temperature: "41°F", wind: "NW 6 mph", barometric_pressure: "30.15 inHg" }), "Weather: Clear · 41°F · NW 6 mph · 30.15 inHg");
  assert.equal(weatherLine({ weather: "", temperature: null }), "");
});
