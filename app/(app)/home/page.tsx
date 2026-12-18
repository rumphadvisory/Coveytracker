"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import HarvestGauge from "@/components/HarvestGauge";
import Icon from "@/components/Icon";
import KpiGrid from "@/components/KpiGrid";
import { useProperty } from "@/components/PropertyProvider";
import ScentingBadge from "@/components/ScentingBadge";
import SeasonSettings from "@/components/SeasonSettings";
import SetupChecklist from "@/components/SetupChecklist";
import InstallBanner from "@/components/InstallBanner";
import SupportAccessNotice from "@/components/SupportAccessNotice";
import FarmOverview from "@/components/FarmOverview";
import { useCachedQuery } from "@/components/useCachedQuery";
import { useCounts, useDoveShoots, useHabitat, useMarks } from "@/components/useCounts";
import BetaOfferStrip from "@/components/BetaOfferStrip";
import DoveNudge from "@/components/DoveNudge";
import { useHunts } from "@/components/useHunts";
import { ALL } from "@/lib/data";
import { DEFAULT_HARVEST_RATE, harvestLine } from "@/lib/harvest";
import {
  calendarNext,
  calendarNow,
  nextActions,
  seasonStatus,
  type Action,
} from "@/lib/home";
import { STATES, effectiveSeason, stateAt, stateName } from "@/lib/regulations";
import { buildReport } from "@/lib/report";
import { bagLimit } from "@/lib/bag";
import { isHunterPlace } from "@/lib/places";
import { scoutTitle } from "@/lib/scouting";
import { formatDate, seasonForDate, todayISO } from "@/lib/seasons";
import { countSummary, totals } from "@/lib/stats";
import { bestMornings, fetchConditions, fetchForecast } from "@/lib/weather";

const TONE: Record<Action["tone"], string> = {
  go: "border-forest/40 bg-forest-light/50",
  watch: "border-amber-300 bg-amber-50",
  info: "border-line bg-white",
};
const SCENT: Record<string, string> = {
  Excellent: "bg-forest text-white",
  Good: "bg-forest-light text-forest-dark",
  Fair: "bg-amber-100 text-amber-900",
  Poor: "bg-red-100 text-red-800",
};

const nextSeasonOf = (s: string) =>
  `${Number(s.slice(0, 4)) + 1}-${Number(s.slice(0, 4)) + 2}`;
