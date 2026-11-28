import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarNext, calendarNow, nextActions, seasonStatus } from "../lib/home.ts";
import { bestMornings, parseForecast } from "../lib/weather.ts";
import type { CourseRow, GpsMarkRow } from "../types/database.ts";

test("season status", () => {
  assert.deepEqual(seasonStatus("2026-11-01", "2026-11-14", "2027-02-28"), { phase: "preseason", start: "2026-11-14", end: "2027-02-28", days: 13, dayOf: null, length: 107 });
  const s = seasonStatus("2026-11-28", "2026-11-14", "2027-02-28");
  assert.equal(s.phase, "season");
  assert.equal(s.dayOf, 15);
  assert.equal(s.days, 92);
  assert.equal(seasonStatus("2027-03-10", "2026-11-14", "2027-02-28").phase, "postseason");
});

test("management calendar follows the month", () => {
  const nov = calendarNow("2026-11-28").map((c) => c.id);
  assert.ok(nov.includes("counts") && nov.includes("harvest"));
  assert.ok(!nov.includes("burn"));
  assert.ok(calendarNow("2027-02-10").some((c) => c.id === "burn"));
  assert.ok(calendarNext("2026-11-28").every((c) => !nov.includes(c.id)));
});

const hourly = (dates: string[], f: (d: number, h: number) => [number, number, number, number, number]) => {
  const time: string[] = [], t: number[] = [], rh: number[] = [], dp: number[] = [], w: number[] = [], pp: number[] = [];
  dates.forEach((date, d) => {
    for (let h = 0; h < 24; h++) {
      const [a, b, c, e, g] = f(d, h);
      time.push(`${date}T${String(h).padStart(2, "0")}:00`); t.push(a); rh.push(b); dp.push(c); w.push(e); pp.push(g);
    }
  });
  return { time, temperature_2m: t, relative_humidity_2m: rh, dew_point_2m: dp, wind_speed_10m: w, precipitation_probability: pp };
};

test("forecast mornings are rated for scenting", () => {
  const dates = ["2026-11-28", "2026-11-29", "2026-11-30"];
  const days = parseForecast({
    hourly: hourly(dates, (d) => (d === 0 ? [48, 78, 41, 5, 10] : d === 1 ? [82, 25, 35, 18, 10] : [45, 80, 39, 4, 80])),
    daily: { time: dates, temperature_2m_max: [60, 80, 55], temperature_2m_min: [40, 60, 42], weather_code: [2, 0, 63] },
  });
  assert.equal(days.length, 3);
  assert.equal(days[0].scent.rating, "Excellent");
  assert.equal(days[1].scent.rating, "Poor");
  assert.equal(days[2].rainChance, 80);
  assert.deepEqual(bestMornings(days).map((d) => d.date), ["2026-11-28"]); // rainy day 3 excluded

});

test("next actions mix date, forecast and data", () => {
  const status = seasonStatus("2026-11-28", "2026-11-14", "2027-02-28");
  const dates = ["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"];
  const forecast = parseForecast({
    hourly: hourly(dates, (d) => (d === 2 ? [46, 80, 40, 4, 5] : [70, 35, 40, 16, 5])),
    daily: { time: dates, temperature_2m_max: [70, 70, 58, 70], temperature_2m_min: [50, 50, 40, 50], weather_code: [0, 0, 2, 0] },
  });
  const c = (dLat: number, dLng: number) => ({ type: "covey", lat: 32 + dLat, lng: -85.7 + dLng, birds: null, category: "seen" }) as GpsMarkRow;
  const marks = [c(0.003, 0.003), c(0.0032, 0.0031), { type: "scout", category: "burn", lat: 32, lng: -85.7 } as GpsMarkRow];
  const a = nextActions({
    today: "2026-11-28", status, seasonConfirmed: false, forecast, report: null, countsThisSeason: 0, marks, courses: [] as CourseRow[], center: { lat: 32, lng: -85.7 },
  });
  const ids = a.map((x) => x.id);
  assert.equal(ids[0], "hunt");
  assert.match(a[0].title, /Monday/); // Nov 30, 2026
  assert.ok(ids.includes("counts"));
  assert.ok(ids.includes("courses")); // hotspot with no course
  assert.ok(!ids.includes("burn")); // not burn season in November
  assert.equal(ids[ids.length - 1], "season");
  const pre = nextActions({ today: "2026-11-01", status: seasonStatus("2026-11-01", "2026-11-14", "2027-02-28"), seasonConfirmed: true, forecast: null, report: null, countsThisSeason: 3, marks: [], courses: [], center: { lat: 0, lng: 0 } });
  assert.deepEqual(pre.map((x) => x.id), ["opener"]);
});
