// Beta coaching cadence for the command center: where each tester is in setup and first use, which
// touch is due, and a ready-to-send message. Pure so it can be tested. "Sent" touches are recorded in
// admin_access_log (action "coaching sent", detail { step, email }).

export type CoachStepId = "signin" | "outline" | "roster" | "first-use" | "habits" | "value";

export interface CoachStep {
  id: CoachStepId;
  day: number;
  title: string;
  /** What "done" means, shown under the step. */
  goal: string;
}

export const CADENCE: CoachStep[] = [
  { id: "signin", day: 0, title: "Sign in", goal: "Signed in and created the property" },
  { id: "outline", day: 1, title: "Outline", goal: "Property boundary drawn" },
  { id: "roster", day: 3, title: "Courses & dogs", goal: "Courses and dogs added, every course drawn" },
  { id: "first-use", day: 7, title: "First use", goal: "A hunt, scout note or covey logged" },
  { id: "habits", day: 14, title: "Check in", goal: "Still using it; feedback asked for" },
  { id: "value", day: 30, title: "Season report", goal: "Report shared; what decision it helped" },
];

/** Days after a touch before the same step is due again (a follow-up). */
export const FOLLOW_UP_DAYS = 4;
/** Days late before a due step is overdue. */
export const OVERDUE_DAYS = 3;
/** No activity for this many days (once started) flags the tester as quiet. */
export const QUIET_DAYS = 10;

export interface Tester {
  key: string;
  /** Owners run setup; team members (managers, handlers) only sign in, use it and get check-ins. */
  role: "owner" | "member";
  /** Hunter place (public land or a lease): nothing to outline, courses and dogs optional. */
  hunter?: boolean;
  /** Property id once they have one. */
  propertyId: string | null;
  propertyName: string | null;
  email: string | null;
  firstName: string;
  /** When coaching starts: the invite, else the property's creation. */
  start: string;
  signedIn: boolean;
  outlined: boolean;
  courses: number;
  coursesDrawn: number;
  dogs: number;
  activity: number;
  lastActivity: string | null;
  /** Step (or the quiet check-in) → when it was last marked sent. */
  sent: Partial<Record<CoachStepId | "quiet", string>>;
}

export type StepStatus = "done" | "sent" | "overdue" | "due" | "upcoming";

export interface Coaching {
  tester: Tester;
  day: number;
  steps: { step: CoachStep; status: StepStatus; sentAt?: string }[];
  /** The step to act on now, if any. */
  next: { step: CoachStep; status: "due" | "overdue"; followUp: boolean } | null;
  quiet: boolean;
  /** Higher sorts first. */
  urgency: number;
}

const DAY = 86_400_000;
const daysBetween = (from: string, now: number) => Math.max(0, Math.floor((now - new Date(from).getTime()) / DAY));

/** Done by what the account's data shows; check-ins are done once sent. */
export function stepDone(id: CoachStepId, t: Tester): boolean {
  switch (id) {
    case "signin":
      return t.signedIn && !!t.propertyId;
    case "outline":
      return t.role === "member" || !!t.hunter || t.outlined;
    case "roster":
      return t.role === "member" || !!t.hunter || (t.courses > 0 && t.coursesDrawn >= t.courses && t.dogs > 0);
    case "first-use":
      return t.activity > 0;
    case "habits":
    case "value":
      return !!t.sent[id];
  }
}

export function coach(t: Tester, now: number): Coaching {
  const day = daysBetween(t.start, now);
  let next: Coaching["next"] = null;
  // Nothing else can happen until they've signed in and created the property.
  const started = stepDone("signin", t);
  const steps = CADENCE.map((step) => {
    const sentAt = t.sent[step.id];
    let status: StepStatus;
    if (stepDone(step.id, t)) status = "done";
    else if (day < step.day || (!started && step.id !== "signin")) status = "upcoming";
    else if (sentAt && daysBetween(sentAt, now) < FOLLOW_UP_DAYS) status = "sent";
    else status = day >= step.day + OVERDUE_DAYS ? "overdue" : "due";
    if (!next && (status === "due" || status === "overdue")) next = { step, status, followUp: !!sentAt };
    return { step, status, ...(sentAt ? { sentAt } : {}) };
  });
  const since = t.lastActivity ?? t.start;
  const nudged = t.sent.quiet && daysBetween(t.sent.quiet, now) < QUIET_DAYS;
  const quiet = started && day >= QUIET_DAYS && daysBetween(since, now) >= QUIET_DAYS && !nudged;
  const n = next as Coaching["next"];
  const urgency = (n?.status === "overdue" ? 300 : n ? 200 : 0) + (quiet ? 100 : 0) + Math.min(day, 99);
  return { tester: t, day, steps, next: n, quiet, urgency };
}

