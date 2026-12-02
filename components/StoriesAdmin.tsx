"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { createClient } from "@/lib/supabase/client";
import {
  STORY_KINDS,
  US_STATES,
  creditLine,
  locationWarnings,
  postText,
} from "@/lib/stories";
import type { FieldStoryRow } from "@/types/database";

const STATUS: Record<FieldStoryRow["status"], string> = {
  new: "New",
  approved: "Approved",
  posted: "Posted",
  declined: "Declined",
};
const when = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Command center → Stories: members' field stories to review, copy and post on Instagram and Facebook. */
export default function StoriesAdmin({
  placeName,
  onChange,
}: {
  placeName: (id: string | null) => string | null;
  onChange: () => void;
}) {
  const sb = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<FieldStoryRow[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const [filter, setFilter] = useState<"open" | "posted" | "declined">("open");
  const [copied, setCopied] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb
      .from("field_stories")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) return setMissing(true);
    const list = (data ?? []) as FieldStoryRow[];
    setRows(list);
    // Photos are private: short-lived links for viewing and downloading here.
    const paths = list.map((r) => r.photo_path).filter((p): p is string => !!p);
    if (paths.length) {
      const { data: signed } = await sb.storage
        .from("field-stories")
        .createSignedUrls(paths, 3600);
      setUrls(
        Object.fromEntries(
          (signed ?? [])
            .filter((s) => s.signedUrl)
            .map((s) => [s.path, s.signedUrl]),
        ),
      );
    }
  }, [sb]);
  useEffect(() => {
    load();
  }, [load]);

  async function setStatus(r: FieldStoryRow, status: FieldStoryRow["status"]) {
    setErr(null);
    const { error } = await sb
      .from("field_stories")
      .update({
        status,
        posted_at: status === "posted" ? new Date().toISOString() : null,
      })
      .eq("id", r.id);
    if (error) return setErr(error.message);
    load();
    onChange();
  }

  async function copy(r: FieldStoryRow, network: "instagram" | "facebook") {
    await navigator.clipboard.writeText(postText(r, network)).catch(() => {});
    setCopied(`${r.id}:${network}`);
    setTimeout(() => setCopied(null), 1600);
  }

  if (missing)
    return (
      <p className="card text-sm text-bark">
        Stories need a one-time database update
        (supabase/migrations/20261217000000_field_stories.sql).
      </p>
    );
  if (!rows) return <p className="py-6 text-center text-bark">Loading…</p>;
  const shown = rows.filter((r) =>
    filter === "open"
      ? r.status === "new" || r.status === "approved"
      : r.status === filter,
  );

  return (
    <div className="space-y-3">
      <p className="text-sm text-bark">
        Members send these with <strong>Share with CoveyTracker</strong> on
        Scout and hunt pages. Credit is anonymous by state unless they asked to
        be tagged. Photos arrive with their location data removed.
      </p>
      <div className="flex gap-1">
        {(
          [
            ["open", "To review"],
            ["posted", "Posted"],
            ["declined", "Declined"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            className={`chip min-h-0 px-2.5 py-1 text-xs ${filter === k ? "chip-on" : ""}`}
            onClick={() => setFilter(k)}
          >
            {l} (
            {
              rows.filter((r) =>
                k === "open"
                  ? r.status === "new" || r.status === "approved"
                  : r.status === k,
              ).length
            }
            )
          </button>
        ))}
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      {shown.length === 0 && (
        <p className="card text-sm text-bark">Nothing here yet.</p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {shown.map((r) => {
          const url = r.photo_path ? urls[r.photo_path] : null;
          const warn = locationWarnings(r.caption, placeName(r.property_id));
          const kind = STORY_KINDS.find((k) => k.id === r.kind);
          return (
            <li key={r.id} className="card space-y-2 p-3 text-sm">
              {url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={url}
                  alt=""
                  className="max-h-72 w-full rounded-xl object-cover"
                />
              ) : r.photo_path ? (
                <div className="h-40 animate-pulse rounded-xl bg-sand-dark" />
              ) : (
                <p className="rounded-xl bg-sand p-3 text-xs text-bark">
                  No photo
                </p>
              )}
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-bark">
                <span className="pill">{STATUS[r.status]}</span>
                {kind && (
                  <span className="flex items-center gap-1">
                    <Icon name={kind.icon} className="text-[14px]" />{" "}
                    {kind.label}
                  </span>
                )}
                <span>· {when(r.created_at)}</span>
                {r.state && <span>· {US_STATES[r.state] ?? r.state}</span>}
              </div>
              <p className="whitespace-pre-wrap">{r.caption}</p>
              <p className="text-xs font-semibold text-forest-dark">
                {creditLine(r)}
              </p>
              {warn.length > 0 && (
                <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                  <Icon
                    name="warning"
                    className="mr-1 align-middle text-[14px]"
                  />{" "}
                  {warn.join(" ")} Edit it out before posting.
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className="btn-secondary min-h-0 px-2.5 py-1 text-xs"
                  onClick={() => copy(r, "instagram")}
                >
                  <Icon name="content_copy" className="text-[16px]" />{" "}
                  {copied === `${r.id}:instagram` ? "Copied" : "Instagram text"}
                </button>
                <button
                  type="button"
                  className="btn-secondary min-h-0 px-2.5 py-1 text-xs"
                  onClick={() => copy(r, "facebook")}
                >
                  <Icon name="content_copy" className="text-[16px]" />{" "}
                  {copied === `${r.id}:facebook` ? "Copied" : "Facebook text"}
                </button>
                {url && (
                  <a
                    href={url}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary min-h-0 px-2.5 py-1 text-xs"
                  >
                    <Icon name="download" className="text-[16px]" /> Photo
                  </a>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 border-t border-line pt-2">
                {r.status === "new" && (
                  <button
                    type="button"
                    className="btn-ghost min-h-0 px-2 py-1 text-xs"
                    onClick={() => setStatus(r, "approved")}
                  >
                    Approve
                  </button>
                )}
                {r.status !== "posted" && (
                  <button
                    type="button"
                    className="btn-ghost min-h-0 px-2 py-1 text-xs text-forest"
                    onClick={() => setStatus(r, "posted")}
                  >
                    <Icon name="check" className="text-[16px]" /> Mark posted
                  </button>
                )}
                {r.status !== "declined" && r.status !== "posted" && (
                  <button
                    type="button"
                    className="btn-ghost min-h-0 px-2 py-1 text-xs text-red-800"
                    onClick={() => setStatus(r, "declined")}
                  >
                    Decline
                  </button>
                )}
                {(r.status === "declined" || r.status === "posted") && (
                  <button
                    type="button"
                    className="btn-ghost min-h-0 px-2 py-1 text-xs"
                    onClick={() => setStatus(r, "new")}
                  >
                    Back to review
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
