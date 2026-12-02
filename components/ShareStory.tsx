"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { stateAt } from "@/lib/regulations";
import {
  STORY_KINDS,
  US_STATES,
  cleanHandle,
  creditLine,
  locationWarnings,
  type StoryKind,
} from "@/lib/stories";

const MAX_SIDE = 2000;

/**
 * Re-draw the photo on a canvas and save it as a JPEG. That drops everything hidden in the file (EXIF),
 * including the GPS position phones write into photos, and keeps uploads small.
 */
async function cleanPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  } as ImageBitmapOptions).catch(() => createImageBitmap(file));
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bitmap.width * k);
  c.height = Math.round(bitmap.height * k);
  c.getContext("2d")!.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close?.();
  return new Promise((ok, bad) =>
    c.toBlob(
      (b) => (b ? ok(b) : bad(new Error("Couldn't read that photo."))),
      "image/jpeg",
      0.86,
    ),
  );
}

/** "Share with CoveyTracker": a photo and a line about what they saw, for CoveyTracker's Instagram and Facebook. */
export default function ShareStory({
  kind: initialKind = "covey",
  compact,
}: {
  kind?: StoryKind;
  compact?: boolean;
}) {
  const { sb, user, property, readOnly } = useProperty();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<StoryKind>(initialKind);
  const [caption, setCaption] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tagMe, setTagMe] = useState(false);
  const [ig, setIg] = useState("");
  const [fb, setFb] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const detected = useMemo(
    () =>
      property.hunting_season?.state ??
      (property.lat != null && property.lng != null
        ? stateAt(property.lat, property.lng)
        : null),
    [property.hunting_season?.state, property.lat, property.lng],
  );
  const [state, setState] = useState<string>(detected ?? "");
  useEffect(() => setState(detected ?? ""), [detected]);
  useEffect(() => {
    if (!photo) return setPreview(null);
    const u = URL.createObjectURL(photo);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const igH = ig.trim() ? cleanHandle(ig, "instagram") : null;
  const fbH = fb.trim() ? cleanHandle(fb, "facebook") : null;
  const handleBad = (ig.trim() && !igH) || (fb.trim() && !fbH);
  const credit = {
    state: state || null,
    tag_me: tagMe && !!(igH || fbH),
    instagram: igH,
    facebook: fbH,
  };
  const warnings = locationWarnings(caption, property.name);
  const canSend =
    caption.trim().length > 0 &&
    consent &&
    !handleBad &&
    (!tagMe || !!(igH || fbH)) &&
    !busy;

  function reset() {
    setCaption("");
    setPhoto(null);
    setTagMe(false);
    setIg("");
    setFb("");
    setConsent(false);
    setErr(null);
    setDone(false);
    setKind(initialKind);
  }

  async function send() {
    setErr(null);
    if (!navigator.onLine)
      return setErr(
        "Sharing needs a signal. Try again when you're back in range; your words stay here until then.",
      );
    setBusy(true);
    try {
      let photo_path: string | null = null;
      if (photo) {
        const blob = await cleanPhoto(photo);
        photo_path = `${user.id}/${crypto.randomUUID()}.jpg`;
        const { error } = await sb.storage
          .from("field-stories")
          .upload(photo_path, blob, { contentType: "image/jpeg" });
        if (error)
          throw new Error(
            /bucket/i.test(error.message)
              ? "Photo sharing needs a one-time setup on our side. Try without a photo for now."
              : error.message,
          );
      }
      const { error } = await sb.from("field_stories").insert({
        property_id: property.id,
        kind,
        caption: caption.trim(),
        photo_path,
        state: state || null,
        tag_me: credit.tag_me,
        instagram: credit.tag_me ? igH : null,
        facebook: credit.tag_me ? fbH : null,
        consent: true,
      });
      if (error)
        throw new Error(
          /field_stories/.test(error.message)
            ? "Sharing needs a one-time database update on our side (field_stories)."
            : error.message,
        );
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't send. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (readOnly) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (reset(), setOpen(true))}
        className={
          compact
            ? "btn-ghost min-h-0 px-2 py-1 text-sm"
            : "btn-secondary min-h-0 py-2 text-sm"
        }
      >
        <Icon name="photo_camera" className="text-[18px]" /> Share with
        CoveyTracker
      </button>
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/40 sm:items-center print:hidden"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Share with CoveyTracker"
              className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl"
              style={{
                paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2 flex items-center gap-2">
                <h2 className="h-section flex-1">Share with CoveyTracker</h2>
                <button
                  type="button"
                  className="p-1 text-bark"
                  aria-label="Close"
                  onClick={() => setOpen(false)}
                >
                  <Icon name="close" />
                </button>
              </div>
              {done ? (
                <div className="space-y-3 text-sm">
                  <p className="flex items-start gap-2 rounded-xl bg-forest-light p-3 text-forest-dark">
                    <Icon name="check_circle" /> Thanks! We&apos;ll take a look
                    and may share it on CoveyTracker&apos;s Instagram and
                    Facebook as &ldquo;{creditLine(credit)}&rdquo;.
                  </p>
                  <button
                    type="button"
                    className="btn-primary w-full"
                    onClick={() => setOpen(false)}
                  >
                    Done
                  </button>
                </div>
              ) : (
                <div className="space-y-3 text-sm">
                  <p className="text-bark">
                    Saw something worth sharing while scouting or hunting? Send
                    it in and we may post it on CoveyTracker&apos;s Instagram
                    and Facebook.
                  </p>

                  <div
                    className="flex flex-wrap gap-1.5"
                    role="radiogroup"
                    aria-label="What did you see?"
                  >
                    {STORY_KINDS.map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        role="radio"
                        aria-checked={kind === k.id}
                        onClick={() => setKind(k.id)}
                        className={`chip min-h-0 px-2.5 py-1 text-xs ${kind === k.id ? "chip-on" : ""}`}
                      >
                        <Icon name={k.icon} className="text-[16px]" /> {k.label}
                      </button>
                    ))}
                  </div>

                  <div>
                    {preview ? (
                      <div className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={preview}
                          alt="Your photo"
                          className="max-h-64 w-full rounded-xl object-cover"
                        />
                        <button
                          type="button"
                          className="absolute right-2 top-2 rounded-full bg-white/90 p-1 shadow"
                          aria-label="Remove photo"
                          onClick={() => setPhoto(null)}
                        >
                          <Icon name="close" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary w-full py-6"
                        onClick={() => fileRef.current?.click()}
                      >
                        <Icon name="add_a_photo" /> Add a photo
                      </button>
                    )}
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => (
                        setPhoto(e.target.files?.[0] ?? null),
                        (e.target.value = "")
                      )}
                    />
                    <p className="mt-1 text-xs text-bark">
                      The photo&apos;s hidden location data is removed on your
                      phone before it&apos;s sent.
                    </p>
                  </div>

                  <label className="block">
                    <span className="label">What did you see?</span>
                    <textarea
                      className="input min-h-[96px]"
                      maxLength={600}
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Belle pointed a covey of 14 at first light, right where the burn met the broomsedge."
                    />
                    <span className="mt-1 block text-xs text-bark">
                      Leave out the name of the place and anything that would
                      give away where it is.
                    </span>
                  </label>
                  {warnings.length > 0 && (
                    <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900">
                      <Icon
                        name="warning"
                        className="mr-1 align-middle text-[16px]"
                      />
                      {warnings.join(" ")} Consider taking it out.
                    </p>
                  )}

                  <fieldset className="space-y-2 rounded-xl border border-line p-3">
                    <legend className="px-1 text-xs font-semibold text-bark">
                      How you&apos;re credited
                    </legend>
                    <label className="flex items-start gap-2">
                      <input
                        type="radio"
                        className="mt-1 accent-forest"
                        checked={!tagMe}
                        onChange={() => setTagMe(false)}
                      />
                      <span>
                        <span className="block font-medium">
                          Keep me anonymous
                        </span>
                        <span className="block text-xs text-bark">
                          Shown as &ldquo;CoveyTracker member in{" "}
                          <select
                            className="rounded border border-line bg-white px-1 py-0.5 text-xs"
                            value={state}
                            onChange={(e) => setState(e.target.value)}
                            aria-label="Your state"
                          >
                            <option value="">(no state)</option>
                            {Object.entries(US_STATES).map(([c, n]) => (
                              <option key={c} value={c}>
                                {n}
                              </option>
                            ))}
                          </select>
                          &rdquo;. No name, place or location.
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2">
                      <input
                        type="radio"
                        className="mt-1 accent-forest"
                        checked={tagMe}
                        onChange={() => setTagMe(true)}
                      />
                      <span>
                        <span className="block font-medium">Tag me</span>
                        <span className="block text-xs text-bark">
                          We&apos;ll credit your own Instagram or Facebook
                          handle.
                        </span>
                      </span>
                    </label>
                    {tagMe && (
                      <div className="grid gap-2 pl-6 sm:grid-cols-2">
                        <input
                          className="input py-1.5 text-sm"
                          placeholder="Instagram @handle"
                          value={ig}
                          onChange={(e) => setIg(e.target.value)}
                        />
                        <input
                          className="input py-1.5 text-sm"
                          placeholder="Facebook username"
                          value={fb}
                          onChange={(e) => setFb(e.target.value)}
                        />
                        {handleBad && (
                          <p className="text-xs text-red-700 sm:col-span-2">
                            That handle doesn&apos;t look right. Use just the
                            handle, like @pinehill.dogs.
                          </p>
                        )}
                      </div>
                    )}
                    <p className="text-xs text-forest-dark">
                      Credit line: <strong>{creditLine(credit)}</strong>
                    </p>
                  </fieldset>

                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5 accent-forest"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    <span className="text-xs text-bark">
                      CoveyTracker may post this photo and text on its Instagram
                      and Facebook, credited as above. It&apos;s mine to share,
                      and no location beyond the state is ever posted.
                    </span>
                  </label>

                  {err && <p className="text-xs text-red-700">{err}</p>}
                  <button
                    type="button"
                    className="btn-primary w-full"
                    disabled={!canSend}
                    onClick={send}
                  >
                    {busy ? "Sending…" : "Send to CoveyTracker"}
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
