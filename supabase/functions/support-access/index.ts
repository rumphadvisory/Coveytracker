// Supabase Edge Function: support-access
// Called from Command center → account → Turn on support access. Only platform admins (checked with the
// caller's own sign-in, never a service key) can use it. It turns support access on
// (admin_start_support: the admin acts as a manager on that property for 7 days, logged) and emails
// the owner so they know and can end it.
//
// Secret needed (Supabase → Edge Functions → Secrets): RESEND_API_KEY (already set for send-invite).
import { createClient } from "npm:@supabase/supabase-js@2";

const FROM = "CoveyTracker <support@coveytracker.com>";
const SITE = "https://coveytracker.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const until = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });

function html(first: string, property: string, when: string, reason: string) {
  return `<div style="background:#f4f1ea;padding:32px 16px;font-family:Helvetica,Arial,sans-serif;color:#2b2a26">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px 28px">
    <div style="text-align:center"><img src="${SITE}/icon-192.png" width="64" height="64" alt="CoveyTracker" style="border-radius:14px"></div>
    <h1 style="font-family:Georgia,serif;font-weight:normal;font-size:22px;text-align:center;margin:18px 0 14px">Support access is on for ${esc(property)}</h1>
    <p style="font-size:15px;line-height:1.55;margin:0 0 14px">Hi ${esc(first)}, we've turned on support access so we can help${reason ? ` with: <strong>${esc(reason)}</strong>` : "."}</p>
    <p style="font-size:15px;line-height:1.55;margin:0 0 14px">Until <strong>${esc(when)}</strong>, CoveyTracker support can view and update your property's records, like a manager. We can't delete your property or change its owner.</p>
    <p style="font-size:15px;line-height:1.55;margin:0 0 22px">You can end it any time: open CoveyTracker, go to <strong>Manage → Team</strong> and tap <strong>End access</strong>.</p>
    <div style="text-align:center;margin:0 0 18px"><a href="${SITE}/manage" style="display:inline-block;background:#3d6e38;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 24px;border-radius:12px">Open CoveyTracker</a></div>
    <p style="font-size:14px;line-height:1.5;color:#5c574d;margin:0">Questions? Just reply to this email.</p>
  </div>
</div>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const auth = req.headers.get("Authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, apikey, { global: { headers: { Authorization: auth } } });
  const { data: isAdmin, error: adminError } = await sb.rpc("is_platform_admin");
  if (adminError || !isAdmin) return json({ error: "Only platform admins can turn on support access." }, 403);

  let body: { property_id?: string; reason?: string | null };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const reason = String(body.reason ?? "").trim().slice(0, 300);
  const { data, error } = await sb.rpc("admin_start_support", { p_property: body.property_id, p_reason: reason || null, p_days: 7 });
  if (error) return json({ error: error.message }, 400);
  const r = (data as { expires_at: string; owner_email: string | null; owner_name: string | null; property_name: string }[])[0];

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key || !r?.owner_email) return json({ ok: true, emailed: false, expires_at: r?.expires_at });
  const first = (r.owner_name ?? "").split(/\s+/)[0] || "there";
  const when = until(r.expires_at);
  const text = [
    `Hi ${first},`,
    "",
    `We've turned on support access for ${r.property_name} so we can help${reason ? ` with: ${reason}` : "."}`,
    `Until ${when}, CoveyTracker support can view and update your property's records, like a manager. We can't delete your property or change its owner.`,
    "",
    "You can end it any time: open CoveyTracker, go to Manage, then Team, and tap End access.",
    "",
    "Questions? Just reply to this email.",
    "",
    "The CoveyTracker team",
  ].join("\n");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [r.owner_email],
      reply_to: "support@coveytracker.com",
      subject: `CoveyTracker support access for ${r.property_name}`,
      html: html(first, r.property_name, when, reason),
      text,
    }),
  });
  return json({ ok: true, emailed: res.ok, expires_at: r.expires_at });
});
