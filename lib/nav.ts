// App navigation: Home plus four sections that follow the year on a quail property.
// Grow birds (Conserve), hunt them (Hunt), review and decide (Season), and run the place (Manage).
// Every page keeps its own URL (offline caching and saved links depend on it); sections only group them.
import { LAND_ONLY_PAGES } from "./places.ts";

export type NavLink = { href: string; label: string; icon: string; adminOnly?: boolean; preserveOnly?: boolean };
export type NavSection = { key: string; label: string; icon: string; href: string; items: NavLink[] };

export const SECTIONS: NavSection[] = [
  { key: "home", label: "Home", icon: "home", href: "/home", items: [] },
  {
    key: "hunt",
    label: "Hunt",
    icon: "my_location",
    href: "/hunts",
    items: [
      { href: "/field", label: "Start hunt", icon: "my_location" },
      { href: "/log", label: "Log hunt", icon: "edit_note" },
      { href: "/hunts", label: "Hunts", icon: "list_alt" },
      { href: "/birds", label: "Birds", icon: "egg", preserveOnly: true },
      { href: "/dove", label: "Dove", icon: "flutter_dash" },
      { href: "/courses", label: "Courses", icon: "landscape" },
      { href: "/dogs", label: "Dogs", icon: "pets" },
      { href: "/kennels", label: "Kennels", icon: "cottage" },
      { href: "/weather", label: "Hunt forecast", icon: "partly_cloudy_day" },
    ],
  },
  {
    key: "conserve",
    label: "Conserve",
    icon: "forest",
    href: "/map",
    items: [
      { href: "/map", label: "Covey map", icon: "map" },
      { href: "/scout", label: "Scout", icon: "explore" },
      { href: "/counts", label: "Covey counts", icon: "hearing" },
      { href: "/habitat", label: "Habitat work", icon: "local_fire_department" },
      { href: "/boundaries", label: "Boundaries", icon: "polyline" },
    ],
  },
  {
    key: "season",
    label: "Season",
    icon: "insights",
    href: "/season",
    items: [
      { href: "/season", label: "Dashboard", icon: "insights" },
      { href: "/harvest", label: "Harvest budget", icon: "speed" },
      { href: "/report", label: "Reports", icon: "summarize" },
    ],
  },
  {
    key: "manage",
    label: "Manage",
    icon: "settings",
    href: "/manage",
    items: [
      { href: "/manage", label: "Property & team", icon: "settings" },
      { href: "/help", label: "Help", icon: "help" },
      { href: "/admin", label: "Command center", icon: "admin_panel_settings", adminOnly: true },
    ],
  },
];

/** Pages that belong to a section without having their own sub-tab. */
const ALSO: Record<string, string> = { "/hunt": "/hunts", "/onboarding": "/manage" };

export function isActive(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}

/** The sub-tab a path belongs to (e.g. /hunt?id=… → Hunts). */
export function activeHref(path: string): string | null {
  for (const [p, href] of Object.entries(ALSO)) if (isActive(path, p)) return href;
  for (const s of SECTIONS) {
    if (isActive(path, s.href) && !s.items.length) return s.href;
    for (const i of s.items) if (isActive(path, i.href)) return i.href;
  }
  return null;
}

/** The section a path belongs to; Home when unknown. */
export function sectionFor(path: string): NavSection {
  const href = activeHref(path);
  return SECTIONS.find((s) => s.href === href || s.items.some((i) => i.href === href)) ?? SECTIONS[0];
}

/** A section's tabs for this person and place: admin-only tabs for admins, land pages for land, Birds for preserves. */
export function sectionItems(section: NavSection, isAdmin: boolean, hunter = false, preserve = false): NavLink[] {
  return section.items
    .filter((i) => (!i.adminOnly || isAdmin) && (!i.preserveOnly || preserve) && !(hunter && LAND_ONLY_PAGES.includes(i.href)))
    .map((i) => (hunter ? { ...i, label: HUNTER_LABELS[i.href] ?? i.label } : i));
}

/** Section names on hunter places (public land, leases): no land to conserve, ground to scout. */
export function sectionLabel(section: NavSection, hunter = false): string {
  return hunter && section.key === "conserve" ? "Scout" : section.label;
}

const HUNTER_LABELS: Record<string, string> = {
  "/boundaries": "Outline",
  "/manage": "Place & group",
};
