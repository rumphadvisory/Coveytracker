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
    const auto = (s.detail as { auto?: boolean }).auto;
    out.push({
      at: s.at,
      what: `${STEP_WORDS[step] ?? (step || "Coaching note")}${auto ? " (automatic)" : " (sent by hand)"}`,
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

/** A personal note for someone who asked for a sign-in code and never entered it. */
export function signinNoteHref(
  email: string,
  site = "https://coveytracker.com",
): string {
  const body = `Hi ${firstName(email)},

I saw you started signing in to CoveyTracker. The last step is the 8-digit code we email you: open ${site}/login, enter this email address, then type the code from the newest email (check spam or Promotions if it's not there). Codes expire after an hour, so ask for a new one if it's been a while.

On a phone, sign in inside Safari or Chrome rather than from the email app's browser.

Happy to help over the phone if that's easier.

Mark
CoveyTracker`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Getting into CoveyTracker")}&body=${encodeURIComponent(body)}`;
}