const fmt = (s: string) =>
  new Date(`${s}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

export default function HomePage() {
  const { property, courses, dogs, courseName, canManage } = useProperty();
  const today = todayISO();
  const hunter = isHunterPlace(property);
  const { hunts } = useHunts(ALL);
  const { counts } = useCounts(ALL);
  const { marks } = useMarks(ALL);
  const { work } = useHabitat();
  const { shoots: dove } = useDoveShoots();
  // Anything logged on the place counts toward the beta tester offer.
  const activityDates = useMemo(
    () => [
      ...(hunts ?? []).map((h) => h.date),
      ...(marks ?? []).map((m) => m.timestamp),
      ...(counts ?? []).map((c) => c.date),
      ...(work ?? []).filter((w) => w.status === "done").map((w) => w.date),
      ...(dove ?? []).map((d) => d.date),
    ],
    [hunts, marks, counts, work, dove],
  );
  const [editSeason, setEditSeason] = useState(false);

  const hasCenter = property.lat != null && property.lng != null;
  const center = hasCenter
    ? { lat: property.lat!, lng: property.lng! }
    : { lat: 0, lng: 0 };
  const now = useCachedQuery(hasCenter ? `weather:${property.id}` : null, () =>
    fetchConditions(center.lat, center.lng),
  );
  const forecast = useCachedQuery(
    hasCenter ? `forecast:${property.id}` : null,
    () => fetchForecast(center.lat, center.lng),
  );
  // With no signal and nothing saved, the cached query hands back an empty list: treat that as "no weather yet".
  const current = now.data && !Array.isArray(now.data) ? now.data : null;
  const days =
    Array.isArray(forecast.data) && forecast.data.length ? forecast.data : null;

  // Which season we're planning for: this one, or next one once this one is well behind us.
  const detected = useMemo(
    () => (hasCenter ? stateAt(center.lat, center.lng) : null),
    [hasCenter, center.lat, center.lng],
  );
  const thisSeason = seasonForDate(today);
  let season = thisSeason;
  let eff = effectiveSeason(property.hunting_season, season, detected);
  let status = seasonStatus(today, eff.start, eff.end);
  if (status.phase === "postseason" && status.days > 45) {
    season = nextSeasonOf(thisSeason);
    eff = effectiveSeason(property.hunting_season, season, detected);
    status = seasonStatus(today, eff.start, eff.end);
  }

  const report = useMemo(
    () =>
      hunts && counts
        ? buildReport({
            period: "season",
            today,
            hunts,
            counts,
            marks: marks ?? [],
            courses,
            dogs,
            seasonEnd: eff.end,
          })
        : null,
    [hunts, counts, marks, courses, dogs, today, eff.end],
  );
  const countsThisSeason = (counts ?? []).filter(
    (c) => c.season === thisSeason,
  );

  const actions = nextActions({
    today,
    status,
    seasonConfirmed: eff.confirmed,
    forecast: days,
    report,
    countsThisSeason: countsThisSeason.length,
    marks: marks ?? [],
    courses,
    center,
    hunter,
  }).slice(0, 4);
  const bag = hunter ? bagLimit(property, today) : null;

  const harvest = useMemo(() => {
    if (!hunts || !countsThisSeason.length) return null;
    const pop = countSummary(courses, countsThisSeason).reduce(
      (a, p) => a + p.birds,
      0,
    );
    const bag = totals(hunts.filter((h) => h.season === thisSeason)).totalBirds;
    return pop > 0 ? harvestLine(pop, bag, DEFAULT_HARVEST_RATE) : null;
  }, [hunts, countsThisSeason, courses, thisSeason]);

  const best = new Set(
    (days ? bestMornings(days.filter((d) => d.date >= today)) : []).map(
      (d) => d.date,
    ),
  );
  const recentHunts = (hunts ?? [])
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  const recentScout = (marks ?? [])
    .filter((m) => m.type === "scout" || (m.type === "covey" && m.category))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 3);
  const calNow = calendarNow(today);
  const calNext = calendarNext(today);
  const typeLabel =
    eff.type === "preserve" ? "Preserve season" : "Wild-bird season";
  const kpis = report
    ? report.seasonKpis.filter((k) =>
        ["Hunts", "Coveys / hour", "Birds bagged", "Contacts / hour"].includes(
          k.label,
        ),
      )
    : [];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Title + quick actions */}
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-forest">
          {new Date().toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </div>
        <h1 className="h-page">{property.name}</h1>
      </div>
      <SupportAccessNotice />
      <div className="grid grid-cols-3 gap-2">
        <Link
          href="/field"
          className="btn-primary min-h-[56px] flex-col gap-0 px-2 py-2 text-sm"
        >
          <Icon name="my_location" /> Start hunt
        </Link>
        <Link
          href="/scout"
          className="btn-secondary min-h-[56px] flex-col gap-0 px-2 py-2 text-sm"
        >
          <Icon name="explore" /> Scout
        </Link>
        <Link
          href="/log"
          className="btn-secondary min-h-[56px] flex-col gap-0 px-2 py-2 text-sm"
        >
          <Icon name="edit_note" /> Log hunt
        </Link>
      </div>

      <FarmOverview
        hunts={hunts ?? []}
        marks={marks ?? []}
        season={thisSeason}
      />

      <InstallBanner />

      <SetupChecklist
        seasonConfirmed={eff.confirmed}
        onSeason={() => (
          setEditSeason(true),
          document
            .getElementById("season")
            ?.scrollIntoView({ behavior: "smooth" })
        )}
      />

      <BetaOfferStrip dates={activityDates} seasonConfirmed={eff.confirmed} />
      <DoveNudge />

      {/* Season status */}
      <section id="season" className="card space-y-2">
        <div className="flex items-start gap-3">
          <Icon name="event" className="text-2xl text-forest" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-bark">
              {typeLabel} {season}{" "}
              {eff.state ? `· ${stateName(eff.state)}` : ""}
            </div>
            <div className="font-display text-xl leading-tight">
              {status.phase === "preseason"
                ? `Opens in ${status.days} day${status.days === 1 ? "" : "s"}`
                : status.phase === "season"
                  ? status.days === 0
                    ? "Last day of the season"
                    : `${status.days} day${status.days === 1 ? "" : "s"} left`
                  : `Closed ${status.days} day${status.days === 1 ? "" : "s"} ago`}
            </div>
            <div className="text-sm text-bark">
              {fmt(eff.start)} – {fmt(eff.end)}
              {status.phase === "season" &&
                status.dayOf != null &&
                ` · day ${status.dayOf} of ${status.length}`}
            </div>
          </div>
          {canManage && (
            <button
              className="btn-ghost min-h-0 px-2 py-1 text-xs"
              onClick={() => setEditSeason((x) => !x)}
            >
              {editSeason ? "Close" : eff.confirmed ? "Edit" : "Review"}
            </button>
          )}
        </div>
        {status.phase === "season" && (
          <div className="h-2 overflow-hidden rounded-full bg-sand-dark">
            <div
              className="h-full rounded-full bg-forest"
              style={{
                width: `${Math.min(100, ((status.dayOf ?? 0) / status.length) * 100)}%`,
              }}
            />
          </div>
        )}
        {!eff.confirmed && !editSeason && (
          <p className="flex items-center gap-1.5 text-xs text-amber-800">
            <Icon name="help" className="text-[16px]" />
            {eff.state && STATES[eff.state]
              ? `Suggested from ${STATES[eff.state].agency}. Not confirmed for this property yet.`
              : "Typical Southeast dates. Set your state and confirm the season."}
          </p>
        )}
        {editSeason && (
          <div className="border-t border-line pt-3">
            <SeasonSettings
              season={season}
              onSaved={() => setEditSeason(false)}
            />
          </div>
        )}
      </section>

      {/* What to do next */}
      {actions.length > 0 && (
        <section className="space-y-2">
          <h2 className="h-section flex items-center gap-2">
            <Icon name="lightbulb" className="text-covey" /> Up next
          </h2>
          {actions.map((a) => {
            const body = (
              <div
                className={`flex items-start gap-3 rounded-2xl border p-3 ${TONE[a.tone]}`}
              >
                <Icon
                  name={a.icon}
                  className={
                    a.tone === "watch" ? "text-amber-700" : "text-forest"
                  }
                />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{a.title}</div>
                  <div className="text-sm text-bark">{a.detail}</div>
                </div>
                {a.href && <Icon name="chevron_right" className="text-bark" />}
              </div>
            );
            if (a.id === "season" && canManage)
              return (
                <button
                  key={a.id}
                  className="block w-full text-left"
                  onClick={() => (
                    setEditSeason(true),
                    document
                      .getElementById("season")
                      ?.scrollIntoView({ behavior: "smooth" })
                  )}
                >
                  {body}
                </button>
              );
            return a.href ? (
              <Link key={a.id} href={a.href} className="block">
                {body}
              </Link>
            ) : (
              <div key={a.id}>{body}</div>
            );
          })}
        </section>
      )}

      {/* Conditions + forecast */}
      <section className="card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h-section flex items-center gap-2">
            <Icon name="partly_cloudy_day" className="text-forest" /> Conditions
          </h2>
          <Link href="/weather" className="text-xs font-semibold text-forest">
            Details
          </Link>
        </div>
        {!hasCenter ? (
          <p className="text-sm text-bark">
            Set the property&apos;s location in{" "}
            <Link
              href="/manage"
              className="font-semibold text-forest underline"
            >
              Manage
            </Link>{" "}
            to see weather and the hunting forecast.
          </p>
        ) : (
          <>
            {current ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <div className="font-display text-3xl">
                  {Math.round(current.temperature)}°F
                </div>
                <div className="text-sm text-bark">
                  {current.description} · wind {Math.round(current.windSpeed)}{" "}
                  mph · {current.humidity}% humidity ·{" "}
                  {current.pressure.toFixed(2)} inHg
                </div>
                <ScentingBadge conditions={current} />
              </div>
            ) : (
              <p className="text-sm text-bark">
                {now.offline
                  ? "No signal: weather will load when you're back in range."
                  : now.error
                    ? "Weather isn't available right now."
                    : "Loading weather…"}
              </p>
            )}
            {days && (
              <div>
                <div className="mb-1 text-xs font-semibold text-bark">
                  Hunting mornings (7–10 am scenting)
                </div>
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                  {days.map((d) => (
                    <div
                      key={d.date}
                      className={`w-[76px] shrink-0 rounded-xl border p-2 text-center ${best.has(d.date) ? "border-forest ring-2 ring-forest/30" : "border-line"}`}
                    >
                      <div className="text-xs font-semibold">
                        {d.date === today
                          ? "Today"
                          : new Date(`${d.date}T12:00:00`).toLocaleDateString(
                              "en-US",
                              { weekday: "short" },
                            )}
                      </div>
                      <div className="text-[11px] text-bark">
                        {d.high}° / {d.low}°
                      </div>
                      <div
                        className={`mt-1 rounded-full px-1 py-0.5 text-[10px] font-bold ${SCENT[d.scent.rating]}`}
                      >
                        {d.scent.rating}
                      </div>
                      <div className="mt-0.5 text-[10px] text-bark">
                        {d.rainChance}% rain
                      </div>
                    </div>
                  ))}
                </div>
                {best.size > 0 && (
                  <p className="mt-1 text-xs text-bark">
                    Outlined: best mornings this week.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* Season to date */}
      {report && (
        <section className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="h-section flex items-center gap-2">
              <Icon name="monitoring" className="text-forest" /> Season to date
            </h2>
            <Link href="/report" className="text-xs font-semibold text-forest">
              Full report
            </Link>
          </div>
          <KpiGrid kpis={kpis} />
          {hunter ? (
            <p className="text-xs text-bark">
              {bag
                ? `Daily bag limit: ${bag.limit} quail (${bag.stateName}). Log hunt checks your count against it.`
                : "Set the location and season to see your state's daily bag limit."}
            </p>
          ) : harvest ? (
            <div>
              <div className="mb-1 text-xs font-semibold text-bark">
                Harvest budget (property)
              </div>
              <HarvestGauge line={harvest} />
              {report.courses.some((c) => (c.harvest?.used ?? 0) >= 0.85) && (
                <p className="mt-1 text-xs text-amber-800">
                  Near or over budget:{" "}
                  {report.courses
                    .filter((c) => (c.harvest?.used ?? 0) >= 0.85)
                    .map(
                      (c) =>
                        `${c.name} ${Math.round((c.harvest?.used ?? 0) * 100)}%`,
                    )
                    .join(", ")}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-bark">
              Log fall covey counts to see the harvest budget.
            </p>
          )}
        </section>
      )}

      {/* Management calendar (land you manage) */}
      {!hunter && (
        <section className="card space-y-3">
          <h2 className="h-section flex items-center gap-2">
            <Icon name="calendar_month" className="text-forest" /> Management
            calendar
          </h2>
          <ul className="space-y-2">
            {calNow.map((c) => (
              <li key={c.id} className="flex items-start gap-3 text-sm">
                <Icon name={c.icon} className="text-forest" />
                <div>
                  <div className="font-semibold">
                    {c.href ? (
                      <Link href={c.href} className="hover:underline">
                        {c.title}
                      </Link>
                    ) : (
                      c.title
                    )}
                  </div>
                  <div className="text-bark">{c.detail}</div>
                </div>
              </li>
            ))}
          </ul>
          {calNext.length > 0 && (
            <p className="border-t border-line pt-2 text-xs text-bark">
              <strong>Coming up next month:</strong>{" "}
              {calNext.map((c) => c.title).join(", ")}
            </p>
          )}
        </section>
      )}

      {/* Recent activity */}
      {(recentHunts.length > 0 || recentScout.length > 0) && (
        <section className="card space-y-2">
          <h2 className="h-section flex items-center gap-2">
            <Icon name="history" className="text-forest" /> Recent activity
          </h2>
          <ul className="divide-y divide-line text-sm">
            {recentHunts.map((h) => (
              <li key={h.id}>
                <Link
                  href={`/hunt?id=${h.id}`}
                  className="flex items-center gap-2 py-2"
                >
                  <Icon name="flag" className="text-covey" />
                  <span className="min-w-0 flex-1 truncate">
                    {formatDate(h.date)} · {courseName(h.course_id)}
                  </span>
                  <span className="text-bark">
                    {h.total_coveys_seen ?? 0} coveys
                  </span>
                </Link>
              </li>
            ))}
            {recentScout.map((m) => (
              <li key={m.id}>
                <Link href="/scout" className="flex items-center gap-2 py-2">
                  <Icon name="explore" className="text-forest" />
                  <span className="min-w-0 flex-1 truncate">
                    {scoutTitle(m)}
                    {m.notes ? ` · ${m.notes}` : ""}
                  </span>
                  <span className="text-bark">
                    {new Date(m.timestamp).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
