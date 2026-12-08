"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Icon from "@/components/Icon";
import TesterMap from "@/components/TesterMap";
import StoriesAdmin from "@/components/StoriesAdmin";
import { stateAt } from "@/lib/regulations";
import { PLACE_KINDS, type PlaceKind } from "@/lib/places";
import { TOPICS } from "@/components/ContactForm";
import {
  accountSummaries,
  dropoffs,
  groupEvents,
  inviteEmail,
  overview,
  userSummaries,
  type Activity,
  type AdminMember,
  type AdminProperty,
  type AdminUser,
} from "@/lib/admin";
import { formatAcres } from "@/lib/areas";
import { errorMessage } from "@/lib/data";
import { createClient } from "@/lib/supabase/client";
import {
  CADENCE,
  buildTesters,
  coachAll,
  coachMessage,
  type Coaching,
  type SentRow,
} from "@/lib/coaching";
import {
  activeSession,
  supportNoticeEmail,
  timeLeft,
  untilLabel,
  writeSupport,
  type SupportSessionRow,
} from "@/lib/support";
import { currentSeason } from "@/lib/seasons";
import { sourceCounts, sourceLabel } from "@/lib/signupSource";
import {
  ALERT_KINDS,
  needsAction,
  NOTE_LABEL,
  NOTE_STEP,
  noteKindFor,
  sendNotePath,
  touchesFor,
  type AdminAlert,
} from "@/lib/alerts";
import type {
  ClientEventRow,
  PlatformAdminRow,
  SupportTicketRow,
  WaitlistRow,
} from "@/types/database";

type Tab =
  | "overview"
  | "activity"
  | "coaching"
  | "accounts"
  | "users"
  | "trouble"
  | "questions"
  | "waitlist"
  | "admins"
  | "map"
  | "stories";
const TABS: [Tab, string, string][] = [
  ["overview", "dashboard", "Overview"],
  ["activity", "notifications", "Activity"],
  ["map", "map", "Map"],
  ["coaching", "school", "Coaching"],
  ["accounts", "home_work", "Accounts"],
  ["users", "group", "Users"],
  ["trouble", "report", "Trouble"],
  ["stories", "photo_camera", "Stories"],
  ["questions", "forum", "Questions"],
  ["waitlist", "how_to_reg", "Waitlist"],
  ["admins", "admin_panel_settings", "Admins"],
];

interface Data {
  /** Finished habitat jobs (for the beta tester offer). */
  habitat: { property_id: string; date: string | null }[];
  properties: AdminProperty[];
  members: AdminMember[];
  invites: { property_id: string; email: string; role: string }[];
  users: AdminUser[];
  courses: {
    id: string;
    property_id: string;
    name: string;
    acres: number | null;
    boundary: AdminProperty["boundary"];
  }[];
  dogs: {
    id: string;
    property_id: string | null;
    name: string;
    active: boolean;
  }[];
  hunts: {
    id: string;
    property_id: string;
    date: string;
    season: string;
    created_by: string | null;
    total_coveys_seen: number | null;
    hours_spent: number | null;
    course_id: string | null;
  }[];
  marks: {
    property_id: string;
    type: string;
    timestamp: string;
    created_by: string | null;
  }[];
  counts: {
    property_id: string;
    season: string;
    date: string;
    coveys_heard: number | null;
    created_by: string | null;
  }[];
  events: ClientEventRow[];
  tickets: SupportTicketRow[];
  waitlist: WaitlistRow[];
  admins: PlatformAdminRow[];
  coachingSent: SentRow[];
  /** Pipeline alerts (empty until the admin_alerts migration is run). */
  alerts: AdminAlert[];
}

const n = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

const when = (iso: string | null | undefined) => {
  if (!iso) return "never";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0)
    return d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: days > 300 ? "numeric" : undefined,
  });
};

