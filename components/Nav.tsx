"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import FeedbackButton from "./FeedbackButton";
import { useProperty } from "./PropertyProvider";
import { SECTIONS, activeHref, sectionFor, sectionItems, sectionLabel } from "@/lib/nav";
import { isHunterPlace, placeKind } from "@/lib/places";
import { SupportStrip } from "./SupportBanner";

export default function Nav() {
  const path = usePathname();
  const { sb, user, property, memberships, switchProperty, defaultPropertyId, setDefaultProperty } = useProperty();
  // Platform admins get the Command center tab. Only a "yes" is remembered (per account, for the open session),
  // so a newly added admin sees it on the next page load without closing the app.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    const key = `ct:is-admin:${user.id}`;
    try {
      if (sessionStorage.getItem(key) === "1") return setIsAdmin(true);
    } catch {}
    sb.rpc("is_platform_admin").then(({ data, error }) => {
      if (error) return;
      setIsAdmin(!!data);
      try {
        if (data) sessionStorage.setItem(key, "1");
      } catch {}
    });
  }, [sb, user.id]);
  const section = sectionFor(path);
  const current = activeHref(path);
  const hunter = isHunterPlace(property);
  const tabs = sectionItems(section, isAdmin, hunter, placeKind(property) === "preserve");
  // Keep the open sub-tab in view on phones, where the row scrolls sideways.
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current]);

  return (
    <>
      <header className="sticky top-0 z-[1000] border-b print:hidden border-line bg-white/95 backdrop-blur">
        <SupportStrip />
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
          <Link href="/home" className="flex shrink-0 items-center gap-2">
            <Image src="/logo-mark.png" alt="CoveyTracker" width={48} height={48} className="h-12 w-12" />
            <span className="hidden font-display text-lg sm:inline">CoveyTracker</span>
          </Link>
          <div className="ml-auto flex min-w-0 items-center gap-1">
            <FeedbackButton />
            {memberships.length > 1 ? (
              <>
              <select
                aria-label="Property"
                className="input max-w-[220px] truncate py-1.5 text-sm"
                value={property.id}
                onChange={(e) => switchProperty(e.target.value)}
              >
                {memberships.map((m) => (
                  <option key={m.property.id} value={m.property.id}>
                    {m.property.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="shrink-0 p-1 text-bark"
                aria-label={defaultPropertyId === property.id ? `${property.name} is your default property` : `Open ${property.name} by default`}
                title={defaultPropertyId === property.id ? "Default property (tap to clear)" : "Make this my default property"}
                onClick={() => setDefaultProperty(defaultPropertyId === property.id ? null : property.id)}
              >
                <Icon name="star" fill={defaultPropertyId === property.id} className={defaultPropertyId === property.id ? "text-covey" : ""} />
              </button>
              </>
            ) : (
              <span className="block truncate text-sm font-semibold text-bark">{property.name}</span>
            )}
          </div>
        </div>
        <nav aria-label="Sections" className="mx-auto hidden max-w-6xl gap-1 px-4 pb-2 md:flex">
          {SECTIONS.map((sec) => (
            <Link
              key={sec.key}
              href={sec.href}
              aria-current={sec.key === section.key ? "true" : undefined}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold ${
                sec.key === section.key ? "bg-forest text-white" : "text-bark hover:bg-sand"
              }`}
            >
              <Icon name={hunter && sec.key === "conserve" ? "explore" : sec.icon} className="text-[18px]" />
              {sectionLabel(sec, hunter)}
            </Link>
          ))}
        </nav>
        {tabs.length > 0 && (
          <div className="border-t border-line/70">
            <div
              ref={tabsRef}
              aria-label={`${sectionLabel(section, hunter)} pages`}
              role="navigation"
              className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-1.5 [scrollbar-width:none] md:flex-wrap md:overflow-visible [&::-webkit-scrollbar]:hidden"
            >
              {tabs.map((t) => (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={t.href === current ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium ${
                    t.href === current ? "bg-forest-light text-forest-dark" : "text-bark hover:bg-sand"
                  }`}
                >
                  <Icon name={t.icon} className="text-[17px]" />
                  {t.label}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Mobile bottom bar: the five sections */}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-[1000] border-t border-line bg-white md:hidden print:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-5">
          {SECTIONS.map((sec) => {
            const on = sec.key === section.key;
            return (
              <Link
                key={sec.key}
                href={sec.href}
                aria-current={on ? "true" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${on ? "text-forest" : "text-bark"}`}
              >
                <Icon name={hunter && sec.key === "conserve" ? "explore" : sec.icon} fill={on} />
                {sectionLabel(sec, hunter)}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
