// Supabase Edge Function: send-invite
// Called from Command center → Invite a tester. Only platform admins (checked with the caller's own
// sign-in, never a service key) can use it. It records the invite (admin_invite_tester), which lets the
// email through the invite-only sign-up hook, then sends a branded invite email through Resend.
//
// Secret needed (Supabase → Edge Functions → Secrets): RESEND_API_KEY (a Resend "Sending access" key).
// SUPABASE_URL is provided by Supabase; the public key comes from the caller's apikey header.
import { createClient } from "npm:@supabase/supabase-js@2";

const FROM = "CoveyTracker <support@coveytracker.com>";
const SITE = "https://coveytracker.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function inviteHtml(first: string, email: string, note: string, from: string): string {
  const noteBlock = note
    ? `<div style="text-align:left;font-size:15px;line-height:1.55;color:#2b2a26;background:#f4f1ea;border-radius:12px;padding:14px 16px;margin:0 0 22px;white-space:pre-wrap">${esc(note)}<br><span style="color:#8a8478">— ${esc(from)}</span></div>`
    : "";
  const step = (n: number, text: string) =>
    `<tr><td style="vertical-align:top;padding:0 10px 12px 0"><span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:12px;background:#3d6e38;color:#fff;font-size:13px;font-weight:bold;text-align:center">${n}</span></td><td style="font-size:15px;line-height:1.5;color:#2b2a26;padding:0 0 12px">${text}</td></tr>`;
  return `<div style="background:#f4f1ea;padding:32px 16px;font-family:Helvetica,Arial,sans-serif;color:#2b2a26">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px 28px">
    <div style="text-align:center"><img src="${SITE}/icon-192.png" width="72" height="72" alt="CoveyTracker" style="border-radius:14px"></div>
    <h1 style="font-family:Georgia,serif;font-weight:normal;font-size:24px;text-align:center;margin:18px 0 6px">You're invited to the CoveyTracker beta</h1>
    <p style="font-size:15px;line-height:1.5;color:#5c574d;text-align:center;margin:0 0 22px">Hi ${esc(first)}, CoveyTracker is quail management intelligence for plantations: covey maps, hunts, dogs, counts and habitat work in one place, built to work in the field with no signal.</p>
    ${noteBlock}
    <table role="presentation" style="border-collapse:collapse;margin:0 0 18px">
      ${step(1, `On your phone, open <a href="${SITE}" style="color:#3d6e38;font-weight:bold">coveytracker.com</a> and tap <strong>Beta sign-in</strong>.`)}
      ${step(2, `Enter <strong>${esc(email)}</strong>. We'll email you an 8-digit code: type it in. No password needed.`)}
      ${step(3, `Set up your property, courses and dogs. The app walks you through it in a few minutes.`)}
      ${step(4, `Add it to your home screen (Safari: Share → Add to Home Screen) so it opens like an app and works offline.`)}
    </table>
    <div style="text-align:center;margin:0 0 22px"><a href="${SITE}/login" style="display:inline-block;background:#3d6e38;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 28px;border-radius:12px">Open CoveyTracker</a></div>
    <p style="font-size:14px;line-height:1.5;color:#5c574d;margin:0">We'd love your honest feedback: tap <strong>Feedback</strong> at the top of any page in the app, or just reply to this email.</p>
  </div>
  <p style="text-align:center;font-size:12px;color:#8a8478;margin:16px 0 0">CoveyTracker · Quail Management Intelligence · <a href="mailto:support@coveytracker.com" style="color:#8a8478">support@coveytracker.com</a></p>
</div>`;
}

function inviteText(first: string, email: string, note: string, from: string): string {
  return [
    `Hi ${first},`,
    "",
    "You're invited to the CoveyTracker beta.",
    note ? `\n${note}\n— ${from}\n` : "",
    "1. On your phone, open coveytracker.com and tap Beta sign-in.",
    `2. Enter ${email}. We'll email you an 8-digit code: type it in.`,
    "3. Set up your property, courses and dogs. The app walks you through it.",
    "4. Add it to your home screen so it opens like an app and works offline.",
    "",
    "Feedback any time: tap Feedback in the app, or reply to this email.",
    "",
    "The CoveyTracker team",
  ].join("\n");
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  // The app's own public key arrives in the apikey header (newer projects use publishable keys, not an anon key).
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, apikey, { global: { headers: { Authorization: auth } } });
  const { data: isAdmin, error: adminError } = await sb.rpc("is_platform_admin");
  if (adminError || !isAdmin) return json({ error: "Only platform admins can send invites." }, 403);

  let body: { email?: string; name?: string; note?: string; from?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim().slice(0, 120);
  const note = String(body.note ?? "").trim().slice(0, 1500);
  const from = String(body.from ?? "").trim().slice(0, 120) || "The CoveyTracker team";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "That email address doesn't look right." }, 400);

  // Record first: even if the email fails, the person can sign up.
  const { error: rpcError } = await sb.rpc("admin_invite_tester", { p_email: email, p_name: name || null });
  if (rpcError) return json({ error: rpcError.message }, 400);

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ error: "Invite recorded, but RESEND_API_KEY isn't set, so no email was sent.", recorded: true }, 500);
  const first = name.split(/\s+/)[0] || "there";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      reply_to: "support@coveytracker.com",
      subject: "You're invited to the CoveyTracker beta",
      html: inviteHtml(first, email, note, from),
      text: inviteText(first, email, note, from),
    }),
  });
  if (!res.ok) return json({ error: `Invite recorded, but the email didn't send (${res.status}): ${(await res.text()).slice(0, 200)}`, recorded: true }, 502);
  return json({ ok: true });
});
