import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { CLIENT_KEY, CLIENT_URL } from "@/lib/supabase/env";

// One-click unsubscribe (RFC 8058): mail apps POST here from the List-Unsubscribe header in our emails.
// Uses the public (anon) key: the database function only accepts a valid random token and says nothing else.
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? "";
  const s = req.nextUrl.searchParams.get("s");
  const scope = s === "coaching" || s === "briefing" ? s : "all";
  if (!/^[0-9a-f-]{36}$/i.test(token))
    return NextResponse.json({ ok: false }, { status: 400 });
  const sb = createClient<Database>(CLIENT_URL, CLIENT_KEY, {
    auth: { persistSession: false },
  });
  const { data, error } = await sb.rpc("unsubscribe_by_token", {
    p_token: token,
    p_scope: scope,
  });
  return NextResponse.json(
    { ok: !error && !!data?.ok },
    { status: !error && data?.ok ? 200 : 400 },
  );
}

// A plain visit (someone pasted the link) goes to the page that asks for a tap.
export function GET(req: NextRequest) {
  const url = req.nextUrl.clone();
  url.pathname = "/unsubscribe";
  return NextResponse.redirect(url);
}