/** Everyone, most urgent first. */
export function coachAll(testers: Tester[], now: number): Coaching[] {
  return testers.map((t) => coach(t, now)).sort((a, b) => b.urgency - a.urgency || a.tester.firstName.localeCompare(b.tester.firstName));
}

/** First name from a waitlist name, skipping initials ("D. French Slaughter" → "French"); else "" ("Hi there"). */
export function firstNameOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.find((p) => !/^[A-Za-z]\.?$/.test(p)) ?? parts[0] ?? "";
}

export interface CoachMessage {
  /** Short, for a text message. */
  text: string;
  subject: string;
  /** Longer, for email. */
  body: string;
}

/** Ready-to-send note for a step (or the quiet check-in). Plain text; edit before sending as you like. */
export function coachMessage(id: CoachStepId | "quiet", t: Tester): CoachMessage {
  const hi = `Hi ${t.firstName || "there"},`;
  const place = t.propertyName ?? "your property";
  const end = "\n\nThanks,";
  switch (id) {
    case "signin":
      if (t.signedIn)
        return {
          text: `${hi} you're signed in to CoveyTracker but haven't set up your property yet. Open the app and it walks you through it: name and location, outline the boundary, then your courses and dogs. About 5 minutes. Happy to help on a quick call.`,
          subject: "Finish setting up CoveyTracker",
          body: `${hi}\n\nYou're signed in to CoveyTracker, but your property isn't set up yet. Open the app (coveytracker.com, or the icon on your home screen) and it walks you through it in about 5 minutes:\n\n1. Name the property and set its location.\n2. Outline the boundary: upload a file from onX or Google Earth, walk it, or tap the corners on the map.\n3. Add your courses and dogs.\n\nWould you rather I set it up with you? Reply with a good time for a quick call.${end}`,
        };
      return {
        text: `${hi} your CoveyTracker beta invite is waiting. On your phone, open coveytracker.com, tap Beta sign-in, enter ${t.email ?? "your email"} and type the 8-digit code we email you. Setup takes about 5 minutes.`,
        subject: "Your CoveyTracker invite is waiting",
        body: `${hi}\n\nYour CoveyTracker beta invite is ready whenever you are.\n\n1. On your phone, open coveytracker.com and tap Beta sign-in.\n2. Enter ${t.email ?? "your email"}. We'll email you an 8-digit code: type it in. No password.\n3. The app walks you through setting up your property in about 5 minutes.\n4. Add it to your home screen (Safari: Share, then Add to Home Screen) so it works like an app, even with no signal.${end}`,
      };
    case "outline":
      return {
        text: `${hi} one quick step for ${place}: open CoveyTracker and tap Outline the property on Home. Upload a KML/KMZ/GPX from onX, Google Earth or a survey, walk the line (Draw on map, then Walk: drop corners), or tap the corners on the map. Then Save outlines. Want me to do it? Send me the file.`,
        subject: `One quick step: put ${place} on the map`,
        body: `${hi}\n\nOne step makes the rest of CoveyTracker work much better: outlining ${place}'s boundary. Once it's drawn, the app opens on your property map, shows your acres, knows which course you're standing on and places every covey you mark.\n\nOpen CoveyTracker and tap Outline the property on Home (or Conserve, then Boundaries), then pick one:\n- Upload file: a KML, KMZ, GPX or GeoJSON from onX, Google Earth or a survey.\n- Draw on map, then Walk: drop corners: walk the line and tap Drop corner here at each corner, then Finish outline.\n- Draw on map, then Tap the map: switch to Hybrid, tap each corner in order.\n\nThen tap Save outlines. Several separate tracts? Outline each one; each becomes a parcel.\n\nRather not do it yourself? Reply with the file and I'll draw it in for you.${end}`,
      };
    case "roster":
      return {
        text: `${hi} next for ${place}: add your courses (the areas you hunt) and your dogs in Manage, then draw each course on the map (Hunt, then Courses, then Draw it). Before you go out, save maps for offline on the Covey map page so it works with no signal.`,
        subject: `Next for ${place}: courses and dogs`,
        body: `${hi}\n\nNext step for ${place}: your courses and dogs.\n\n1. Manage, then Courses: add each area you hunt (for example Big Woods or Pond Field).\n2. Draw each course on the map: Hunt, then Courses, then Draw it next to the course.\n3. Manage, then Dogs: add your dogs. They live in your kennel, so each dog keeps one record wherever it hunts.\n4. Before you head out, open the Covey map and Save maps for offline so it works with no signal.${end}`,
      };
    case "first-use":
      return {
        text: `${hi} ready for a first run at ${place}? Next time you're out, tap Start hunt and use the Mark Covey and Dog Contact buttons (works with no signal). No phone in the field? Log hunt afterward, or Scout, then Record, for a covey you saw. Happy to do a 10-minute call to walk through it.`,
        subject: "Your first hunt in CoveyTracker",
        body: `${hi}\n\nReady for a first run at ${place}?\n\n- In the field: tap Start hunt, pick the course and dogs, then use the two big buttons, Mark Covey and Dog Contact. Every tap is GPS-stamped and saves with no signal.\n- After the fact: Log hunt for a hunt you've already had, or Scout, then Record, to log a covey you saw on an earlier day.\n- Garmin Astro or Alpha? Upload the GPX on the hunt page to see each dog's track and mark coveys along it.\n\nHappy to do a 10-minute call to walk through it.${end}`,
      };
    case "habits":
      return {
        text: `${hi} how's CoveyTracker working for you at ${place}? What's confusing or missing? Tap Feedback at the top of any page, or just reply here. Every note shapes the next update.`,
        subject: "How's CoveyTracker working for you?",
        body: `${hi}\n\nTwo weeks in: how's CoveyTracker working for you at ${place}?\n\nWhat's confusing, what's missing, and what would make you open it every day? Tap Feedback at the top of any page in the app, or just reply to this email. Every note shapes the next update.${end}`,
      };
    case "value":
      return {
        text: `${hi} a month in! Your season report for ${place} is ready in the app (Season, then Report: save as PDF or copy for email). What decision did it help with, and what would make it more useful for your owners?`,
        subject: `Your ${place} season report`,
        body: `${hi}\n\nA month in. Your season report for ${place} is ready in the app: Season, then Report. It compares this season with the same dates last year, with an outlook and recommendations, and saves as a PDF or copies into an email.\n\nTwo questions: what decision did it help you make, and what would make it more useful for your owners?${end}`,
      };
    case "quiet":
      return {
        text: `${hi} checking in. Anything getting in the way with CoveyTracker? Glad to set things up for you, or do it with you on a quick call.`,
        subject: "Checking in",
        body: `${hi}\n\nJust checking in. Is anything getting in the way with CoveyTracker at ${place}? I'm glad to set things up for you, or do it with you on a quick call. Just reply with a good time.${end}`,
      };
  }
}

