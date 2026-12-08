// Pipeline alerts (public.admin_alerts, written by database triggers; emailed by the admin-alerts edge
// function) and each person's touches, for Command center → Activity and Users.
import type { SentRow } from "./coaching";

export type AlertKind =
  | "signup"
  | "question"
  | "story"
  | "place"
  | "account"
  | "first_signin"
  | "stuck_signin"
  | "trouble";

export interface AdminAlert {
  id: string;
  kind: AlertKind;
  title: string;
  body: string | null;
  email: string | null;
  link: string | null;
  created_at: string;
  emailed_at: string | null;
  seen_at: string | null;
}

export const ALERT_KINDS: Record<
  AlertKind,
  { icon: string; label: string; tone: string }
> = {
  signup: { icon: "how_to_reg", label: "Beta signup", tone: "text-forest" },
  question: { icon: "forum", label: "Question", tone: "text-sky-700" },
  story: { icon: "photo_camera", label: "Story", tone: "text-forest" },
  place: { icon: "location_on", label: "New place", tone: "text-forest" },
  account: { icon: "key", label: "Account created", tone: "text-bark" },
  first_signin: { icon: "login", label: "First sign-in", tone: "text-forest" },
  stuck_signin: {
    icon: "hourglass_top",
    label: "Hasn't signed in",
    tone: "text-amber-700",
  },
  trouble: { icon: "report", label: "Trouble", tone: "text-red-700" },
};

/** Filters on the Activity tab: the kinds that need a person vs. the rest. */
export const ACTION_KINDS: AlertKind[] = [
  "signup",
  "question",
  "stuck_signin",
  "story",
];

export function needsAction(a: Pick<AdminAlert, "kind">): boolean {
  return ACTION_KINDS.includes(a.kind);
}

export interface Touch {
  at: string;
  what: string;
}

const STEP_WORDS: Record<string, string> = {
  signin: "Sign-in reminder",
  outline: "Outline reminder",
  roster: "Courses & dogs reminder",
  "first-use": "First-use reminder",
  habits: "Day 14 check-in",
  value: "Day 30 check-in",
  reply: "Personal reply",
};

/** Everything that has reached one person, oldest first: waitlist signup, invite, coaching emails. */
export function touchesFor(
  email: string,
  waitlist: {
    email: string;
    created_at: string;
    invited_at?: string | null;
    source?: string | null;
    heard_from?: string | null;
  }[],
  sent: SentRow[],
): Touch[] {
  const e = email.trim().toLowerCase();
  const out: Touch[] = [];
  const w = waitlist.find((r) => r.email.trim().toLowerCase() === e);
  if (w) {
    const via = [
      w.source && `via ${w.source}`,
      w.heard_from && `heard from ${w.heard_from}`,
    ]
      .filter(Boolean)
      .join(", ");
    out.push({
      at: w.created_at,
      what: `Joined the waitlist${via ? ` (${via})` : ""}`,
    });
    if (w.invited_at) out.push({ at: w.invited_at, what: "Invite emailed" });
  }
  for (const s of sent) {
    if (s.detail?.email?.trim().toLowerCase() !== e) continue;
    const step = s.detail.step ?? "";
    const d = s.detail as { auto?: boolean; via?: string };
    const how = d.auto
      ? " (automatic)"
      : d.via === "note"
        ? " (personal note)"
        : " (sent by hand)";
    out.push({
      at: s.at,
      what: `${STEP_WORDS[step] ?? (step || "Coaching note")}${how}`,
    });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

const firstName = (email: string) => {
  const word =
    email
      .split("@")[0]
      .replace(/[0-9._-]+/g, " ")
      .trim()
      .split(" ")[0] ?? "";
  return word ? word[0].toUpperCase() + word.slice(1) : "there";
};

export type NoteKind = "signin" | "welcome" | "signup" | "reply";

/** Coaching step a personal note counts as, so the cadence (and automatic reminders) see it. */
export const NOTE_STEP: Record<NoteKind, string> = {
  signin: "signin",
  welcome: "outline",
  signup: "reply",
  reply: "reply",
};

export const NOTE_LABEL: Record<NoteKind, string> = {
  signin: "Send a sign-in note",
  welcome: "Send a welcome",
  signup: "Reply to them",
  reply: "Reply",
};

/** The note for an alert kind, if it has one. */
export function noteKindFor(kind: AlertKind): NoteKind | null {
  if (kind === "stuck_signin" || kind === "account") return "signin";
  if (kind === "first_signin") return "welcome";
  if (kind === "signup") return "signup";
  if (kind === "question") return "reply";
  return null;
}

const SIGN = "\n\nMark\nCoveyTracker";

/** A ready-to-send personal note (opens the admin's own mail app). */
export function noteHref(
  kind: NoteKind,
  email: string,
  site = "https://coveytracker.com",
): string {
  const hi = `Hi ${firstName(email)},`;
  const [subject, body] =
    kind === "signin"
      ? [
          "Getting into CoveyTracker",
          `${hi}\n\nI saw you started signing in to CoveyTracker. The last step is the 8-digit code we email you: open ${site}/login, enter this email address, then type the code from the newest email (check spam or Promotions if it's not there). Codes expire after an hour, so ask for a new one if it's been a while.\n\nOn a phone, sign in inside Safari or Chrome rather than from the email app's browser.\n\nHappy to help over the phone if that's easier.${SIGN}`,
        ]
      : kind === "welcome"
        ? [
            "Welcome to CoveyTracker",
            `${hi}\n\nGlad you're in. The first thing that makes the app useful is your place and its outline: Home walks you through it, and you can draw it on the map or walk it with your phone.\n\nAnything confusing, reply here and I'll fix it.${SIGN}`,
          ]
        : kind === "signup"
          ? [
              "Your CoveyTracker beta spot",
              `${hi}\n\nThanks for signing up for the CoveyTracker beta. I'm sending your invite now: watch for an email from support@coveytracker.com, then sign in at ${site}/login with this address and the 8-digit code we email you.\n\nIf you'd like a 10-minute walk-through, reply with a good time.${SIGN}`,
            ]
          : [
              "Re: your CoveyTracker question",
              `${hi}\n\nThanks for writing in.\n\n${SIGN}`,
            ];
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** A personal note for someone who asked for a sign-in code and never entered it. */
export const signinNoteHref = (email: string, site?: string) =>
  noteHref("signin", email, site);

/**
 * Link that records the note as a touch (admin_access_log "coaching sent", via "note"), then opens the
 * mail app. Used by the Command center buttons and the alert emails, so a note sent from either shows up.
 */
export function sendNotePath(
  kind: NoteKind,
  email: string,
  alertId?: string,
): string {
  const q = new URLSearchParams({ kind, to: email });
  if (alertId) q.set("alert", alertId);
  return `/admin/send?${q.toString()}`;
}
