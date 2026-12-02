// ---------------------------------------------------------------------------------------------
// coaching-run: the daily coaching job. (The code above this line is lib/coaching.ts, copied in
// by scripts/build-coaching-function.mjs so the Command center and this job share one cadence.)
//
// Called by pg_cron every morning (x-cron-secret header) and from Command center → Coaching
// ("Preview" / "Send now", with the admin's own sign-in). Emails the setup reminders that are due
// (sign in, outline, courses and dogs, first use) through Resend, logs each one as a coaching touch,
// and emails the admin a summary with the check-ins and quiet notes to send personally.
//
// Secrets (Supabase → Edge Functions → Secrets): RESEND_API_KEY (already set), CRON_SECRET (the
// value from Vault, see the migration). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by
// Supabase inside edge functions; the service key never leaves Supabase.
// Deploy with "Verify JWT" turned OFF for this function (the cron call has no user sign-in); every
// request is still checked: the cron secret, or a platform admin's sign-in.
// ---------------------------------------------------------------------------------------------
import { createClient } from "npm:@supabase/supabase-js@2";

const FROM = "CoveyTracker <support@coveytracker.com>";
const REPLY_TO = "support@coveytracker.com";
const SITE = "https://coveytracker.com";
const AUTO_STEPS: CoachStepId[] = ["signin", "outline", "roster", "first-use"];
const MAX_PER_RUN = 30;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Footer = { lines: string[]; unsubscribe: string | null; manage: string; address: string | null };

function html(body: string, footer?: Footer) {
  const paras = body
    .split(/\n{2,}/)
    .map((p) => `<p style="font-size:15px;line-height:1.55;color:#2b2a26;margin:0 0 14px">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<div style="background:#f4f1ea;padding:28px 16px;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px 26px">
    <div style="margin:0 0 18px"><img src="${SITE}/icon-192.png" width="48" height="48" alt="CoveyTracker" style="border-radius:10px"></div>
    ${paras}
    <div style="margin:8px 0 0"><a href="${SITE}/home" style="display:inline-block;background:#3d6e38;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:12px">Open CoveyTracker</a></div>
  </div>
  <p style="text-align:center;font-size:12px;color:#8a8478;margin:14px 0 0">CoveyTracker beta · reply to this email any time</p>
  ${
    footer
      ? `<p style="text-align:center;font-size:11px;line-height:1.6;color:#8a8478;margin:8px 0 0">${esc(footer.lines[0])}<br>${
          footer.unsubscribe ? `<a href="${esc(footer.unsubscribe)}" style="color:#8a8478">Unsubscribe</a> · ` : ""
        }<a href="${esc(footer.manage)}" style="color:#8a8478">Choose what you get</a>${footer.address ? `<br>CoveyTracker · ${esc(footer.address)}` : ""}</p>`
      : ""
  }
</div>`;
}

async function sendEmail(key: string, to: string, subject: string, text: string, footer?: Footer, headers?: Record<string, string>) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      reply_to: REPLY_TO,
      subject,
      text: footer ? `${text}\n\n--\n${footer.lines.join("\n")}` : text,
      html: html(text, footer),
      ...(headers ? { headers } : {}),
    }),
  });
  return res.ok ? null : `${res.status} ${(await res.text()).slice(0, 160)}`;
}