export interface SentRow {
  at: string;
  property_id: string | null;
  detail: { step?: string; email?: string } | null;
}

/**
 * Everyone on the platform: property owners (setup cadence), team members (sign in, use, check-ins),
 * people with an account but no property, and invited people who haven't signed up yet.
 */
export function buildTesters(input: {
  properties: { id: string; name: string; owner_id: string; created_at: string; boundary: { rings?: unknown[][] }[] | null; kind?: string | null }[];
  members: { property_id: string; user_id: string; role?: string }[];
  users: { id: string; email: string; created_at?: string }[];
  courses: { property_id: string; boundary: unknown[] | null }[];
  dogs: { property_id: string | null }[];
  accounts: { id: string; hunts: number; marks: number; scouting: number; counts: number; lastActivity: string | null }[];
  activity?: { user_id?: string | null; at: string }[];
  waitlist: { name: string; email: string; invited_at?: string | null }[];
  sent: SentRow[];
}): Tester[] {
  const userById = new Map(input.users.map((u) => [u.id, u]));
  const userByEmail = new Map(input.users.map((u) => [u.email.toLowerCase(), u]));
  const invite = new Map(input.waitlist.map((w) => [w.email.toLowerCase(), w]));
  const props = new Map(input.properties.map((p) => [p.id, p]));
  // Touches are matched by email (the person); by property only for rows recorded without one.
  const sentFor = (propertyId: string | null, email: string | null) => {
    const out: Partial<Record<CoachStepId | "quiet", string>> = {};
    for (const r of input.sent) {
      const step = r.detail?.step as CoachStepId | "quiet" | undefined;
      if (!step || !(step === "quiet" || CADENCE.some((c) => c.id === step))) continue;
      const by = r.detail?.email?.toLowerCase();
      const mine = by ? by === email : !!propertyId && r.property_id === propertyId;
      if (mine && (!out[step] || r.at > out[step]!)) out[step] = r.at;
    }
    return out;
  };
  const userActivity = (uid: string) => (input.activity ?? []).filter((a) => a.user_id === uid);
  const testers: Tester[] = [];
  const covered = new Set<string>(); // user ids and emails already listed
  for (const p of input.properties) {
    const u = userById.get(p.owner_id);
    const email = u?.email.toLowerCase() ?? null;
    covered.add(p.owner_id);
    if (email) covered.add(email);
    const w = email ? invite.get(email) : undefined;
    const cs = input.courses.filter((c) => c.property_id === p.id);
    const a = input.accounts.find((x) => x.id === p.id);
    testers.push({
      key: `p:${p.id}`,
      role: "owner",
      hunter: p.kind === "public_land" || p.kind === "lease",
      propertyId: p.id,
      propertyName: p.name,
      email,
      firstName: firstNameOf(w?.name),
      start: w?.invited_at && w.invited_at < p.created_at ? w.invited_at : p.created_at,
      signedIn: true,
      outlined: !!p.boundary?.some((s) => !!s.rings?.[0]?.length),
      courses: cs.length,
      coursesDrawn: cs.filter((c) => c.boundary?.length).length,
      dogs: input.dogs.filter((d) => d.property_id === p.id).length,
      activity: a ? a.hunts + a.marks + a.scouting + a.counts : 0,
      lastActivity: a?.lastActivity ?? null,
      sent: sentFor(p.id, email),
    });
  }
  // Team members who don't own a property: their first membership.
  for (const m of input.members) {
    if (covered.has(m.user_id)) continue;
    const u = userById.get(m.user_id);
    const p = props.get(m.property_id);
    if (!u || !p) continue;
    const email = u.email.toLowerCase();
    covered.add(m.user_id);
    covered.add(email);
    const w = invite.get(email);
    const act = userActivity(m.user_id);
    testers.push({
      key: `u:${m.user_id}`,
      role: "member",
      propertyId: p.id,
      propertyName: p.name,
      email,
      firstName: firstNameOf(w?.name),
      start: w?.invited_at ?? u.created_at ?? p.created_at,
      signedIn: true,
      outlined: false,
      courses: 0,
      coursesDrawn: 0,
      dogs: 0,
      activity: act.length,
      lastActivity: act.reduce<string | null>((x, a) => (!x || a.at > x ? a.at : x), null),
      sent: sentFor(null, email),
    });
  }
  // Signed up but no property yet.
  for (const u of input.users) {
    if (covered.has(u.id)) continue;
    const email = u.email.toLowerCase();
    covered.add(u.id);
    covered.add(email);
    const w = invite.get(email);
    testers.push({
      key: `u:${u.id}`,
      role: "owner",
      propertyId: null,
      propertyName: null,
      email,
      firstName: firstNameOf(w?.name),
      start: w?.invited_at ?? u.created_at ?? new Date(0).toISOString(),
      signedIn: true,
      outlined: false,
      courses: 0,
      coursesDrawn: 0,
      dogs: 0,
      activity: 0,
      lastActivity: null,
      sent: sentFor(null, email),
    });
  }
  // Invited, not signed up yet.
  for (const w of input.waitlist) {
    const email = w.email.toLowerCase();
    if (!w.invited_at || covered.has(email) || userByEmail.has(email)) continue;
    covered.add(email);
    testers.push({
      key: `w:${email}`,
      role: "owner",
      propertyId: null,
      propertyName: null,
      email,
      firstName: firstNameOf(w.name),
      start: w.invited_at,
      signedIn: false,
      outlined: false,
      courses: 0,
      coursesDrawn: 0,
      dogs: 0,
      activity: 0,
      lastActivity: null,
      sent: sentFor(null, email),
    });
  }
  return testers;
}
