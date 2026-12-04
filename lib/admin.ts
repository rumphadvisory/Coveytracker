// Command center summaries: per-account roll-ups, drop-offs, grouped trouble signals and the
// overview numbers. Pure functions over rows the admin can read; used by /admin.
import { setupSteps } from "./setup.ts";
import { fromBetaPage } from "./signupSource.ts";
import {
  OFFER_SETUP_SKIP,
  offerProgress,
  offerQualified,
} from "./betaOffer.ts";
import { localDateISO } from "./seasons.ts";
import type {
  BoundaryShape,
  ClientEventKind,
  HuntingSeason,
} from "../types/database";

export interface AdminProperty {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  boundary: BoundaryShape[] | null;
  hunting_season?: HuntingSeason | null;
  owner_id: string;
  created_at: string;
  kind?: string | null;
}
export interface AdminMember {
  property_id: string;
  user_id: string;
  role: string;
}
export interface AdminUser {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
}
export interface Activity {
  property_id: string;
  at: string; // ISO date or timestamp
  user_id?: string | null;
  kind: "hunt" | "mark" | "scout" | "count";
}

export interface AccountSummary {
  /** Beta tester offer: longest qualifying run (weeks), the run still going, setup done, and whether they qualify. */
  offerWeeks: number;
  offerCurrent: number;
  setupComplete: boolean;
  offerQualified: boolean;
  id: string;
  name: string;
  ownerEmail: string | null;
  team: number;
  invites: number;
  courses: number;
  dogs: number;
  hunts: number;
  marks: number;
  scouting: number;
  counts: number;
  setupDone: number;
  setupTotal: number;
  /** properties.kind: property, public_land, lease or preserve. */
  kind: string;
  seasonConfirmed: boolean;
  lastActivity: string | null;
  created_at: string;
}

const later = (a: string | null, b: string | null) =>
  !a ? b : !b ? a : a > b ? a : b;

export function accountSummaries(input: {
  properties: AdminProperty[];
  members: AdminMember[];
  invites: { property_id: string }[];
  users: AdminUser[];
  courses: { property_id: string; boundary: BoundaryShape[] | null }[];
  dogs: { property_id: string }[];
  activity: Activity[];
  season: string;
  /** Finished habitat jobs: count toward the beta tester offer. */
  habitat?: { property_id: string; date: string | null }[];
  /** For tests; defaults to today. */
  today?: string;
}): AccountSummary[] {
  const today = input.today ?? localDateISO(new Date());
  const habitat = new Map<string, string[]>();
  for (const h of input.habitat ?? [])
    if (h.date)
      habitat.set(h.property_id, [
        ...(habitat.get(h.property_id) ?? []),
        h.date,
      ]);
  const email = new Map(input.users.map((u) => [u.id, u.email]));
  const by = <T extends { property_id: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows)
      m.set(r.property_id, [...(m.get(r.property_id) ?? []), r]);
    return m;
  };
  const members = by(input.members);
  const invites = by(input.invites);
  const courses = by(input.courses);
  const dogs = by(input.dogs);
  const activity = by(input.activity);
  return input.properties
    .map((p) => {
      const cs = courses.get(p.id) ?? [];
      const act = activity.get(p.id) ?? [];
      const team = (members.get(p.id) ?? []).length;
      const inv = (invites.get(p.id) ?? []).length;
      const seasonConfirmed = p.hunting_season?.season === input.season;
      // Offline maps live on each phone, so the command center can't see them: leave that step out.
      const steps = setupSteps({
        hasLocation: p.lat != null && p.lng != null,
        hasBoundary: !!p.boundary?.some((s) => s.rings?.[0]?.length),
        courses: cs.length,
        coursesOutlined: cs.filter((c) => c.boundary?.length).length,
        dogs: (dogs.get(p.id) ?? []).length,
        seasonConfirmed,
        teamSize: team + inv,
        offlineSaved: false,
        hunter: p.kind === "public_land" || p.kind === "lease",
      }).filter((s) => s.id !== "offline");
      const offer = offerProgress(
        [...act.map((a) => a.at), ...(habitat.get(p.id) ?? [])],
        today,
      );
      const setupComplete = steps
        .filter((s) => !OFFER_SETUP_SKIP.includes(s.id))
        .every((s) => s.done);
      return {
        offerWeeks: offer.best,
        offerCurrent: offer.current,
        setupComplete,
        offerQualified: offerQualified(setupComplete, offer),
        id: p.id,
        name: p.name,
        kind: p.kind ?? "property",
        ownerEmail: email.get(p.owner_id) ?? null,
        team,
        invites: inv,
        courses: cs.length,
        dogs: (dogs.get(p.id) ?? []).length,
        hunts: act.filter((a) => a.kind === "hunt").length,
        marks: act.filter((a) => a.kind === "mark").length,
        scouting: act.filter((a) => a.kind === "scout").length,
        counts: act.filter((a) => a.kind === "count").length,
        setupDone: steps.filter((s) => s.done).length,
        setupTotal: steps.length,
        seasonConfirmed,
        lastActivity: act.reduce<string | null>((m, a) => later(m, a.at), null),
        created_at: p.created_at,
      };
    })
    .sort((a, b) =>
      (later(b.lastActivity, b.created_at) ?? "").localeCompare(
        later(a.lastActivity, a.created_at) ?? "",
      ),
    );
}

export interface UserSummary extends AdminUser {
  properties: { id: string; name: string; role: string }[];
  lastSeen: string | null;
}