function AdminApp() {
  const sb = useMemo(() => createClient(), []);
  const router = useRouter();
  const params = useSearchParams();
  const tab = (
    TABS.some(([t]) => t === params.get("tab")) ? params.get("tab") : "overview"
  ) as Tab;
  const accountId = params.get("account");
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newStories, setNewStories] = useState(0);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const go = (t: Tab, extra = "") => router.push(`/admin?tab=${t}${extra}`);

  const load = useCallback(async () => {
    setError(null);
    // Field stories waiting for review (0 until the field_stories migration is run).
    sb.from("field_stories")
      .select("id", { count: "exact", head: true })
      .eq("status", "new")
      .then((r) => setNewStories(r.error ? 0 : (r.count ?? 0)));
    const q = <T,>(
      p: PromiseLike<{ data: T | null; error: { message: string } | null }>,
    ) =>
      Promise.resolve(p).then((r) => {
        if (r.error) throw new Error(r.error.message);
        return (r.data ?? []) as T;
      });
    try {
      const [
        properties,
        members,
        invites,
        users,
        courses,
        dogs,
        hunts,
        marks,
        counts,
        events,
        tickets,
        waitlist,
        admins,
        coachingSent,
        habitat,
        alerts,
      ] = await Promise.all([
        q<AdminProperty[]>(sb.from("properties").select("*").limit(5000)),
        q<AdminMember[]>(
          sb
            .from("property_members")
            .select("property_id,user_id,role")
            .limit(20000),
        ),
        q<Data["invites"]>(
          sb
            .from("property_invites")
            .select("property_id,email,role")
            .limit(5000),
        ),
        q<AdminUser[]>(sb.rpc("admin_users")),
        q<Data["courses"]>(
          sb
            .from("courses")
            .select("id,property_id,name,acres,boundary")
            .limit(20000),
        ),
        q<Data["dogs"]>(
          sb.from("dogs").select("id,property_id,name,active").limit(20000),
        ),
        q<Data["hunts"]>(
          sb
            .from("hunts")
            .select(
              "id,property_id,date,season,created_by,total_coveys_seen,hours_spent,course_id",
            )
            .order("date", { ascending: false })
            .limit(20000),
        ),
        q<Data["marks"]>(
          sb
            .from("gps_marks")
            .select("property_id,type,timestamp,created_by")
            .order("timestamp", { ascending: false })
            .limit(50000),
        ),
        q<Data["counts"]>(
          sb
            .from("covey_counts")
            .select("property_id,season,date,coveys_heard,created_by")
            .limit(20000),
        ),
        q<ClientEventRow[]>(
          sb
            .from("client_events")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(2000),
        ),
        q<SupportTicketRow[]>(
          sb
            .from("support_tickets")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(2000),
        ),
        q<WaitlistRow[]>(
          sb
            .from("waitlist")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(5000),
        ),
        q<PlatformAdminRow[]>(sb.from("platform_admins").select("*")),
        q<SentRow[]>(
          sb
            .from("admin_access_log")
            .select("at,property_id,detail")
            .eq("action", "coaching sent")
            .order("at", { ascending: false })
            .limit(5000),
        ),
        // Finished habitat jobs count toward the beta tester offer; empty if the table isn't there.
        Promise.resolve(
          sb
            .from("habitat_work")
            .select("property_id,date")
            .eq("status", "done")
            .limit(20000),
        ).then((r) => (r.error ? [] : ((r.data ?? []) as Data["habitat"]))),
        Promise.resolve(
          sb
            .from("admin_alerts")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(300),
        ).then((r) => (r.error ? [] : ((r.data ?? []) as AdminAlert[]))),
      ]);
      setData({
        properties,
        members,
        invites,
        users,
        courses,
        dogs,
        hunts,
        marks,
        counts,
        events,
        tickets,
        waitlist,
        admins,
        coachingSent,
        habitat,
        alerts,
      });
      setLoadedAt(new Date());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [sb]);

  useEffect(() => {
    (async () => {
      const { data: ok, error } = await sb.rpc("is_platform_admin");
      if (error) {
        setError(
          /is_platform_admin/.test(error.message)
            ? "The command center needs the support/admin database update."
            : errorMessage(error),
        );
        setAllowed(false);
        return;
      }
      setAllowed(!!ok);
      if (ok) {
        void sb
          .from("admin_access_log")
          .insert({ action: "open command center" })
          .then(
            () => {},
            () => {},
          );
        load();
      }
    })();
  }, [sb, load]);

  // Log each account opened.
  useEffect(() => {
    if (allowed && accountId)
      void sb
        .from("admin_access_log")
        .insert({ action: "view account", property_id: accountId })
        .then(
          () => {},
          () => {},
        );
  }, [sb, allowed, accountId]);

  const season = currentSeason();
  const derived = useMemo(() => {
    if (!data) return null;
    const activity: Activity[] = [
      ...data.hunts.map((h) => ({
        property_id: h.property_id,
        at: h.date,
        user_id: h.created_by,
        kind: "hunt" as const,
      })),
      ...data.marks.map((m) => ({
        property_id: m.property_id,
        at: m.timestamp,
        user_id: m.created_by,
        kind: m.type === "scout" ? ("scout" as const) : ("mark" as const),
      })),
      ...data.counts.map((c) => ({
        property_id: c.property_id,
        at: c.date,
        user_id: c.created_by,
        kind: "count" as const,
      })),
    ];
    const accounts = accountSummaries({
      properties: data.properties,
      members: data.members,
      invites: data.invites,
      users: data.users,
      courses: data.courses,
      dogs: data.dogs.filter(
        (d): d is typeof d & { property_id: string } => !!d.property_id,
      ),
      activity,
      season,
      habitat: data.habitat,
    });
    const coaching = coachAll(
      buildTesters({
        properties: data.properties,
        members: data.members,
        users: data.users,
        courses: data.courses,
        dogs: data.dogs,
        accounts,
        activity,
        waitlist: data.waitlist,
        sent: data.coachingSent,
      }),
      Date.now(),
    );
    return {
      activity,
      accounts,
      coaching,
      users: userSummaries(data.users, data.members, data.properties, activity),
      drops: dropoffs(data.users, data.members, accounts),
      groups: groupEvents(data.events),
      over: overview({
        now: new Date(),
        accounts,
        users: data.users,
        activity,
        tickets: data.tickets,
        events: data.events,
        waitlist: data.waitlist,
      }),
    };
  }, [data, season]);

  if (allowed === null)
    return (
      <Shell>
        <p className="py-10 text-center text-bark">Checking access…</p>
      </Shell>
    );
  if (!allowed)
    return (
      <Shell>
        <div className="mx-auto max-w-md py-10 text-center">
          <Icon name="lock" className="text-5xl text-bark" />
          <h1 className="h-page mt-2">Command center</h1>
          <p className="mt-2 text-sm text-bark">
            {error ?? "This page is only for CoveyTracker platform admins."}
          </p>
          <Link href="/home" className="btn-secondary mt-4 inline-flex">
            <Icon name="home" /> Back to the app
          </Link>
        </div>
      </Shell>
    );

  return (
    <Shell>
      <div className="flex items-center gap-2">
        <h1 className="h-page flex-1">Command center</h1>
        <button
          className="btn-secondary min-h-0 px-3 py-2 text-sm"
          onClick={load}
        >
          <Icon name="refresh" className="text-[18px]" /> Refresh
        </button>
      </div>
      {loadedAt && (
        <p className="-mt-2 text-xs text-bark">
          Updated{" "}
          {loadedAt.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
          })}
        </p>
      )}
      <nav
        className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1"
        aria-label="Command center sections"
      >
        {TABS.map(([t, icon, label]) => {
          const badge =
            data && t === "activity"
              ? data.alerts.filter((a) => !a.seen_at && needsAction(a)).length
              : derived && t === "coaching"
                ? derived.coaching.filter((c) => c.next || c.quiet).length
                : t === "stories"
                  ? newStories
                  : derived && t === "questions"
                    ? derived.over.openTickets
                    : derived && t === "waitlist"
                      ? derived.over.waitlistNotInvited
                      : derived && t === "trouble"
                        ? derived.over.errors7d
                        : 0;
          return (
            <button
              key={t}
              onClick={() => go(t)}
              className={`chip shrink-0 ${tab === t ? "chip-on" : ""}`}
              aria-current={tab === t ? "page" : undefined}
            >
              <Icon name={icon} className="text-[18px]" /> {label}
              {badge > 0 && (
                <span className="ml-1 rounded-full bg-covey px-1.5 text-[11px] font-bold text-white">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {error && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>
      )}
      {!data || !derived ? (
        <p className="py-10 text-center text-bark">Loading…</p>
      ) : accountId ? (
        <AccountDetail
          data={data}
          id={accountId}
          back={() => go("accounts")}
          summary={derived.accounts.find((a) => a.id === accountId)}
          onDeleted={() => (go("accounts"), load())}
        />
      ) : tab === "overview" ? (
        <OverviewTab
          o={derived.over}
          drops={derived.drops}
          groups={derived.groups}
          tickets={data.tickets}
          go={go}
        />
      ) : tab === "activity" ? (
        <ActivityTab alerts={data.alerts} onChange={load} />
      ) : tab === "map" ? (
        <TesterMap
          places={data.properties.map((p) => ({
            id: p.id,
            name: p.name,
            lat: p.lat,
            lng: p.lng,
            kind: p.kind ?? "property",
            state:
              p.hunting_season?.state ??
              (p.lat != null && p.lng != null ? stateAt(p.lat, p.lng) : null),
            members: data.members.filter((m) => m.property_id === p.id).length,
          }))}
          people={data.users.length}
          onOpen={(id) => go("accounts", `&account=${id}`)}
        />
      ) : tab === "coaching" ? (
        <CoachingTab
          coaching={derived.coaching}
          open={(id) => go("accounts", `&account=${id}`)}
          onChange={load}
        />
      ) : tab === "accounts" ? (
        <AccountsTab
          accounts={derived.accounts}
          open={(id) => go("accounts", `&account=${id}`)}
        />
      ) : tab === "users" ? (
        <UsersTab
          users={derived.users}
          waitlist={data.waitlist}
          sent={data.coachingSent}
          admins={data.admins}
          open={(id) => go("accounts", `&account=${id}`)}
          onChange={load}
        />
      ) : tab === "trouble" ? (
        <TroubleTab
          groups={derived.groups}
          drops={derived.drops}
          open={(id) => go("accounts", `&account=${id}`)}
        />
      ) : tab === "stories" ? (
        <StoriesAdmin
          placeName={(id) =>
            data.properties.find((p) => p.id === id)?.name ?? null
          }
          onChange={load}
        />
      ) : tab === "questions" ? (
        <QuestionsTab
          tickets={data.tickets}
          properties={data.properties}
          onChange={load}
        />
      ) : tab === "waitlist" ? (
        <WaitlistTab
          rows={data.waitlist}
          signedUp={new Set(data.users.map((u) => u.email.toLowerCase()))}
          onChange={load}
        />
      ) : (
        <AdminsTab admins={data.admins} users={data.users} />
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-sand">
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2">
          <Link href="/admin" className="flex items-center gap-2">
            <Image
              src="/logo-mark.png"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10"
            />
            <span className="font-display text-lg">CoveyTracker</span>
          </Link>
          <span className="pill bg-ink text-white">Admin</span>
          <Link
            href="/home"
            className="ml-auto flex items-center gap-1 text-sm font-semibold text-forest"
          >
            <Icon name="arrow_back" className="text-[18px]" /> App
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 pb-16 pt-4">
        {children}
      </main>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  onClick,
  tone,
}: {
  label: string;
  value: number | string;
  sub?: string;
  onClick?: () => void;
  tone?: "watch";
}) {
  const body = (
    <>
      <div className="text-xs text-bark">{label}</div>
      <div
        className={`font-display text-2xl ${tone === "watch" ? "text-covey" : ""}`}
      >
        {value}
      </div>
      {sub && <div className="text-[11px] text-bark">{sub}</div>}
    </>
  );
  return onClick ? (
    <button
      onClick={onClick}
      className="card px-3 py-2.5 text-left hover:border-forest/40"
    >
      {body}
    </button>
  ) : (
    <div className="card px-3 py-2.5">{body}</div>
  );
}

function OverviewTab({
  o,
  drops,
  groups,
  tickets,
  go,
}: {
  o: ReturnType<typeof overview>;
  drops: ReturnType<typeof dropoffs>;
  groups: ReturnType<typeof groupEvents>;
  tickets: SupportTicketRow[];
  go: (t: Tab) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat
          label="Plantations"
          value={o.accounts}
          sub={`${o.activeAccounts7d} active this week`}
          onClick={() => go("accounts")}
        />
        <Stat
          label="Users"
          value={o.users}
          sub={`${o.newUsers7d} new this week`}
          onClick={() => go("users")}
        />
        <Stat
          label="Hunts this week"
          value={o.hunts7d}
          sub={`${o.marks7d} marks and scout entries`}
        />
        <Stat
          label="Open questions"
          value={o.openTickets}
          onClick={() => go("questions")}
          tone={o.openTickets ? "watch" : undefined}
        />
        <Stat
          label="Trouble this week"
          value={o.errors7d}
          sub={`${groups.length} distinct issues`}
          onClick={() => go("trouble")}
          tone={o.errors7d ? "watch" : undefined}
        />
        <Stat
          label="Waitlist"
          value={o.waitlist}
          sub={`${o.waitlistNotInvited} not invited · ${o.waitlist7d} new this week · ${o.waitlistBeta} via /beta`}
          onClick={() => go("waitlist")}
        />
        <Stat
          label="Signed up, no property"
          value={drops.noProperty.length}
          onClick={() => go("trouble")}
          tone={drops.noProperty.length ? "watch" : undefined}
        />
        <Stat
          label="Property, nothing logged"
          value={drops.noActivity.length}
          onClick={() => go("trouble")}
        />
      </div>
      {tickets.filter((t) => t.status === "new").length > 0 && (
        <section className="card space-y-2">
          <h2 className="h-section">New questions</h2>
          {tickets
            .filter((t) => t.status === "new")
            .slice(0, 5)
            .map((t) => (
              <button
                key={t.id}
                onClick={() => go("questions")}
                className="block w-full rounded-xl border border-line p-2.5 text-left text-sm"
              >
                <div className="font-semibold">
                  {TOPICS.find(([v]) => v === t.topic)?.[1]} ·{" "}
                  {t.name || t.email}
                </div>
                <div className="truncate text-bark">{t.message}</div>
              </button>
            ))}
        </section>
      )}
      {groups.length > 0 && (
        <section className="card space-y-2">
          <h2 className="h-section">Latest trouble</h2>
          {groups.slice(0, 5).map((g, i) => (
            <div key={i} className="text-sm">
              <span className="pill mr-1">{g.kind.replace("_", " ")}</span>
              {g.message}{" "}
              <span className="text-bark">
                · {g.count}× · {when(g.lastSeen)}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

const STEP_STYLE: Record<
  Coaching["steps"][number]["status"],
  [string, string]
> = {
  done: ["check_circle", "text-forest"],
  sent: ["forward_to_inbox", "text-sky-700"],
  overdue: ["error", "text-red-700"],
  due: ["radio_button_checked", "text-covey"],
  upcoming: ["radio_button_unchecked", "text-line"],
};

type CoachingSettings = {
  auto_send: boolean;
  mailing_address?: string | null;
  enabled_by: string | null;
  digest_to: string | null;
  last_run_at: string | null;
  last_run: {
    sent?: { name: string; email: string; step: string; error?: string }[];
    manual?: number;
    skipped?: number;
    source?: string;
  } | null;
};
type RunResult = {
  ok?: boolean;
  dryRun?: boolean;
  wouldSend?: { name: string; email: string; step: string }[];
  sent?: { name: string; email: string; step: string; error?: string }[];
  manual?: {
    name: string;
    email: string | null;
    property: string | null;
    what: string;
  }[];
  skipped?: { email: string | null; why: string }[];
  error?: string;
};
const stepTitle = (id: string) => CADENCE.find((s) => s.id === id)?.title ?? id;

/** The daily job: setup reminders go out by themselves; check-ins and quiet notes stay personal. */
function AutoEmails({ onChange }: { onChange: () => void }) {
  const sb = useMemo(() => createClient(), []);
  const [s, setS] = useState<CoachingSettings | null>(null);
  const [missing, setMissing] = useState(false);
  const [me, setMe] = useState<{ id: string; email: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: auth }, res] = await Promise.all([
      sb.auth.getUser(),
      sb.from("coaching_settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (auth.user) setMe({ id: auth.user.id, email: auth.user.email ?? "" });
    if (res.error) return setMissing(true);
    setS(res.data as CoachingSettings | null);
  }, [sb]);
  useEffect(() => {
    load();
  }, [load]);

  async function toggle(on: boolean) {
    setBusy("toggle");
    setError(null);
    const { error } = await sb
      .from("coaching_settings")
      .update({
        auto_send: on,
        enabled_by: me?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);
    setBusy(null);
    if (error) return setError(errorMessage(error));
    load();
  }

  const [address, setAddress] = useState<string | null>(null);
  async function saveAddress() {
    setBusy("address");
    setError(null);
    const { error } = await sb
      .from("coaching_settings")
      .update({
        mailing_address: (address ?? "").trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);
    setBusy(null);
    if (error)
      return setError(
        /mailing_address/.test(error.message)
          ? "Saving the address needs the notification preferences database update (notification_prefs)."
          : errorMessage(error),
      );
    setAddress(null);
    load();
  }

  async function run(dryRun: boolean) {
    if (!dryRun && !window.confirm("Send today's due setup reminders now?"))
      return;
    setBusy(dryRun ? "preview" : "send");
    setError(null);
    setResult(null);
    const { data, error } = await sb.functions.invoke("coaching-run", {
      body: { dryRun },
    });
    setBusy(null);
    let r = data as RunResult | null;
    if (error) {
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === "function")
          r = (await ctx.json()) as RunResult;
      } catch {}
      if (!r?.error)
        return setError(
          "The coaching-run function isn't deployed yet. See the setup steps in the PR, then try again.",
        );
    }
    if (r?.error) return setError(r.error);
    setResult(r);
    if (!dryRun) {
      load();
      onChange();
    }
  }

  if (missing)
    return (
      <section className="card text-sm text-bark">
        <h3 className="h-section mb-1 flex items-center gap-2">
          <Icon name="schedule_send" className="text-forest" /> Automatic emails
        </h3>
        Run the coaching-automation database update to turn on automatic setup
        reminders.
      </section>
    );
  if (!s) return null;
  const last = s.last_run;
  return (
    <section className="card space-y-3 text-sm">
      <div className="flex items-center gap-2">
        <Icon name="schedule_send" className="text-forest" />
        <h3 className="h-section flex-1">Automatic emails</h3>
        <button
          type="button"
          role="switch"
          aria-checked={s.auto_send}
          disabled={busy === "toggle"}
          onClick={() => toggle(!s.auto_send)}
          className={`relative h-7 w-12 rounded-full transition ${s.auto_send ? "bg-forest" : "bg-sand-dark"}`}
        >
          <span
            className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${s.auto_send ? "left-6" : "left-1"}`}
          />
          <span className="sr-only">
            Automatic emails {s.auto_send ? "on" : "off"}
          </span>
        </button>
      </div>
      <p className="text-bark">
        {s.auto_send ? "On. " : "Off. "}
        Every morning at about 8:20 AM Eastern, the sign-in, outline,
        courses-and-dogs and first-use reminders that are due go out from
        support@coveytracker.com (one email per person per day, never to
        admins). Check-ins and quiet notes stay yours: they&apos;re listed in a
        summary emailed to {s.digest_to || me?.email || "you"}.
      </p>
      <label className="block">
        <span className="text-xs font-semibold text-bark">
          Mailing address for the email footer
        </span>
        <div className="mt-1 flex gap-2">
          <input
            className="input py-1.5 text-sm"
            placeholder="PO Box 123, Albany, GA 31701"
            maxLength={300}
            value={address ?? s.mailing_address ?? ""}
            onChange={(e) => setAddress(e.target.value)}
          />
          <button
            type="button"
            className="btn-secondary min-h-0 px-3 py-1.5 text-xs"
            disabled={busy === "address" || address === null}
            onClick={saveAddress}
          >
            {busy === "address" ? "Saving…" : "Save"}
          </button>
        </div>
        <span className="mt-1 block text-xs text-bark">
          {s.mailing_address
            ? "Shown at the bottom of every reminder, with an unsubscribe link."
            : "Required by law (CAN-SPAM) before any newsletter goes out; a PO box or registered mailbox is fine."}
        </span>
      </label>
      {s.last_run_at && (
        <p className="text-xs text-bark">
          Last run {when(s.last_run_at)} (
          {last?.source === "cron" ? "daily" : "by hand"}):{" "}
          {last?.sent?.filter((x) => !x.error).length ?? 0} sent
          {last?.sent?.some((x) => x.error)
            ? `, ${last.sent.filter((x) => x.error).length} failed`
            : ""}
          , {last?.manual ?? 0} for you.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-secondary min-h-0 px-3 py-1.5 text-xs"
          disabled={!!busy}
          onClick={() => run(true)}
        >
          <Icon name="preview" className="text-[16px]" />{" "}
          {busy === "preview" ? "Checking…" : "Preview today"}
        </button>
        <button
          className="btn-secondary min-h-0 px-3 py-1.5 text-xs"
          disabled={!!busy}
          onClick={() => run(false)}
        >
          <Icon name="send" className="text-[16px]" />{" "}
          {busy === "send" ? "Sending…" : "Send now"}
        </button>
      </div>
      {error && <p className="text-red-700">{error}</p>}
      {result && (
        <div className="space-y-1 rounded-xl bg-sand p-3 text-xs">
          {result.dryRun ? (
            <>
              <p className="font-semibold">
                Would send {result.wouldSend?.length ?? 0} now:
              </p>
              {result.wouldSend?.map((w) => (
                <p key={w.email}>
                  {w.name} ({w.email}): {stepTitle(w.step)}
                </p>
              ))}
            </>
          ) : (
            <>
              <p className="font-semibold">
                Sent {result.sent?.filter((x) => !x.error).length ?? 0}:
              </p>
              {result.sent?.map((w) => (
                <p key={w.email} className={w.error ? "text-red-700" : ""}>
                  {w.name} ({w.email}): {stepTitle(w.step)}
                  {w.error ? ` · ${w.error}` : ""}
                </p>
              ))}
            </>
          )}
          {!!result.manual?.length && (
            <p className="pt-1 font-semibold">
              Yours to send personally: {result.manual.length}
            </p>
          )}
          {!!result.skipped?.length && (
            <p className="text-bark">
              Skipped:{" "}
              {result.skipped
                .map((k) => `${k.email ?? "no email"} (${k.why})`)
                .join(", ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Beta coaching cadence: who needs a touch now, and the message to send. */
function CoachingTab({
  coaching,
  open,
  onChange,
}: {
  coaching: Coaching[];
  open: (id: string) => void;
  onChange: () => void;
}) {
  const sb = useMemo(() => createClient(), []);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const rows = coaching;
  const needs = rows.filter((c) => c.next || c.quiet);
  const shown = all ? rows : needs;

  async function markSent(c: Coaching, step: string) {
    setBusy(c.tester.key);
    await sb
      .from("admin_access_log")
      .insert({
        action: "coaching sent",
        property_id: c.tester.propertyId,
        detail: { step, email: c.tester.email },
      })
      .then(
        () => {},
        () => {},
      );
    setBusy(null);
    onChange();
  }

  return (
    <div className="space-y-3">
      <AutoEmails onChange={onChange} />
      <div className="card space-y-2 text-sm">
        <p className="text-bark">
          Each tester moves through six touches from the day they&apos;re
          invited: sign in (day 0), outline (1), courses and dogs (3), first use
          (7), check in (14) and season report (30). Steps tick off from their
          data; send the ready message, then tap Mark sent. A step comes due
          again 4 days after a touch if it still isn&apos;t done.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {CADENCE.map((s) => (
            <span key={s.id} className="pill">
              Day {s.day} · {s.title}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            className={`chip ${!all ? "chip-on" : ""}`}
            onClick={() => setAll(false)}
          >
            Needs a touch ({needs.length})
          </button>
          <button
            className={`chip ${all ? "chip-on" : ""}`}
            onClick={() => setAll(true)}
          >
            All testers ({rows.length})
          </button>
        </div>
      </div>
      {shown.length === 0 && (
        <p className="text-sm text-bark">
          {all
            ? "No testers yet. Invite one from the Waitlist tab."
            : "Everyone is on track. Nothing to send right now."}
        </p>
      )}
      <ul className="space-y-2">
        {shown.map((c) => {
          const t = c.tester;
          const action = c.next ? c.next.step.id : c.quiet ? "quiet" : null;
          const msg = action ? coachMessage(action, t) : null;
          return (
            <li key={t.key} className="card space-y-2 p-3 text-sm">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">
                    {t.firstName || t.email || "Tester"}
                    {t.propertyName ? (
                      <span className="font-normal text-bark">
                        {" "}
                        · {t.propertyName}
                      </span>
                    ) : null}
                    {t.role === "member" && (
                      <span className="pill ml-1 align-middle text-[11px]">
                        team
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-bark">
                    {t.email ?? "no email"} · day {c.day}
                    {!t.signedIn
                      ? " · hasn't signed in"
                      : !t.propertyId
                        ? " · no property yet"
                        : ""}
                    {t.lastActivity ? ` · active ${when(t.lastActivity)}` : ""}
                  </div>
                </div>
                {t.propertyId && (
                  <button
                    className="btn-ghost min-h-0 px-2 py-1 text-xs"
                    onClick={() => open(t.propertyId!)}
                  >
                    Account{" "}
                    <Icon name="chevron_right" className="text-[16px]" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {c.steps.map(({ step, status, sentAt }) => (
                  <span
                    key={step.id}
                    className="flex items-center gap-0.5"
                    title={`${step.goal}${sentAt ? ` · sent ${when(sentAt)}` : ""}`}
                  >
                    <Icon
                      name={STEP_STYLE[status][0]}
                      className={`text-[16px] ${STEP_STYLE[status][1]}`}
                    />
                    <span className={status === "upcoming" ? "text-bark" : ""}>
                      {step.title}
                    </span>
                  </span>
                ))}
              </div>
              {msg && action && (
                <div
                  className={`space-y-2 rounded-xl p-3 ${c.next?.status === "overdue" ? "bg-red-50" : c.next ? "bg-covey/10" : "bg-sand"}`}
                >
                  <p className="font-semibold">
                    {c.next
                      ? `${c.next.followUp ? "Follow up" : "Send"}: ${c.next.step.title}${c.next.status === "overdue" ? " (overdue)" : ""}`
                      : `Quiet for ${c.day >= 10 ? "10+" : c.day} days: send a personal note`}
                  </p>
                  <details>
                    <summary className="cursor-pointer text-xs text-bark">
                      Message
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap rounded-lg bg-white p-2 text-xs">
                      {msg.text}
                    </p>
                  </details>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="btn-secondary min-h-0 px-3 py-1.5 text-xs"
                      onClick={() =>
                        navigator.clipboard?.writeText(msg.text).then(
                          () => (
                            setCopied(t.key),
                            setTimeout(() => setCopied(null), 2000)
                          ),
                          () => {},
                        )
                      }
                    >
                      <Icon name="content_copy" className="text-[16px]" />{" "}
                      {copied === t.key ? "Copied" : "Copy text"}
                    </button>
                    {t.email && (
                      <a
                        className="btn-secondary min-h-0 px-3 py-1.5 text-xs"
                        href={`mailto:${t.email}?subject=${encodeURIComponent(msg.subject)}&body=${encodeURIComponent(msg.body)}`}
                      >
                        <Icon name="mail" className="text-[16px]" /> Email
                      </a>
                    )}
                    <button
                      className="btn-primary min-h-0 px-3 py-1.5 text-xs"
                      disabled={busy === t.key}
                      onClick={() => markSent(c, action)}
                    >
                      <Icon name="done" className="text-[16px]" />{" "}
                      {busy === t.key ? "Saving…" : "Mark sent"}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AccountsTab({
  accounts,
  open,
}: {
  accounts: ReturnType<typeof accountSummaries>;
  open: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const shown = accounts.filter((a) =>
    `${a.name} ${a.ownerEmail ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div className="space-y-3">
      <input
        className="input"
        type="search"
        placeholder="Search plantations or owners"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {shown.length === 0 && (
        <p className="text-sm text-bark">No plantations yet.</p>
      )}
      <ul className="space-y-2">
        {shown.map((a) => (
          <li key={a.id}>
            <button
              onClick={() => open(a.id)}
              className="card block w-full p-3 text-left hover:border-forest/40"
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">
                    {a.name}
                    {a.kind !== "property" && (
                      <span className="ml-1.5 rounded-full bg-sand-dark px-2 py-0.5 text-[11px] font-semibold text-bark">
                        {PLACE_KINDS[a.kind as PlaceKind]?.short ?? a.kind}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-bark">
                    {a.ownerEmail ?? "owner unknown"}
                  </div>
                </div>
                <span className="text-xs text-bark">
                  {a.lastActivity
                    ? `active ${when(a.lastActivity)}`
                    : "no activity"}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sand-dark">
                <div
                  className="h-full rounded-full bg-forest"
                  style={{ width: `${(a.setupDone / a.setupTotal) * 100}%` }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-bark">
                <span>
                  Setup {a.setupDone}/{a.setupTotal}
                </span>
                {a.offerQualified ? (
                  <span className="font-semibold text-forest">
                    Beta offer earned
                  </span>
                ) : (
                  <span>
                    Beta offer {Math.min(a.offerCurrent, 8)}/8 wks
                    {a.setupComplete ? "" : " · setup to finish"}
                  </span>
                )}
                <span>
                  Team {a.team}
                  {a.invites ? ` (+${a.invites} invited)` : ""}
                </span>
                <span>{n(a.courses, "course")}</span>
                <span>{n(a.dogs, "dog")}</span>
                <span>{n(a.hunts, "hunt")}</span>
                <span>{n(a.marks, "mark")}</span>
                {a.scouting > 0 && <span>{n(a.scouting, "scout note")}</span>}
                {!a.seasonConfirmed && (
                  <span className="text-amber-700">season not confirmed</span>
                )}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AccountDetail({
  data,
  id,
  back,
  summary,
  onDeleted,
}: {
  data: Data;
  id: string;
  back: () => void;
  summary?: ReturnType<typeof accountSummaries>[number];
  onDeleted: () => void;
}) {
  const p = data.properties.find((x) => x.id === id);
  if (!p || !summary)
    return (
      <div className="space-y-2">
        <button className="btn-ghost" onClick={back}>
          <Icon name="arrow_back" /> Accounts
        </button>
        <p className="text-sm text-bark">That plantation wasn&apos;t found.</p>
      </div>
    );
  const email = new Map(data.users.map((u) => [u.id, u.email]));
  const courses = data.courses.filter((c) => c.property_id === id);
  const courseName = (cid: string | null) =>
    courses.find((c) => c.id === cid)?.name ?? "—";
  const hunts = data.hunts.filter((h) => h.property_id === id);
  const team = data.members.filter((m) => m.property_id === id);
  const invites = data.invites.filter((i) => i.property_id === id);
  const counts = data.counts.filter((c) => c.property_id === id);
  return (
    <div className="space-y-3">
      <button className="btn-ghost min-h-0 px-2 py-1" onClick={back}>
        <Icon name="arrow_back" /> Accounts
      </button>
      <section className="card space-y-1">
        <h2 className="font-display text-2xl">{p.name}</h2>
        <p className="text-sm text-bark">
          Owner {summary.ownerEmail ?? "unknown"} · created {when(p.created_at)}{" "}
          · last activity {when(summary.lastActivity)}
        </p>
        <p className="text-sm text-bark">
          {p.lat != null
            ? `${p.lat.toFixed(4)}, ${p.lng?.toFixed(4)}`
            : "no location"}{" "}
          ·{" "}
          {p.hunting_season
            ? `${p.hunting_season.type} season ${p.hunting_season.start} – ${p.hunting_season.end} (${p.hunting_season.season})`
            : "season not set"}
        </p>
        <p className="text-sm">
          Setup {summary.setupDone}/{summary.setupTotal} ·{" "}
          {n(summary.hunts, "hunt")} · {n(summary.marks, "mark")} ·{" "}
          {n(summary.scouting, "scout note")} ·{" "}
          {n(summary.counts, "covey count")}
        </p>
      </section>
      <SupportPanel
        propertyId={id}
        propertyName={p.name}
        ownerEmail={summary.ownerEmail ?? null}
        email={email}
      />
      <DeleteBox
        what="place"
        confirmText={p.name}
        summary={`Deletes ${p.name} and everything recorded on it: ${n(summary.hunts, "hunt")}, ${n(summary.marks + summary.scouting, "mark")}, ${n(summary.counts, "covey count")}, its courses, dogs that live here, team and invites. People on the team keep their sign-ins.`}
        run={(sb) => sb.rpc("admin_delete_property", { p_property: id })}
        onDone={onDeleted}
      />
      <div className="grid gap-3 md:grid-cols-2">
        <section className="card space-y-1 text-sm">
          <h3 className="h-section">Team</h3>
          {team.map((m) => (
            <div key={m.user_id} className="flex justify-between gap-2">
              <span className="truncate">
                {email.get(m.user_id) ?? m.user_id}
              </span>
              <span className="pill">{m.role}</span>
            </div>
          ))}
          {invites.map((i) => (
            <div key={i.email} className="flex justify-between gap-2 text-bark">
              <span className="truncate">{i.email}</span>
              <span className="pill">invited · {i.role}</span>
            </div>
          ))}
        </section>
        <section className="card space-y-1 text-sm">
          <h3 className="h-section">Courses and dogs</h3>
          {courses.length === 0 && <p className="text-bark">No courses.</p>}
          {courses.map((c) => (
            <div key={c.id} className="flex justify-between gap-2">
              <span>{c.name}</span>
              <span className="text-bark">
                {c.acres ? formatAcres(c.acres) : ""}{" "}
                {c.boundary?.length ? "· drawn" : "· not drawn"}
              </span>
            </div>
          ))}
          <p className="pt-1 text-bark">
            Dogs:{" "}
            {data.dogs
              .filter((d) => d.property_id === id)
              .map((d) => d.name + (d.active ? "" : " (retired)"))
              .join(", ") || "none"}
          </p>
        </section>
      </div>
      <section className="card space-y-1 text-sm">
        <h3 className="h-section">Recent hunts</h3>
        {hunts.length === 0 && <p className="text-bark">No hunts yet.</p>}
        {hunts.slice(0, 10).map((h) => (
          <div key={h.id} className="flex justify-between gap-2">
            <span>
              {h.date} · {courseName(h.course_id)}
            </span>
            <span className="text-bark">
              {h.total_coveys_seen ?? 0} coveys · {h.hours_spent ?? 0} h ·{" "}
              {email.get(h.created_by ?? "") ?? ""}
            </span>
          </div>
        ))}
      </section>
      <section className="card space-y-1 text-sm">
        <h3 className="h-section">Fall covey counts</h3>
        {counts.length === 0 && <p className="text-bark">None logged.</p>}
        {counts.slice(0, 10).map((c, i) => (
          <div key={i} className="flex justify-between">
            <span>{c.date}</span>
            <span className="text-bark">
              {c.coveys_heard ?? 0} coveys heard
            </span>
          </div>
        ))}
      </section>
      <p className="text-xs text-bark">
        Viewing this account was recorded in the admin access log.
      </p>
    </div>
  );
}

/** Open the account in the app: view only any time, or with support access (temporary manager). */
function SupportPanel({
  propertyId,
  propertyName,
  ownerEmail,
  email,
}: {
  propertyId: string;
  propertyName: string;
  ownerEmail: string | null;
  email: Map<string, string>;
}) {
  const sb = useMemo(() => createClient(), []);
  const [me, setMe] = useState<string | null>(null);
  const [rows, setRows] = useState<SupportSessionRow[] | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: auth }, res] = await Promise.all([
      sb.auth.getUser(),
      sb
        .from("support_sessions")
        .select("*")
        .eq("property_id", propertyId)
        .order("started_at", { ascending: false })
        .limit(20),
    ]);
    setMe(auth.user?.id ?? null);
    if (res.error) {
      setRows([]);
      if (
        /support_sessions|schema cache|does not exist/i.test(res.error.message)
      )
        setError(
          "Run the support-access database update to turn on support access.",
        );
      return;
    }
    setRows((res.data ?? []) as SupportSessionRow[]);
  }, [sb, propertyId]);

  useEffect(() => {
    load();
  }, [load]);

  const now = Date.now();
  const mine = activeSession(
    (rows ?? []).filter((r) => r.admin_id === me),
    now,
  );

  function open(mode: "view" | "support") {
    writeSupport(
      mode === "support" && mine
        ? {
            propertyId,
            propertyName,
            mode,
            sessionId: mine.id,
            expiresAt: mine.expires_at,
          }
        : { propertyId, propertyName, mode: "view" },
    );
    void sb
      .from("admin_access_log")
      .insert({
        action:
          mode === "view" ? "view as (read only)" : "open with support access",
        property_id: propertyId,
      })
      .then(
        () => {},
        () => {},
      );
    window.location.href = "/home";
  }

  async function start() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { data, error } = await sb.functions.invoke("support-access", {
      body: { property_id: propertyId, reason: reason.trim() || null },
    });
    if (!error && (data as { ok?: boolean } | null)?.ok) {
      const d = data as { emailed?: boolean; expires_at: string };
      setNotice(
        `Support access is on until ${untilLabel(d.expires_at)}. ${d.emailed ? `We emailed ${ownerEmail ?? "the owner"}.` : "The owner will see it on Home."}`,
      );
      setBusy(false);
      setReason("");
      return load();
    }
    let detail = "";
    try {
      const ctx = (error as { context?: Response } | null)?.context;
      if (ctx && typeof ctx.json === "function")
        detail = ((await ctx.json()) as { error?: string }).error ?? "";
    } catch {}
    if (detail && !/not found|failed to send a request/i.test(detail)) {
      setBusy(false);
      setError(detail);
      return load();
    }
    // The support-access function isn't deployed: turn it on directly and email the owner from your mail app.
    const rec = await sb.rpc("admin_start_support", {
      p_property: propertyId,
      p_reason: reason.trim() || null,
      p_days: 7,
    });
    setBusy(false);
    if (rec.error)
      return setError(
        /admin_start_support|schema cache/.test(rec.error.message)
          ? "Run the support-access database update first."
          : errorMessage(rec.error),
      );
    const r = (
      rec.data as
        | {
            expires_at: string;
            owner_email: string | null;
            owner_name: string | null;
            property_name: string;
          }[]
        | null
    )?.[0];
    if (r?.owner_email) {
      const mail = supportNoticeEmail({
        ownerName: r.owner_name ?? "",
        propertyName: r.property_name,
        expiresAt: r.expires_at,
        reason: reason.trim() || null,
      });
      window.location.href = `mailto:${r.owner_email}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
    }
    setNotice(
      `Support access is on until ${r ? untilLabel(r.expires_at) : "next week"}. Automatic email isn't set up yet, so your email app opened with a note to the owner.`,
    );
    setReason("");
    load();
  }

  async function end(id: string) {
    setBusy(true);
    setError(null);
    const { error } = await sb.rpc("end_support", { p_session: id });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    setNotice("Support access ended.");
    load();
  }

  return (
    <section className="card space-y-3 text-sm">
      <h3 className="h-section flex items-center gap-2">
        <Icon name="support_agent" className="text-covey" /> Help this account
      </h3>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => open("view")}
        >
          <Icon name="visibility" /> Open in app · view only
        </button>
        {mine && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => open("support")}
          >
            <Icon name="edit" /> Open in app · make changes
          </button>
        )}
      </div>
      {mine ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-covey/10 p-3">
          <span className="min-w-0 flex-1">
            <strong>Support access is on</strong> until{" "}
            {untilLabel(mine.expires_at)} ({timeLeft(mine.expires_at, now)}).
            {mine.reason ? ` Reason: ${mine.reason}` : ""}
          </span>
          <button
            type="button"
            className="btn-ghost min-h-0 px-3 py-1.5"
            disabled={busy}
            onClick={() => end(mine.id)}
          >
            End support access
          </button>
        </div>
      ) : (
        <div className="space-y-2 rounded-xl border border-line p-3">
          <p className="text-bark">
            To make changes for the owner, turn on support access. You&apos;ll
            act as a manager for 7 days (no deleting the property or changing
            its owner). The owner is emailed, sees it on Home and can end it any
            time.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              className="input min-w-[12rem] flex-1 py-1.5"
              placeholder="What you're helping with (shown to the owner)"
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
            />
            <button
              type="button"
              className="btn-primary min-h-0 py-1.5"
              disabled={busy || rows == null}
              onClick={start}
            >
              <Icon name="key" />{" "}
              {busy ? "Turning on…" : "Turn on support access"}
            </button>
          </div>
        </div>
      )}
      {notice && <p className="text-forest">{notice}</p>}
      {error && <p className="text-red-700">{error}</p>}
      {rows && rows.length > 0 && (
        <details>
          <summary className="cursor-pointer text-bark">
            Support access history ({rows.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap justify-between gap-2 text-bark"
              >
                <span>
                  {when(r.started_at)} · {email.get(r.admin_id) ?? "admin"}
                  {r.reason ? ` · ${r.reason}` : ""}
                </span>
                <span>
                  {r.ended_at
                    ? `ended ${when(r.ended_at)}${r.ended_by && r.ended_by !== r.admin_id ? ` by ${email.get(r.ended_by) ?? "the owner"}` : ""}`
                    : new Date(r.expires_at).getTime() > now
                      ? "on"
                      : "expired"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function UsersTab({
  users,
  waitlist,
  sent,
  admins,
  open,
  onChange,
}: {
  users: ReturnType<typeof userSummaries>;
  waitlist: WaitlistRow[];
  sent: SentRow[];
  admins: PlatformAdminRow[];
  open: (id: string) => void;
  onChange: () => void;
}) {
  const [q, setQ] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setMe(data.user?.id ?? null));
  }, []);
  const adminIds = new Set(admins.map((a) => a.user_id));
  const shown = users.filter((u) =>
    u.email.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div className="space-y-3">
      <input
        className="input"
        type="search"
        placeholder="Search by email"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="card divide-y divide-line p-0">
        {shown.map((u) => (
          <li key={u.id} className="px-3 py-2.5 text-sm">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">
                {u.email}
              </span>
              {adminIds.has(u.id) && (
                <span className="pill bg-ink text-white">admin</span>
              )}
              {!adminIds.has(u.id) && u.id !== me && (
                <button
                  type="button"
                  className="p-1 text-bark hover:text-red-700"
                  aria-label={`Delete ${u.email}`}
                  onClick={() => setDeleting(deleting === u.id ? null : u.id)}
                >
                  <Icon name="delete" className="text-[20px]" />
                </button>
              )}
            </div>
            <div className="text-xs text-bark">
              Joined {when(u.created_at)} · last seen {when(u.lastSeen)}
            </div>
            {!u.last_sign_in_at && !adminIds.has(u.id) && (
              <NotSignedIn
                email={u.email}
                waitlist={waitlist}
                sent={sent}
                onChange={onChange}
              />
            )}
            <div className="mt-1 flex flex-wrap gap-1">
              {u.properties.length === 0 ? (
                <span className="text-xs text-amber-700">No property yet</span>
              ) : (
                u.properties.map((p) => (
                  <button
                    key={p.id}
                    className="chip min-h-0 px-2 py-0.5 text-xs"
                    onClick={() => open(p.id)}
                  >
                    {p.name} · {p.role}
                  </button>
                ))
              )}
            </div>
            {deleting === u.id && (
              <DeleteBox
                what="person"
                confirmText={u.email}
                summary={(() => {
                  const owned = u.properties
                    .filter((p) => p.role === "owner")
                    .map((p) => p.name);
                  return `Deletes ${u.email}'s sign-in${owned.length ? ` and the place${owned.length === 1 ? "" : "s"} they own (${owned.join(", ")}) with everything recorded there` : ""}, their memberships, invites and waitlist entry, and kennels nobody else belongs to.`;
                })()}
                run={(sb) => sb.rpc("admin_delete_user", { p_user: u.id })}
                onDone={() => (setDeleting(null), onChange())}
                onCancel={() => setDeleting(null)}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function NotSignedIn({
  email,
  waitlist,
  sent,
  onChange,
}: {
  email: string;
  waitlist: WaitlistRow[];
  sent: SentRow[];
  onChange: () => void;
}) {
  const touches = touchesFor(email, waitlist, sent);
  const [saving, setSaving] = useState(false);
  // For a note sent some other way (from the phone's mail app, a text, a call).
  async function markSent() {
    setSaving(true);
    await createClient()
      .from("admin_access_log")
      .insert({
        action: "coaching sent",
        detail: { step: NOTE_STEP.signin, email, via: "note" },
      })
      .then(
        () => {},
        () => {},
      );
    setSaving(false);
    onChange();
  }
  return (
    <div className="mt-1.5 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 font-semibold">
          Asked for a sign-in code · hasn&apos;t entered it
        </span>
        <Link
          href={sendNotePath("signin", email)}
          className="btn-secondary min-h-0 px-2.5 py-1 text-xs"
        >
          <Icon name="mail" className="text-[16px]" /> Send a sign-in note
        </Link>
        <button
          type="button"
          className="text-xs font-semibold text-forest"
          disabled={saving}
          onClick={markSent}
        >
          {saving ? "Saving…" : "Mark sent"}
        </button>
      </div>
      <ul className="mt-1.5 space-y-0.5">
        {touches.length === 0 ? (
          <li>No emails from us yet besides the sign-in code.</li>
        ) : (
          touches.map((t, i) => (
            <li key={i}>
              {when(t.at)} · {t.what}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

function ActivityTab({
  alerts,
  onChange,
}: {
  alerts: AdminAlert[];
  onChange: () => void;
}) {
  const sb = useMemo(() => createClient(), []);
  const [filter, setFilter] = useState<"action" | "all">("action");
  const [settings, setSettings] = useState<{
    alerts_on: boolean;
    alerts_to: string | null;
    digest_to: string | null;
  } | null>(null);
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const missing = alerts.length === 0 && settings === null;

  useEffect(() => {
    sb.from("coaching_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (!data || !("alerts_on" in data)) return;
        const d = data as {
          alerts_on: boolean;
          alerts_to: string | null;
          digest_to: string | null;
        };
        setSettings(d);
        setTo(d.alerts_to ?? "");
      });
  }, [sb]);

  async function save(patch: {
    alerts_on?: boolean;
    alerts_to?: string | null;
  }) {
    setMsg(null);
    const { error } = await sb
      .from("coaching_settings")
      .update(patch)
      .eq("id", 1);
    if (error) return setMsg(errorMessage(error));
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setMsg("Saved.");
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    const { data, error } = await sb.functions.invoke("admin-alerts", {
      body: { test: true },
    });
    setBusy(false);
    let r = data as { ok?: boolean; to?: string; error?: string } | null;
    if (error) {
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === "function") r = await ctx.json();
      } catch {}
      if (!r?.error)
        return setMsg(
          "The admin-alerts function isn't deployed yet. See the setup steps, then try again.",
        );
    }
    setMsg(r?.error ?? `Test sent to ${r?.to}.`);
  }

  async function markSeen(ids: string[]) {
    if (!ids.length) return;
    await sb
      .from("admin_alerts")
      .update({ seen_at: new Date().toISOString() })
      .in("id", ids);
    onChange();
  }

  const shown = alerts.filter((a) => filter === "all" || needsAction(a));
  const unseen = shown.filter((a) => !a.seen_at);
  return (
    <div className="space-y-4">
      <section className="card space-y-2 text-sm">
        <h3 className="h-section flex items-center gap-2">
          <Icon name="mark_email_unread" className="text-forest" /> Email alerts
        </h3>
        {settings === null ? (
          <p className="text-bark">
            Run the admin-alerts database update to get an email within about 5
            minutes of every signup, question, story, new place, first sign-in
            and stuck sign-in.
          </p>
        ) : (
          <>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.alerts_on}
                onChange={(e) => save({ alerts_on: e.target.checked })}
              />
              Email me new activity (checked every 5 minutes, one email per
              batch)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                className="input min-w-0 flex-1"
                type="email"
                placeholder={settings.digest_to ?? "Your email"}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label="Send alerts to"
              />
              <button
                className="btn-secondary min-h-0 px-3 py-2 text-sm"
                onClick={() => save({ alerts_to: to.trim() || null })}
              >
                Save
              </button>
              <button
                className="btn-secondary min-h-0 px-3 py-2 text-sm"
                disabled={busy}
                onClick={test}
              >
                <Icon name="send" className="text-[18px]" />{" "}
                {busy ? "Sending…" : "Send a test"}
              </button>
            </div>
            <p className="text-xs text-bark">
              Blank sends to the coaching summary address, or the admin who
              turned coaching on.
            </p>
          </>
        )}
        {msg && <p className="text-xs text-forest">{msg}</p>}
      </section>

      <div className="flex flex-wrap items-center gap-1">
        {(["action", "all"] as const).map((f) => (
          <button
            key={f}
            className={`chip min-h-0 px-2.5 py-1 text-xs ${filter === f ? "chip-on" : ""}`}
            onClick={() => setFilter(f)}
          >
            {f === "action" ? "Needs a person" : "Everything"}
          </button>
        ))}
        {unseen.length > 0 && (
          <button
            className="ml-auto text-xs font-semibold text-forest"
            onClick={() => markSeen(unseen.map((a) => a.id))}
          >
            Mark {unseen.length} seen
          </button>
        )}
      </div>
      {shown.length === 0 && (
        <p className="text-sm text-bark">
          {missing ? "No activity yet." : "Nothing here right now."}
        </p>
      )}
      <ul className="card divide-y divide-line p-0">
        {shown.map((a) => {
          const k = ALERT_KINDS[a.kind] ?? ALERT_KINDS.account;
          return (
            <li
              key={a.id}
              className={`px-3 py-2.5 text-sm ${a.seen_at ? "opacity-70" : ""}`}
            >
              <div className="flex items-start gap-2">
                <Icon name={k.icon} className={`text-[20px] ${k.tone}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {!a.seen_at && (
                      <span className="mr-1 inline-block h-2 w-2 rounded-full bg-covey" />
                    )}
                    {a.title}
                  </div>
                  <div className="text-xs text-bark">
                    {k.label} · {when(a.created_at)}
                    {a.emailed_at ? " · emailed" : ""}
                  </div>
                  {a.body && (
                    <p className="mt-1 whitespace-pre-line text-xs text-ink">
                      {a.body}
                    </p>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {a.email &&
                      (() => {
                        const note = noteKindFor(a.kind);
                        return note ? (
                          <Link
                            href={sendNotePath(note, a.email, a.id)}
                            className="chip min-h-0 px-2 py-0.5 text-xs"
                          >
                            <Icon name="mail" className="text-[16px]" />{" "}
                            {NOTE_LABEL[note]}
                          </Link>
                        ) : (
                          <a
                            href={`mailto:${a.email}`}
                            className="chip min-h-0 px-2 py-0.5 text-xs"
                          >
                            <Icon name="mail" className="text-[16px]" /> Email
                          </a>
                        );
                      })()}
                    {a.link && (
                      <Link
                        href={a.link}
                        className="chip min-h-0 px-2 py-0.5 text-xs"
                      >
                        <Icon name="open_in_new" className="text-[16px]" /> Open
                      </Link>
                    )}
                    {!a.seen_at && (
                      <button
                        className="chip min-h-0 px-2 py-0.5 text-xs"
                        onClick={() => markSeen([a.id])}
                      >
                        <Icon name="done" className="text-[16px]" /> Seen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TroubleTab({
  groups,
  drops,
  open,
}: {
  groups: ReturnType<typeof groupEvents>;
  drops: ReturnType<typeof dropoffs>;
  open: (id: string) => void;
}) {
  const [kind, setKind] = useState<string>("all");
  const shown = groups.filter((g) => kind === "all" || g.kind === kind);
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="flex flex-wrap gap-1">
          {["all", "error", "stuck_upload", "auth_failed"].map((k) => (
            <button
              key={k}
              className={`chip min-h-0 px-2.5 py-1 text-xs ${kind === k ? "chip-on" : ""}`}
              onClick={() => setKind(k)}
            >
              {k === "all"
                ? "All"
                : k === "error"
                  ? "Errors"
                  : k === "stuck_upload"
                    ? "Stuck uploads"
                    : "Sign-in failures"}
            </button>
          ))}
        </div>
        {shown.length === 0 && (
          <p className="text-sm text-bark">Nothing reported. </p>
        )}
        {shown.map((g, i) => (
          <div key={i} className="card space-y-1 p-3 text-sm">
            <div className="flex items-start gap-2">
              <span className="pill shrink-0">{g.kind.replace("_", " ")}</span>
              <span className="min-w-0 flex-1 break-words font-medium">
                {g.message || "(no message)"}
              </span>
            </div>
            <div className="text-xs text-bark">
              {g.count}× · {g.users} user{g.users === 1 ? "" : "s"} · last{" "}
              {when(g.lastSeen)} · first {when(g.firstSeen)}
            </div>
            {g.pages.length > 0 && (
              <div className="text-xs text-bark">
                Pages: {g.pages.join(", ")}
              </div>
            )}
            {g.devices.length > 0 && (
              <div className="text-xs text-bark">
                Devices: {g.devices.join("; ")}
              </div>
            )}
          </div>
        ))}
      </section>
      <section className="card space-y-2 text-sm">
        <h2 className="h-section">Where people stall</h2>
        <div>
          <div className="font-semibold">
            Signed up but no property ({drops.noProperty.length})
          </div>
          {drops.noProperty.slice(0, 20).map((u) => (
            <div key={u.id} className="text-bark">
              {u.email} · joined {when(u.created_at)}
            </div>
          ))}
        </div>
        <div>
          <div className="font-semibold">
            Property but nothing logged ({drops.noActivity.length})
          </div>
          {drops.noActivity.slice(0, 20).map((a) => (
            <button
              key={a.id}
              className="block text-left text-forest underline"
              onClick={() => open(a.id)}
            >
              {a.name} · {a.ownerEmail ?? ""}
            </button>
          ))}
        </div>
        <div>
          <div className="font-semibold">
            Setup less than half done ({drops.stalledSetup.length})
          </div>
          {drops.stalledSetup.slice(0, 20).map((a) => (
            <button
              key={a.id}
              className="block text-left text-forest underline"
              onClick={() => open(a.id)}
            >
              {a.name} · {a.setupDone}/{a.setupTotal}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function QuestionsTab({
  tickets,
  properties,
  onChange,
}: {
  tickets: SupportTicketRow[];
  properties: AdminProperty[];
  onChange: () => void;
}) {
  const sb = useMemo(() => createClient(), []);
  const [status, setStatus] = useState<string>("active");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const names = new Map(properties.map((p) => [p.id, p.name]));
  const shown = tickets.filter((t) =>
    status === "active"
      ? t.status === "new" || t.status === "open"
      : status === "all"
        ? true
        : t.status === status,
  );

  async function update(t: SupportTicketRow, patch: Partial<SupportTicketRow>) {
    setBusy(t.id);
    setError(null);
    const { error } = await sb
      .from("support_tickets")
      .update(patch)
      .eq("id", t.id);
    setBusy(null);
    if (error) return setError(errorMessage(error));
    onChange();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        {[
          ["active", "New + open"],
          ["answered", "Answered"],
          ["closed", "Closed"],
          ["all", "All"],
        ].map(([v, l]) => (
          <button
            key={v}
            className={`chip min-h-0 px-2.5 py-1 text-xs ${status === v ? "chip-on" : ""}`}
            onClick={() => setStatus(v)}
          >
            {l}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {shown.length === 0 && (
        <p className="text-sm text-bark">No questions here.</p>
      )}
      {shown.map((t) => {
        const subject = encodeURIComponent("Re: your CoveyTracker question");
        const body = encodeURIComponent(
          `\n\n---\nYou wrote on ${new Date(t.created_at).toLocaleDateString()}:\n${t.message}`,
        );
        return (
          <article
            key={t.id}
            className={`card space-y-2 p-3 text-sm ${t.topic === "research" ? "border-forest/40" : ""}`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`pill ${t.status === "new" ? "bg-covey text-white" : ""}`}
              >
                {t.status}
              </span>
              <span className="pill">
                {TOPICS.find(([v]) => v === t.topic)?.[1]}
              </span>
              <span className="ml-auto text-xs text-bark">
                {when(t.created_at)}
              </span>
            </div>
            <div className="font-semibold">
              {t.name ? `${t.name} · ` : ""}
              <a
                className="text-forest underline"
                href={`mailto:${t.email}?subject=${subject}&body=${body}`}
              >
                {t.email}
              </a>
            </div>
            <p className="whitespace-pre-wrap">{t.message}</p>
            <p className="text-xs text-bark">
              {t.page ? `From ${t.page}` : ""} {t.device ? `· ${t.device}` : ""}{" "}
              {t.property_id
                ? `· ${names.get(t.property_id) ?? "property"}`
                : ""}
            </p>
            <textarea
              className="input text-sm"
              rows={2}
              placeholder="Internal notes"
              value={notes[t.id] ?? t.admin_notes ?? ""}
              onChange={(e) =>
                setNotes((n) => ({ ...n, [t.id]: e.target.value }))
              }
            />
            <div className="flex flex-wrap gap-2">
              <a
                className="btn-primary min-h-0 px-3 py-1.5 text-xs"
                href={`mailto:${t.email}?subject=${subject}&body=${body}`}
                onClick={() =>
                  t.status === "new" && update(t, { status: "open" })
                }
              >
                <Icon name="reply" className="text-[16px]" /> Reply by email
              </a>
              {(notes[t.id] ?? t.admin_notes ?? "") !==
                (t.admin_notes ?? "") && (
                <button
                  className="btn-secondary min-h-0 px-3 py-1.5 text-xs"
                  disabled={busy === t.id}
                  onClick={() => update(t, { admin_notes: notes[t.id] })}
                >
                  Save notes
                </button>
              )}
              {(["open", "answered", "closed"] as const)
                .filter((s) => s !== t.status)
                .map((s) => (
                  <button
                    key={s}
                    className="btn-ghost min-h-0 px-2 py-1.5 text-xs"
                    disabled={busy === t.id}
                    onClick={() => update(t, { status: s })}
                  >
                    Mark {s}
                  </button>
                ))}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function WaitlistTab({
  rows,
  signedUp,
  onChange,
}: {
  rows: WaitlistRow[];
  /** Emails that already have an account (lowercase). */
  signedUp: Set<string>;
  onChange: () => void;
}) {
  const sb = useMemo(() => createClient(), []);
  const [show, setShow] = useState<"waiting" | "invited" | "all">("waiting");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", note: "" });
  const shown = rows.filter((r) =>
    show === "waiting"
      ? !r.invited_at
      : show === "invited"
        ? !!r.invited_at
        : true,
  );
  const roles: Record<string, string> = {
    owner: "Owner",
    manager: "Manager",
    dog_man: "Dog man",
    hunter: "Hunter",
    other: "Other",
  };

  const log = (action: string, email: string) =>
    sb.from("admin_access_log").insert({ action, detail: { email } });

  /** Take an invite back: the address can no longer create an account (the invite-only sign-up check needs invited_at). */
  async function cancelInvite(r: WaitlistRow) {
    if (
      !confirm(
        `Cancel the invite to ${r.email}? They won't be able to sign up with it.`,
      )
    )
      return;
    setBusy(r.email);
    setError(null);
    setNotice(null);
    const { error } = await sb
      .from("waitlist")
      .update({ invited_at: null })
      .eq("id", r.id);
    setBusy(null);
    if (error) return setError(errorMessage(error));
    await log("cancel invite", r.email);
    setNotice(`Invite to ${r.email} cancelled.`);
    onChange();
  }

  /** Remove someone from the waitlist entirely (a wrong address, a test entry). */
  async function remove(r: WaitlistRow) {
    if (!confirm(`Remove ${r.email} from the waitlist?`)) return;
    setBusy(r.email);
    setError(null);
    setNotice(null);
    const { data, error } = await sb
      .from("waitlist")
      .delete()
      .eq("id", r.id)
      .select("id");
    setBusy(null);
    if (error || !data?.length)
      return setError(
        error
          ? errorMessage(error)
          : "Removing needs a one-time database update (waitlist_admin_delete). You can cancel the invite instead.",
      );
    await log("remove from waitlist", r.email);
    setNotice(`${r.email} removed from the waitlist.`);
    onChange();
  }

  /** Record the invite and send the branded email (send-invite function). If that function isn't set up yet,
   * record it directly and open the admin's email app with the plain invite instead. */
  async function invite(
    email: string,
    name: string,
    note = "",
  ): Promise<boolean> {
    setBusy(email);
    setError(null);
    setNotice(null);
    const { data, error } = await sb.functions.invoke("send-invite", {
      body: { email, name, note },
    });
    setBusy(null);
    if (!error && (data as { ok?: boolean } | null)?.ok) {
      setNotice(`Invite sent to ${email}.`);
      onChange();
      return true;
    }
    // Function missing or not deployed yet: fall back to recording + mailto.
    let detail = "";
    try {
      const ctx = (error as { context?: Response } | null)?.context;
      if (ctx && typeof ctx.json === "function")
        detail = ((await ctx.json()) as { error?: string }).error ?? "";
    } catch {}
    if (detail && !/not found|failed to send a request/i.test(detail)) {
      setError(detail);
      if (/recorded/i.test(detail)) onChange();
      return false;
    }
    const rec = await sb.rpc("admin_invite_tester", {
      p_email: email,
      p_name: name || null,
    });
    if (rec.error) {
      setError(
        /admin_invite_tester|schema cache/.test(rec.error.message)
          ? "Run the beta-invites database update first."
          : errorMessage(rec.error),
      );
      return false;
    }
    const mail = inviteEmail(name);
    const body = note
      ? `${mail.body.replace(/\n\nThe CoveyTracker team$/, "")}\n\n${note}\n\nThe CoveyTracker team`
      : mail.body;
    window.location.href = `mailto:${email}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(body)}`;
    setNotice(
      `Invite recorded for ${email}. Automatic email isn't set up yet, so your email app opened with the invite.`,
    );
    onChange();
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const email = form.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter a valid email.");
    if (await invite(email, form.name.trim(), form.note.trim()))
      setForm({ name: "", email: "", note: "" });
  }

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="card space-y-2 p-3">
        <h3 className="font-semibold">Invite a tester</h3>
        <p className="text-xs text-bark">
          Lets this email create an account and sends a CoveyTracker invite with
          sign-in steps. No waiting list needed. To add someone to your own
          property instead, use Manage → Team.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className="input py-2 text-sm"
            placeholder="Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            maxLength={120}
          />
          <input
            className="input py-2 text-sm"
            type="email"
            required
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            autoCapitalize="off"
          />
        </div>
        <textarea
          className="input py-2 text-sm"
          rows={2}
          maxLength={1500}
          placeholder="Personal note (optional), e.g. Thanks for helping us test this season."
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
        />
        <button
          className="btn-primary min-h-0 w-full py-2 text-sm sm:w-auto"
          disabled={!!busy}
        >
          <Icon name="send" className="text-[18px]" />{" "}
          {busy === form.email.trim().toLowerCase()
            ? "Sending…"
            : "Send invite"}
        </button>
      </form>
      {notice && (
        <p className="flex items-start gap-1 rounded-xl bg-forest-light p-3 text-sm text-forest-dark">
          <Icon name="check_circle" className="text-[18px]" /> {notice}
        </p>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <SignupSources rows={rows} />
      <div className="flex flex-wrap gap-1">
        {(
          [
            ["waiting", "Not invited"],
            ["invited", "Invited"],
            ["all", "All"],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            className={`chip min-h-0 px-2.5 py-1 text-xs ${show === v ? "chip-on" : ""}`}
            onClick={() => setShow(v)}
          >
            {l}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="text-sm text-bark">Nobody here.</p>}
      {shown.map((r) => (
        <article key={r.id} className="card space-y-1 p-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-semibold">
              {r.name}
            </span>
            <span className="text-xs text-bark">{when(r.created_at)}</span>
          </div>
          <div className="text-bark">{r.email}</div>
          <div className="text-xs text-bark">
            {[
              r.property_name,
              r.state,
              r.acres && `${r.acres} acres`,
              r.role && roles[r.role],
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-bark">
            <span className="pill">{sourceLabel(r.source)}</span>
            {r.heard_from && <span>Heard about us: {r.heard_from}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {r.invited_at && (
              <span className="text-xs text-forest">
                Invited {when(r.invited_at)}
              </span>
            )}
            <button
              className={`${r.invited_at ? "btn-secondary" : "btn-primary"} min-h-0 px-3 py-1.5 text-xs`}
              disabled={!!busy}
              onClick={() => invite(r.email, r.name)}
            >
              <Icon name="send" className="text-[16px]" />{" "}
              {busy === r.email
                ? "Sending…"
                : r.invited_at
                  ? "Resend invite"
                  : "Invite to beta"}
            </button>
            {r.invited_at && !signedUp.has(r.email.toLowerCase()) && (
              <button
                className="btn-ghost min-h-0 px-2 py-1.5 text-xs"
                disabled={!!busy}
                onClick={() => cancelInvite(r)}
              >
                Cancel invite
              </button>
            )}
            {!signedUp.has(r.email.toLowerCase()) ? (
              <button
                className="btn-ghost min-h-0 px-2 py-1.5 text-xs text-red-800"
                disabled={!!busy}
                onClick={() => remove(r)}
              >
                <Icon name="delete" className="text-[16px]" /> Remove
              </button>
            ) : (
              <span className="text-xs text-bark">
                Signed up · remove them in Users
              </span>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

/** Where beta signups come from: /beta links (?from=instagram…), the home page, or before tracking began. */
function SignupSources({ rows }: { rows: WaitlistRow[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  const counts = useMemo(() => sourceCounts(rows, new Date()), [rows]);
  const tracked = rows.some((r) => r.source !== undefined);
  const base =
    typeof window === "undefined" ? "/beta" : `${window.location.origin}/beta`;
  const links: [string, string][] = [
    ["Instagram", `${base}?from=instagram`],
    ["Facebook", `${base}?from=facebook`],
    ["Email or text", `${base}?from=email`],
    ["Plain", base],
  ];
  const copy = (url: string) => {
    navigator.clipboard.writeText(url).catch(() => {});
    setCopied(url);
    setTimeout(() => setCopied(null), 1600);
  };
  return (
    <section className="card space-y-2 p-3 text-sm">
      <h3 className="font-semibold">Where signups come from</h3>
      {!tracked && rows.length > 0 && (
        <p className="text-xs text-amber-800">
          Sources need a one-time database update
          (supabase/migrations/20261219000000_waitlist_source.sql). Until then
          signups save without one.
        </p>
      )}
      {counts.length === 0 ? (
        <p className="text-xs text-bark">No signups yet.</p>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-left text-bark">
            <tr>
              <th className="py-1 font-normal">Source</th>
              <th className="py-1 text-right font-normal">Signups</th>
              <th className="py-1 text-right font-normal">This week</th>
              <th className="py-1 text-right font-normal">Invited</th>
            </tr>
          </thead>
          <tbody>
            {counts.map((c) => (
              <tr key={c.source} className="border-t border-line">
                <td className="py-1">{c.label}</td>
                <td className="py-1 text-right font-semibold">{c.total}</td>
                <td className="py-1 text-right">{c.last7d || ""}</td>
                <td className="py-1 text-right">{c.invited || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="border-t border-line pt-2">
        <p className="text-xs text-bark">
          Share links (any <code>?from=</code> word works, e.g.
          ?from=quail-forever):
        </p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {links.map(([l, url]) => (
            <button
              key={url}
              type="button"
              className="btn-secondary min-h-0 px-2.5 py-1 text-xs"
              onClick={() => copy(url)}
              title={url}
            >
              <Icon name="content_copy" className="text-[16px]" />{" "}
              {copied === url ? "Copied" : l}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function AdminsTab({
  admins,
  users,
}: {
  admins: PlatformAdminRow[];
  users: AdminUser[];
}) {
  const email = new Map(users.map((u) => [u.id, u.email]));
  const add = `insert into public.platform_admins (user_id, role)
select id, 'admin' from auth.users where email = 'person@example.com';`;
  const remove = `delete from public.platform_admins
where user_id = (select id from auth.users where email = 'person@example.com');`;
  return (
    <div className="space-y-3">
      <section className="card space-y-1 text-sm">
        <h2 className="h-section">Platform admins</h2>
        {admins.map((a) => (
          <div key={a.user_id} className="flex justify-between gap-2">
            <span className="truncate">
              {email.get(a.user_id) ?? a.user_id}
            </span>
            <span className="pill">{a.role}</span>
          </div>
        ))}
      </section>
      <section className="card space-y-2 text-sm">
        <h2 className="h-section">Adding or removing an admin</h2>
        <p className="text-bark">
          For safety, admin access can only be changed in Supabase → SQL Editor,
          never from the app. The person signs in to CoveyTracker once first,
          then run (with their email):
        </p>
        <pre className="whitespace-pre-wrap break-words rounded-lg bg-sand p-2 text-xs">
          {add}
        </pre>
        <p className="text-bark">To remove someone:</p>
        <pre className="whitespace-pre-wrap break-words rounded-lg bg-sand p-2 text-xs">
          {remove}
        </pre>
        <p className="text-xs text-bark">
          Roles: admin (everything), support, research. Every account an admin
          opens is recorded in the access log.
        </p>
      </section>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense>
      <AdminApp />
    </Suspense>
  );
}

/** Delete a place or a person, after typing its name or email. The database checks admin rights and logs it. */
function DeleteBox({
  what,
  confirmText,
  summary,
  run,
  onDone,
  onCancel,
}: {
  what: "place" | "person";
  confirmText: string;
  summary: string;
  run: (
    sb: ReturnType<typeof createClient>,
  ) => PromiseLike<{ error: { message: string } | null }>;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [open, setOpen] = useState(what === "person");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!open)
    return (
      <button
        type="button"
        className="btn-ghost min-h-0 py-1.5 text-sm text-red-800"
        onClick={() => setOpen(true)}
      >
        <Icon name="delete" className="text-[18px]" /> Delete this place
      </button>
    );
  const ok = typed.trim().toLowerCase() === confirmText.trim().toLowerCase();
  return (
    <section className="mt-2 space-y-2 rounded-xl border-2 border-red-200 bg-red-50 p-3 text-sm">
      <p className="font-semibold text-red-900">
        Delete {what === "place" ? "this place" : "this person"}? This
        can&apos;t be undone.
      </p>
      <p className="text-red-900">{summary}</p>
      <label className="block">
        <span className="text-xs text-red-900">
          Type <strong>{confirmText}</strong> to confirm
        </span>
        <input
          className="input mt-1 py-2 text-sm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
        />
      </label>
      {err && <p className="text-xs text-red-800">{err}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primary min-h-0 flex-1 bg-red-700 py-2 text-sm hover:bg-red-800"
          disabled={!ok || busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            const { error } = await run(createClient());
            setBusy(false);
            if (error)
              return setErr(
                /function .* does not exist|Could not find the function/i.test(
                  error.message,
                )
                  ? "Deleting needs a one-time database update (supabase/migrations/20261215000000_admin_delete.sql)."
                  : error.message,
              );
            onDone();
          }}
        >
          {busy ? "Deleting…" : "Delete for good"}
        </button>
        <button
          type="button"
          className="btn-secondary min-h-0 py-2 text-sm"
          onClick={() => (
            setTyped(""),
            setErr(null),
            what === "place" ? setOpen(false) : onCancel?.()
          )}
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
