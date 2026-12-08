// ---------------------------------------------------------------------------------------------
// admin-alerts: emails the Command center's new pipeline alerts to the admin, in one message.
//
// Called by pg_cron every 5 minutes (x-cron-secret header) and from Command center → Activity
// ("Send a test", with the admin's own sign-in). Reads public.admin_alerts rows not emailed yet
// (written by triggers: beta signups, questions, stories, new places, accounts, first sign-ins,
// trouble), adds "hasn't signed in" alerts for anyone who asked for a code 30+ minutes ago and
// never entered it, emails them with action links, and stamps emailed_at.
//
// Secrets: RESEND_API_KEY and CRON_SECRET (both already set for coaching-run; secrets are
// project-wide). Deploy with "Verify JWT" OFF; every request is still checked: the cron secret,
// or a platform admin's sign-in.
// ---------------------------------------------------------------------------------------------
import { createClient } from "npm:@supabase/supabase-js@2";

const FROM = "CoveyTracker Alerts <support@coveytracker.com>";
const SITE = "https://coveytracker.com";
const STUCK_AFTER_MIN = 30;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Alert = { id: string; kind: string; title: string; body: string | null; email: string | null; link: string | null; created_at: string };

const ICON: Record<string, string> = {
  signup: "🟢",
  first_signin: "✅",
  account: "🔑",
  stuck_signin: "⏳",
  place: "📍",
  question: "💬",
  story: "📷",
  trouble: "⚠️",
};
const ORDER = ["question", "signup", "stuck_signin", "first_signin", "place", "story", "account", "trouble"];

const firstName = (email: string | null) => {
  const local = (email ?? "").split("@")[0].replace(/[0-9._-]+/g, " ").trim().split(" ")[0] ?? "";
  return local ? local[0].toUpperCase() + local.slice(1) : "there";
};