export function userSummaries(
  users: AdminUser[],
  members: AdminMember[],
  properties: AdminProperty[],
  activity: Activity[],
): UserSummary[] {
  const names = new Map(properties.map((p) => [p.id, p.name]));
  return users.map((u) => {
    const last = activity
      .filter((a) => a.user_id === u.id)
      .reduce<string | null>((m, a) => later(m, a.at), null);
    return {
      ...u,
      properties: members
        .filter((m) => m.user_id === u.id)
        .map((m) => ({
          id: m.property_id,
          name: names.get(m.property_id) ?? "?",
          role: m.role,
        })),
      lastSeen: later(u.last_sign_in_at, last),
    };
  });
}

export interface Dropoffs {
  /** Signed up but not on any property (no property created, no invite accepted). */
  noProperty: AdminUser[];
  /** Property exists but nothing logged yet (no hunts, marks, scouting or counts). */
  noActivity: AccountSummary[];
  /** Set up less than half way. */
  stalledSetup: AccountSummary[];
}

export function dropoffs(
  users: AdminUser[],
  members: AdminMember[],
  accounts: AccountSummary[],
): Dropoffs {
  const onProperty = new Set(members.map((m) => m.user_id));
  return {
    noProperty: users.filter((u) => !onProperty.has(u.id)),
    noActivity: accounts.filter((a) => !a.lastActivity),
    stalledSetup: accounts.filter((a) => a.setupDone < a.setupTotal / 2),
  };
}

export interface EventGroup {
  kind: ClientEventKind;
  message: string;
  count: number;
  users: number;
  lastSeen: string;
  firstSeen: string;
  pages: string[];
  devices: string[];
}

/** Group trouble signals by kind + message (numbers and ids blurred so repeats line up). */
export function groupEvents(
  events: {
    kind: ClientEventKind;
    message: string | null;
    user_id: string | null;
    created_at: string;
    page: string | null;
    device: string | null;
  }[],
): EventGroup[] {
  const norm = (m: string) =>
    m
      .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "<id>")
      .replace(/\d+/g, "#")
      .slice(0, 160);
  const groups = new Map<string, EventGroup & { _users: Set<string> }>();
  for (const e of events) {
    const message = norm(e.message ?? "");
    const key = `${e.kind}|${message}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        kind: e.kind,
        message,
        count: 0,
        users: 0,
        lastSeen: e.created_at,
        firstSeen: e.created_at,
        pages: [],
        devices: [],
        _users: new Set(),
      };
      groups.set(key, g);
    }
    g.count++;
    if (e.user_id) g._users.add(e.user_id);
    if (e.created_at > g.lastSeen) g.lastSeen = e.created_at;
    if (e.created_at < g.firstSeen) g.firstSeen = e.created_at;
    if (e.page && !g.pages.includes(e.page) && g.pages.length < 5)
      g.pages.push(e.page);
    if (e.device && !g.devices.includes(e.device) && g.devices.length < 3)
      g.devices.push(e.device);
  }
  return [...groups.values()]
    .map(({ _users, ...g }) => ({ ...g, users: _users.size }))
    .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

export interface Overview {
  accounts: number;
  activeAccounts7d: number;
  users: number;
  newUsers7d: number;
  hunts7d: number;
  marks7d: number;
  openTickets: number;
  errors7d: number;
  waitlist: number;
  waitlistNotInvited: number;
  /** Signups in the last 7 days, and how many of all signups came through the /beta page. */
  waitlist7d: number;
  waitlistBeta: number;
}

export function overview(input: {
  now: Date;
  accounts: AccountSummary[];
  users: AdminUser[];
  activity: Activity[];
  tickets: { status: string }[];
  events: { kind: string; created_at: string }[];
  waitlist: { invited_at?: string | null; created_at?: string; source?: string | null }[];
}): Overview {
  const weekAgo = new Date(input.now.getTime() - 7 * 86_400_000).toISOString();
  const recent = (at: string | null | undefined) => !!at && at >= weekAgo;
  return {
    accounts: input.accounts.length,
    activeAccounts7d: input.accounts.filter((a) => recent(a.lastActivity))
      .length,
    users: input.users.length,
    newUsers7d: input.users.filter((u) => recent(u.created_at)).length,
    hunts7d: input.activity.filter((a) => a.kind === "hunt" && recent(a.at))
      .length,
    marks7d: input.activity.filter(
      (a) => (a.kind === "mark" || a.kind === "scout") && recent(a.at),
    ).length,
    openTickets: input.tickets.filter(
      (t) => t.status === "new" || t.status === "open",
    ).length,
    errors7d: input.events.filter((e) => recent(e.created_at)).length,
    waitlist: input.waitlist.length,
    waitlistNotInvited: input.waitlist.filter((w) => !w.invited_at).length,
    waitlist7d: input.waitlist.filter((w) => recent(w.created_at)).length,
    waitlistBeta: input.waitlist.filter((w) => fromBetaPage(w.source)).length,
  };
}

/** Plain invite email for a waitlist signup (until app emails are set up). */
export function inviteEmail(name: string): { subject: string; body: string } {
  const first = name.trim().split(/\s+/)[0] || "there";
  return {
    subject: "You're in: CoveyTracker private beta",
    body: `Hi ${first},

Thanks for joining the CoveyTracker waiting list. You're invited to the private beta.

1. Go to coveytracker.com/login and sign in with this email address.
2. Set up your property: the app walks you through it, with a short checklist on Home.
3. On your phone, add CoveyTracker to your home screen so it works in the field with no signal.

Questions any time: coveytracker.com/help or just reply to this email.

The CoveyTracker team`,
  };
}
