"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { emailAllowed, nextSeasonStart, type NotifyPrefs } from "@/lib/notify";
import { formatDate, todayISO } from "@/lib/seasons";

type Prefs = NotifyPrefs & { push: boolean };

/** Manage → Notifications: what this person gets by email (and push, once it exists). Per person, not per place. */
export default function NotificationPrefs() {
  const { sb, user } = useProperty();
  const [p, setP] = useState<Prefs | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const today = todayISO();

  useEffect(() => {
    let live = true;
    (async () => {
      let { data, error } = await sb
        .from("notification_prefs")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!error && !data)
        ({ data, error } = await sb
          .from("notification_prefs")
          .insert({})
          .select("*")
          .single());
      if (!live) return;
      if (error) return setMissing(true);
      setP(data as Prefs);
    })();
    return () => {
      live = false;
    };
  }, [sb, user.id]);

  async function save(patch: Partial<Omit<Prefs, "token">>) {
    if (!p) return;
    const before = p;
    setP({ ...p, ...patch });
    setBusy(true);
    setErr(null);
    const { error } = await sb
      .from("notification_prefs")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("user_id", user.id);
    setBusy(false);
    if (error) {
      setP(before);
      setErr("That didn't save. Check your connection and try again.");
    }
  }

  if (missing)
    return (
      <p className="text-sm text-bark">
        Notification settings need a one-time database update
        (notification_prefs).
      </p>
    );
  if (!p) return <p className="text-sm text-bark">Loading…</p>;

  const off = !!p.unsubscribed_at;
  const paused = !!p.paused_until && today < p.paused_until;
  const row = (key: "briefing" | "coaching", title: string, detail: string) => (
    <label className="flex items-start gap-3 py-2">
      <input
        type="checkbox"
        className="mt-1 h-5 w-5 accent-forest"
        checked={p[key] && !off}
        disabled={busy || off}
        onChange={(e) => save({ [key]: e.target.checked })}
      />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="block text-xs text-bark">{detail}</span>
      </span>
    </label>
  );

  return (
    <div className="space-y-2 text-sm">
      {off ? (
        <div className="rounded-xl bg-sand p-3">
          <p className="font-medium">
            You&apos;ve unsubscribed from CoveyTracker emails.
          </p>
          <button
            type="button"
            className="btn-secondary mt-2 min-h-0 py-1.5 text-sm"
            disabled={busy}
            onClick={() =>
              save({ unsubscribed_at: null, briefing: true, coaching: true })
            }
          >
            Turn emails back on
          </button>
        </div>
      ) : (
        <div className="divide-y divide-line">
          {row(
            "briefing",
            "Weekly briefing",
            "Thursdays in season: the weekend's scenting forecast, one tip, one number from your records. Monthly off-season.",
          )}
          {row(
            "coaching",
            "Setup tips and check-ins",
            "A few short notes while you're getting started, and an occasional check-in.",
          )}
          <label className="flex items-start gap-3 py-2 opacity-60">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={false}
              disabled
              readOnly
            />
            <span>
              <span className="block font-medium">Push notifications</span>
              <span className="block text-xs text-bark">
                Coming soon: a heads-up the evening before a great scenting
                morning.
              </span>
            </span>
          </label>
        </div>
      )}

      {!off && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
          {paused ? (
            <>
              <span className="text-xs text-bark">
                <Icon
                  name="pause_circle"
                  className="mr-1 align-middle text-[16px]"
                />
                Paused until {formatDate(p.paused_until!)}.
              </span>
              <button
                type="button"
                className="btn-ghost min-h-0 py-1 text-xs"
                disabled={busy}
                onClick={() => save({ paused_until: null })}
              >
                Resume now
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-ghost min-h-0 py-1 text-xs"
              disabled={busy}
              onClick={() => save({ paused_until: nextSeasonStart(today) })}
            >
              <Icon name="pause_circle" className="text-[16px]" /> Pause
              everything until next season
            </button>
          )}
          <button
            type="button"
            className="btn-ghost min-h-0 py-1 text-xs text-red-800"
            disabled={busy}
            onClick={() =>
              confirm(
                "Stop all CoveyTracker emails? Sign-in codes still arrive when you ask for one.",
              ) &&
              save({
                unsubscribed_at: new Date().toISOString(),
                briefing: false,
                coaching: false,
              })
            }
          >
            Unsubscribe from all
          </button>
        </div>
      )}
      <p className="text-xs text-bark">
        {emailAllowed(p, "briefing", today) ||
        emailAllowed(p, "coaching", today)
          ? "These are just for you, on every place you're part of. "
          : "Nothing will be emailed to you right now. "}
        Sign-in codes and invites always arrive.
      </p>
      {err && <p className="text-xs text-red-700">{err}</p>}
    </div>
  );
}
