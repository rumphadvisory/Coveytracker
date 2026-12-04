"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import {
  OFFER_SETUP_SKIP,
  OFFER_WEEKS,
  offerProgress,
  offerQualified,
} from "@/lib/betaOffer";
import { isHunterPlace } from "@/lib/places";
import { todayISO } from "@/lib/seasons";
import { setupSteps } from "@/lib/setup";

/**
 * A quiet line on Home: progress toward the beta tester offer (complete setup, then log something every week or
 * two for 2 months, and keep every feature for good). Owners and managers only; hidden once earned and dismissed.
 */
export default function BetaOfferStrip({
  dates,
  seasonConfirmed,
}: {
  dates: (string | null | undefined)[];
  seasonConfirmed: boolean;
}) {
  const { property, courses, dogs, canManage } = useProperty();
  const today = todayISO();
  const p = useMemo(() => offerProgress(dates, today), [dates, today]);
  const steps = setupSteps({
    hasLocation: property.lat != null && property.lng != null,
    hasBoundary: !!property.boundary?.some((s) => s.rings?.[0]?.length),
    courses: courses.length,
    coursesOutlined: courses.filter((c) => c.boundary?.length).length,
    dogs: dogs.length,
    seasonConfirmed,
    teamSize: null,
    offlineSaved: false,
    hunter: isHunterPlace(property),
  }).filter((s) => !OFFER_SETUP_SKIP.includes(s.id));
  const setupLeft = steps.filter((s) => !s.done).length;
  const earned = offerQualified(setupLeft === 0, p);
  const key = `coveytracker:beta-offer-seen:${property.id}`;
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try {
      setHidden(earned && localStorage.getItem(key) === "1");
    } catch {}
  }, [earned, key]);
  if (!canManage || hidden) return null;

  const weeks = Math.min(p.current, OFFER_WEEKS);
  const message = earned
    ? "You've earned it: every feature of CoveyTracker, for good. Thanks for testing."
    : setupLeft > 0
      ? `Finish setup (${setupLeft} step${setupLeft === 1 ? "" : "s"} left), then log something every week or two for 2 months to keep every feature for good.`
      : weeks === 0
        ? "Log anything this week (a hunt, a covey, a scout note, a count or a habitat job) to start your 2 months."
        : `${weeks} of ${OFFER_WEEKS} weeks. Keep logging every week or two to keep every feature for good.`;

  return (
    <section
      className="rounded-xl border border-line bg-white/60 px-3 py-2 text-sm"
      aria-label="Beta tester offer"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon
          name={earned ? "verified" : "workspace_premium"}
          className="text-[18px] text-forest"
        />
        <span className="font-semibold text-ink">Beta tester offer</span>
        <span
          className="flex items-center gap-1"
          aria-label={`${earned ? OFFER_WEEKS : weeks} of ${OFFER_WEEKS} weeks`}
        >
          {Array.from({ length: OFFER_WEEKS }, (_, i) => (
            <span
              key={i}
              className={`h-2 w-2 rounded-full ${earned || i < weeks ? "bg-forest" : "bg-transparent ring-1 ring-inset ring-forest/50"}`}
            />
          ))}
        </span>
        {earned && (
          <button
            type="button"
            className="ml-auto text-bark"
            aria-label="Dismiss"
            onClick={() => {
              setHidden(true);
              try {
                localStorage.setItem(key, "1");
              } catch {}
            }}
          >
            <Icon name="close" className="text-[16px]" />
          </button>
        )}
      </div>
      <p className="mt-0.5 text-xs text-bark">
        {message}{" "}
        <Link
          href="/help#beta-offer"
          className="font-semibold text-forest underline"
        >
          How it works
        </Link>
      </p>
    </section>
  );
}