// A ready-to-send note for the person, opened in the admin's own mail app.
function noteFor(a: Alert): { label: string; href: string } | null {
  if (!a.email) return null;
  const hi = `Hi ${firstName(a.email)},`;
  const sign = "\n\nMark\nCoveyTracker";
  const mail = (subject: string, body: string, label: string) => ({
    label,
    href: `mailto:${encodeURIComponent(a.email!)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  });
  switch (a.kind) {
    case "signup":
      return mail("Your CoveyTracker beta spot", `${hi}\n\nThanks for signing up for the CoveyTracker beta. I'm sending your invite now: watch for an email from support@coveytracker.com, then sign in at ${SITE}/login with this address and the 8-digit code we email you.\n\nIf you'd like a 10-minute walk-through, reply with a good time.${sign}`, "Reply to them");
    case "stuck_signin":
    case "account":
      return mail("Getting into CoveyTracker", `${hi}\n\nI saw you started signing in to CoveyTracker. The last step is the 8-digit code we email you: open ${SITE}/login, enter this email address, then type the code from the newest email (check spam or Promotions if it's not there). Codes expire after an hour, so ask for a new one if it's been a while.\n\nOn a phone, sign in inside Safari or Chrome rather than from the email app's browser.\n\nHappy to help over the phone if that's easier.${sign}`, "Send a sign-in note");
    case "first_signin":
      return mail("Welcome to CoveyTracker", `${hi}\n\nGlad you're in. The first thing that makes the app useful is your place and its outline: Home walks you through it, and you can draw it on the map or walk it with your phone.\n\nAnything confusing, reply here and I'll fix it.${sign}`, "Send a welcome");
    case "question":
      return mail("Re: your CoveyTracker question", `${hi}\n\nThanks for writing in.\n\n${sign}`, "Reply");
    default:
      return null;
  }
}

function render(alerts: Alert[]) {
  const sorted = [...alerts].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.created_at.localeCompare(b.created_at));
  const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", month: "short", day: "numeric" });
  const text = sorted
    .map((a) => {
      const note = noteFor(a);
      return [`${ICON[a.kind] ?? "•"} ${a.title} (${when(a.created_at)} ET)`, a.body, a.link ? `Open: ${SITE}${a.link}` : null, note ? `${note.label}: ${a.email}` : null]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
  const cards = sorted
    .map((a) => {
      const note = noteFor(a);
      const btn = (href: string, label: string, primary: boolean) =>
        `<a href="${esc(href)}" style="display:inline-block;margin:8px 8px 0 0;padding:8px 14px;border-radius:10px;font-size:13px;font-weight:bold;text-decoration:none;${
          primary ? "background:#3d6e38;color:#ffffff" : "background:#eef3ec;color:#2f5a2b"
        }">${esc(label)}</a>`;
      return `<div style="border:1px solid #e6e1d6;border-radius:12px;padding:14px 16px;margin:0 0 12px">
  <div style="font-size:15px;font-weight:bold;color:#2b2a26">${ICON[a.kind] ?? "•"} ${esc(a.title)}</div>
  <div style="font-size:12px;color:#8a8478;margin:2px 0 6px">${esc(when(a.created_at))} ET</div>
  ${a.body ? `<div style="font-size:14px;line-height:1.5;color:#2b2a26">${esc(a.body).replace(/\n/g, "<br>")}</div>` : ""}
  <div>${note ? btn(note.href, note.label, true) : ""}${a.link ? btn(SITE + a.link, "Open in Command center", !note) : ""}</div>
</div>`;
    })
    .join("");
  const html = `<div style="background:#f4f1ea;padding:24px 12px;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:22px 20px">
    <div style="font-size:13px;color:#8a8478;margin:0 0 12px">CoveyTracker pipeline · ${alerts.length} new</div>
    ${cards}
    <a href="${SITE}/admin?tab=activity" style="font-size:13px;color:#3d6e38">All activity in the Command center</a>
  </div>
  <p style="text-align:center;font-size:11px;color:#8a8478;margin:12px 0 0">Admin alerts · turn off or change the address in Command center → Activity</p>
</div>`;
  const top = sorted[0];
  const subject = alerts.length === 1 ? `${ICON[top.kind] ?? ""} ${top.title}` : `${ICON[top.kind] ?? ""} ${top.title} + ${alerts.length - 1} more`;
  return { subject: subject.trim().slice(0, 150), text, html };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let body: { source?: string; test?: boolean } = {};
  try {
    body = await req.json();
  } catch {}

  const cronSecret = Deno.env.get("CRON_SECRET");
  const fromCron = !!cronSecret && req.headers.get("x-cron-secret") === cronSecret;
  let callerEmail: string | null = null;
  if (!fromCron) {
    const auth = req.headers.get("Authorization") ?? "";
    const apikey = req.headers.get("apikey") ?? "";
    const asUser = createClient(url, apikey || Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: auth } } });
    const [{ data: ok }, { data: me }] = await Promise.all([asUser.rpc("is_platform_admin"), asUser.auth.getUser()]);
    if (!ok || !me.user) return json({ error: "Only platform admins can send alerts." }, 403);
    callerEmail = me.user.email ?? null;
  }

  const { data: settings } = await admin.from("coaching_settings").select("*").eq("id", 1).maybeSingle();
  if (fromCron && settings && settings.alerts_on === false) return json({ ok: true, skipped: "Alerts are off." });
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ error: "RESEND_API_KEY isn't set." }, 500);

  // Who gets them: the address set in Activity, else the coaching summary address, else the admin who
  // turned on coaching, else (for a test) the caller.
  let to: string | null = (settings?.alerts_to as string | null)?.trim() || (settings?.digest_to as string | null)?.trim() || null;
  if (!to && settings?.enabled_by) {
    const { data } = await admin.auth.admin.getUserById(settings.enabled_by as string);
    to = data.user?.email ?? null;
  }
  if (!to) to = callerEmail;
  if (!to) {
    const { data: admins } = await admin.from("platform_admins").select("user_id").limit(1);
    if (admins?.[0]) to = (await admin.auth.admin.getUserById(admins[0].user_id)).data.user?.email ?? null;
  }
  if (!to) return json({ error: "No address to send alerts to." }, 500);

  if (body.test) {
    const sample: Alert = {
      id: "test",
      kind: "signup",
      title: "Test alert: this is what a new signup looks like",
      body: "Pine Hill · GA · 1200 ac\nHeard from: Instagram\nCame in through: beta:instagram",
      email: to,
      link: "/admin?tab=activity",
      created_at: new Date().toISOString(),
    };
    const m = render([sample]);
    const err = await send(key, to, m);
    return err ? json({ error: err }, 502) : json({ ok: true, to });
  }

  // Asked for a code 30+ minutes ago (within the last 3 days) and never entered it.
  try {
    const cutoff = Date.now() - STUCK_AFTER_MIN * 60_000;
    const since = Date.now() - 3 * 86_400_000;
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const stuck = (data?.users ?? []).filter((u) => {
      const t = new Date(u.created_at).getTime();
      return u.email && !u.last_sign_in_at && t < cutoff && t > since;
    });
    if (stuck.length) {
      await admin.from("admin_alerts").upsert(
        stuck.map((u) => ({
          kind: "stuck_signin",
          title: `Hasn't signed in yet: ${u.email}`,
          body: `Asked for a sign-in code ${new Date(u.created_at).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET and never entered it. A short personal note usually gets them in.`,
          email: u.email,
          link: "/admin?tab=users",
          ref: `stuck_signin:${u.id}`,
        })),
        { onConflict: "kind,ref", ignoreDuplicates: true },
      );
    }
  } catch (_) {
    // Not fatal: the rest still goes out.
  }

  const { data: pending, error } = await admin.from("admin_alerts").select("*").is("emailed_at", null).order("created_at").limit(50);
  if (error) return json({ error: error.message }, 500);
  // An account that signed in before the email went out doesn't need the "account created" note too.
  const firstIn = new Set((pending ?? []).filter((a) => a.kind === "first_signin").map((a) => a.email));
  const alerts = (pending ?? []) as Alert[];
  const toEmail = alerts.filter((a) => !(a.kind === "account" && firstIn.has(a.email)));
  if (!alerts.length) return json({ ok: true, sent: 0 });
  if (toEmail.length) {
    const err = await send(key, to, render(toEmail));
    if (err) return json({ error: err }, 502);
  }
  await admin.from("admin_alerts").update({ emailed_at: new Date().toISOString() }).in("id", alerts.map((a) => a.id));
  return json({ ok: true, sent: toEmail.length, to });
});

async function send(key: string, to: string, m: { subject: string; text: string; html: string }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject: m.subject, text: m.text, html: m.html }),
  });
  return res.ok ? null : `${res.status} ${(await res.text()).slice(0, 160)}`;
}