const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let body: { source?: string; dryRun?: boolean } = {};
  try {
    body = await req.json();
  } catch {}

  // Who's calling: the daily job (shared secret) or a platform admin (their own sign-in).
  const cronSecret = Deno.env.get("CRON_SECRET");
  const fromCron = !!cronSecret && req.headers.get("x-cron-secret") === cronSecret;
  let callerId: string | null = null;
  if (!fromCron) {
    const auth = req.headers.get("Authorization") ?? "";
    const apikey = req.headers.get("apikey") ?? "";
    const asUser = createClient(url, apikey || Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: auth } } });
    const [{ data: ok }, { data: me }] = await Promise.all([asUser.rpc("is_platform_admin"), asUser.auth.getUser()]);
    if (!ok || !me.user) return json({ error: "Only platform admins can run coaching." }, 403);
    callerId = me.user.id;
  }

  const { data: settings } = await admin.from("coaching_settings").select("*").eq("id", 1).maybeSingle();
  if (fromCron && !settings?.auto_send) return json({ ok: true, skipped: "Automatic emails are off." });
  const dryRun = !fromCron && body.dryRun !== false;
  const logAs: string | null = callerId ?? settings?.enabled_by ?? null;

  // Everything the cadence needs (service role: this runs on Supabase's servers only).
  const q = async <T,>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>) => {
    const r = await p;
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as T;
  };
  const listUsers = async () => {
    const out: { id: string; email: string; created_at: string }[] = [];
    for (let page = 1; page < 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);
      out.push(...data.users.filter((u) => u.email).map((u) => ({ id: u.id, email: u.email!, created_at: u.created_at })));
      if (data.users.length < 1000) break;
    }
    return out;
  };
  try {
    const [properties, members, users, courses, dogs, hunts, marks, counts, waitlist, sent, admins] = await Promise.all([
      q<{ id: string; name: string; owner_id: string; created_at: string; boundary: { rings?: unknown[][] }[] | null; kind?: string | null }[]>(
        // "*" so it works before and after the places migration (kind).
        admin.from("properties").select("*").limit(5000),
      ),
      q<{ property_id: string; user_id: string; role: string }[]>(admin.from("property_members").select("property_id,user_id,role").limit(20000)),
      listUsers(),
      q<{ property_id: string; boundary: unknown[] | null }[]>(admin.from("courses").select("property_id,boundary").limit(20000)),
      q<{ property_id: string | null }[]>(admin.from("dogs").select("property_id").limit(20000)),
      q<{ property_id: string; date: string; created_by: string | null }[]>(admin.from("hunts").select("property_id,date,created_by").limit(20000)),
      q<{ property_id: string; type: string; timestamp: string; created_by: string | null }[]>(
        admin.from("gps_marks").select("property_id,type,timestamp,created_by").limit(50000),
      ),
      q<{ property_id: string; date: string; created_by: string | null }[]>(admin.from("covey_counts").select("property_id,date,created_by").limit(20000)),
      q<{ name: string; email: string; invited_at: string | null }[]>(admin.from("waitlist").select("name,email,invited_at").limit(5000)),
      q<SentRow[]>(admin.from("admin_access_log").select("at,property_id,detail").eq("action", "coaching sent").limit(5000)),
      q<{ user_id: string }[]>(admin.from("platform_admins").select("user_id")),
    ]);

    // Preferences (unsubscribe, pause) and waitlist opt-outs; empty until the notification_prefs migration is run.
    const soft = async <T,>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>, fallback: T) => {
      const r = await p;
      return r.error ? fallback : ((r.data ?? fallback) as T);
    };
    const prefRows = await soft<(NotifyPrefs & { user_id: string; token: string })[]>(admin.from("notification_prefs").select("*").limit(20000), []);
    const prefsByUser = new Map(prefRows.map((p) => [p.user_id, p]));
    const waitOpt = await soft<{ email: string; emails_off: boolean; unsub_token: string }[]>(
      admin.from("waitlist").select("email,emails_off,unsub_token").limit(5000),
      [],
    );
    const waitByEmail = new Map(waitOpt.map((w) => [w.email.toLowerCase(), w]));
    const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), u.id]));
    const todayET = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const emailsOff = (email: string) => {
      const uid = userByEmail.get(email);
      if (uid) return !emailAllowed(prefsByUser.get(uid), "coaching", todayET);
      return !!waitByEmail.get(email)?.emails_off;
    };
    // The unsubscribe token for a recipient: their preferences row (made now if they have none) or their waitlist row.
    const tokenFor = async (email: string): Promise<string | null> => {
      const uid = userByEmail.get(email);
      if (uid) {
        const have = prefsByUser.get(uid);
        if (have?.token) return have.token;
        const { data } = await admin.from("notification_prefs").upsert({ user_id: uid }, { onConflict: "user_id" }).select("*").single();
        return (data as { token?: string } | null)?.token ?? null;
      }
      return waitByEmail.get(email)?.unsub_token ?? null;
    };
    const address = (settings?.mailing_address as string | null | undefined)?.trim() || null;

    const activity = [
      ...hunts.map((h) => ({ property_id: h.property_id, at: h.date, user_id: h.created_by, kind: "hunt" })),
      ...marks.map((m) => ({ property_id: m.property_id, at: m.timestamp, user_id: m.created_by, kind: m.type === "scout" ? "scout" : "mark" })),
      ...counts.map((c) => ({ property_id: c.property_id, at: c.date, user_id: c.created_by, kind: "count" })),
    ];
    const accounts = properties.map((p) => {
      const act = activity.filter((a) => a.property_id === p.id);
      return {
        id: p.id,
        hunts: act.filter((a) => a.kind === "hunt").length,
        marks: act.filter((a) => a.kind === "mark").length,
        scouting: act.filter((a) => a.kind === "scout").length,
        counts: act.filter((a) => a.kind === "count").length,
        lastActivity: act.reduce<string | null>((m, a) => later(m, a.at), null),
      };
    });
    const now = Date.now();
    const rows = coachAll(buildTesters({ properties, members, users, courses, dogs, accounts, activity, waitlist, sent }), now);

    const adminEmails = new Set(users.filter((u) => admins.some((a) => a.user_id === u.id)).map((u) => u.email.toLowerCase()));
    const recently = (email: string) => sent.some((s) => s.detail?.email?.toLowerCase() === email && now - new Date(s.at).getTime() < 20 * 3_600_000);
    const toSend: Coaching[] = [];
    const manual: { name: string; email: string | null; property: string | null; what: string }[] = [];
    const skipped: { email: string | null; why: string }[] = [];
    for (const c of rows) {
      const t = c.tester;
      const name = t.firstName || t.email || "Tester";
      if (c.next && AUTO_STEPS.includes(c.next.step.id)) {
        if (!t.email) skipped.push({ email: null, why: `${name}: no email` });
        else if (adminEmails.has(t.email)) skipped.push({ email: t.email, why: "platform admin" });
        else if (emailsOff(t.email)) skipped.push({ email: t.email, why: "turned these emails off or paused them" });
        else if (recently(t.email)) skipped.push({ email: t.email, why: "emailed in the last day" });
        else if (toSend.length >= MAX_PER_RUN) skipped.push({ email: t.email, why: "daily limit" });
        else toSend.push(c);
      } else if (c.next || c.quiet) {
        manual.push({ name, email: t.email, property: t.propertyName, what: c.next ? `${c.next.followUp ? "Follow up" : "Send"}: ${c.next.step.title}` : "Quiet: personal note" });
      }
    }

    const key = Deno.env.get("RESEND_API_KEY");
    const results: { name: string; email: string; step: string; error?: string }[] = [];
    if (!dryRun) {
      if (!key) return json({ error: "RESEND_API_KEY isn't set for this function." }, 500);
      if (!logAs) return json({ error: "Turn automatic emails on from the Command center first (it records who's sending)." }, 400);
      for (const c of toSend) {
        const t = c.tester;
        const step = c.next!.step.id;
        const m = coachMessage(step, t);
        const token = await tokenFor(t.email!);
        const unsub = token ? unsubscribeUrl(SITE, token, "coaching") : null;
        const manage = `${SITE}/manage#notifications`;
        const footer: Footer = { lines: emailFooter({ kind: "coaching", unsubscribe: unsub, manage, address }), unsubscribe: unsub, manage, address };
        const error = await sendEmail(
          key,
          t.email!,
          m.subject,
          `${m.body}\nThe CoveyTracker team`,
          footer,
          token ? unsubscribeHeaders(SITE, token, "coaching") : undefined,
        );
        results.push({ name: t.firstName || t.email!, email: t.email!, step, ...(error ? { error } : {}) });
        if (!error)
          await admin.from("admin_access_log").insert({
            admin_id: logAs,
            action: "coaching sent",
            property_id: t.propertyId,
            detail: { step, email: t.email, auto: true },
          });
      }
      // The admin's summary: what went out, and the personal touches that are theirs to send.
      const ok = results.filter((r) => !r.error);
      if (ok.length || manual.length || results.some((r) => r.error)) {
        const ownerEmail = users.find((u) => u.id === logAs)?.email;
        const to = settings?.digest_to || ownerEmail || REPLY_TO;
        const lines = [
          `Coaching for ${new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" })}`,
          "",
          ok.length ? `Sent automatically (${ok.length}):` : "Nothing sent automatically today.",
          ...ok.map((r) => `- ${r.name} (${r.email}): ${CADENCE.find((s) => s.id === r.step)?.title ?? r.step}`),
          ...(results.some((r) => r.error) ? ["", "Didn't send:", ...results.filter((r) => r.error).map((r) => `- ${r.email}: ${r.error}`)] : []),
          "",
          manual.length ? `Yours to send personally (${manual.length}):` : "No personal touches due.",
          ...manual.map((m) => `- ${m.name}${m.property ? ` · ${m.property}` : ""}${m.email ? ` (${m.email})` : ""}: ${m.what}`),
          "",
          `Open Command center → Coaching for the ready messages: ${SITE}/admin?tab=coaching`,
        ];
        await sendEmail(key, to, `CoveyTracker coaching: ${ok.length} sent, ${manual.length} for you`, lines.join("\n"));
      }
      await admin
        .from("coaching_settings")
        .update({ last_run_at: new Date(now).toISOString(), last_run: { sent: results, manual: manual.length, skipped: skipped.length, source: fromCron ? "cron" : "admin" } })
        .eq("id", 1);
    }
    return json({
      ok: true,
      dryRun,
      wouldSend: dryRun ? toSend.map((c) => ({ name: c.tester.firstName || c.tester.email, email: c.tester.email, step: c.next!.step.id })) : undefined,
      sent: dryRun ? undefined : results,
      manual,
      skipped,
    });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
