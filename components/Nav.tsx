"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";

export const NAV_ITEMS = [
  { href: "/home", label: "Home", icon: "home", primary: true },
  { href: "/field", label: "Field", icon: "my_location", primary: true },
  { href: "/scout", label: "Scout", icon: "explore", primary: true },
  { href: "/log", label: "Log Hunt", icon: "edit_note" },
  { href: "/hunts", label: "Hunts", icon: "list_alt" },
  { href: "/map", label: "Map", icon: "map", primary: true },
  { href: "/weather", label: "Weather", icon: "partly_cloudy_day" },
  { href: "/dogs", label: "Dogs", icon: "pets" },
  { href: "/kennels", label: "Kennels", icon: "cottage" },
  { href: "/courses", label: "Courses", icon: "landscape" },
  { href: "/counts", label: "Covey Counts", icon: "hearing" },
  { href: "/harvest", label: "Harvest", icon: "speed" },
  { href: "/boundaries", label: "Boundaries", icon: "polyline" },
  { href: "/season", label: "Seasons", icon: "insights" },
  { href: "/report", label: "Reports", icon: "summarize" },
  { href: "/manage", label: "Manage", icon: "settings" },
  { href: "/help", label: "Help", icon: "help" },
] as const;

function isActive(path: string, href: string) {
  return path === href || path.startsWith(`${href}/`);
}

export default function Nav() {
  const path = usePathname();
  const { sb, property, memberships, switchProperty, defaultPropertyId, setDefaultProperty } = useProperty();
  // Platform admins get a link to the command center (checked once per session).
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    try {
      const cached = sessionStorage.getItem("ct:is-admin");
      if (cached != null) return setIsAdmin(cached === "1");
    } catch {}
    sb.rpc("is_platform_admin").then(({ data, error }) => {
      if (error) return;
      setIsAdmin(!!data);
      try {
        sessionStorage.setItem("ct:is-admin", data ? "1" : "0");
      } catch {}
    });
  }, [sb]);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => setMoreOpen(false), [path]);

  const secondaryActive = NAV_ITEMS.some((i) => !("primary" in i) && isActive(path, i.href));

  return (
    <>
      <header className="sticky top-0 z-[1000] border-b print:hidden border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
          <Link href="/home" className="flex shrink-0 items-center gap-2">
            <Image src="/logo-mark.png" alt="CoveyTracker" width={48} height={48} className="h-12 w-12" />
            <span className="hidden font-display text-lg sm:inline">CoveyTracker</span>
          </Link>
          <div className="ml-auto flex min-w-0 items-center gap-1">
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
        <nav className="mx-auto hidden max-w-6xl gap-1 overflow-x-auto px-4 pb-2 md:flex">
          {NAV_ITEMS.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium ${
                isActive(path, i.href) ? "bg-forest-light text-forest-dark" : "text-bark hover:bg-sand"
              }`}
            >
              <Icon name={i.icon} className="text-[18px]" />
              {i.label}
            </Link>
          ))}
          {isAdmin && (
            <Link href="/admin" className="flex items-center gap-1 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-sm font-medium text-white">
              <Icon name="admin_panel_settings" className="text-[18px]" />
              Admin
            </Link>
          )}
        </nav>
      </header>

      {/* Mobile bottom bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-[1000] border-t border-line bg-white md:hidden print:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.filter((i) => "primary" in i).map((i) => (
            <Link
              key={i.href}
              href={i.href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
                isActive(path, i.href) ? "text-forest" : "text-bark"
              }`}
            >
              <Icon name={i.icon} fill={isActive(path, i.href)} />
              {i.label}
            </Link>
          ))}
          <button
            onClick={() => setMoreOpen((o) => !o)}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
              moreOpen || secondaryActive ? "text-forest" : "text-bark"
            }`}
          >
            <Icon name="menu" />
            More
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-[999] bg-black/30 md:hidden" onClick={() => setMoreOpen(false)}>
          <div
            className="absolute inset-x-0 bottom-[60px] rounded-t-2xl bg-white p-4 shadow-xl"
            style={{ marginBottom: "env(safe-area-inset-bottom)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid grid-cols-3 gap-2">
              {NAV_ITEMS.filter((i) => !("primary" in i)).map((i) => (
                <Link
                  key={i.href}
                  href={i.href}
                  className={`flex flex-col items-center gap-1 rounded-xl p-3 text-xs font-medium ${
                    isActive(path, i.href) ? "bg-forest-light text-forest-dark" : "text-ink hover:bg-sand"
                  }`}
                >
                  <Icon name={i.icon} />
                  {i.label}
                </Link>
              ))}
              {isAdmin && (
                <Link href="/admin" className="flex flex-col items-center gap-1 rounded-xl bg-ink p-3 text-xs font-medium text-white">
                  <Icon name="admin_panel_settings" />
                  Command center
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
