"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import PropertyFields, {
  coordsError,
  parseCoord,
  type PropertyValues,
} from "@/components/PropertyForm";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/data";
import {
  PLACE_KINDS,
  SETUP_KINDS,
  isHunterPlace,
  type PlaceKind,
} from "@/lib/places";

type Step = "kind" | "property" | "outline" | "roster" | "team";

function QuickList({
  label,
  placeholder,
  items,
  onAdd,
  onRemove,
}: {
  label: string;
  placeholder: string;
  items: string[];
  onAdd: (v: string) => void;
  onRemove: (i: number) => void;
}) {
  const [v, setV] = useState("");
  return (
    <div>
      <span className="label">{label}</span>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) onAdd(v.trim());
          setV("");
        }}
      >
        <input
          className="input"
          placeholder={placeholder}
          value={v}
          onChange={(e) => setV(e.target.value)}
        />
        <button className="btn-secondary" aria-label={`Add ${label}`}>
          <Icon name="add" />
        </button>
      </form>
      {items.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {items.map((x, i) => (
            <span key={`${x}-${i}`} className="chip">
              {x}
              <button
                type="button"
                onClick={() => onRemove(i)}
                aria-label={`Remove ${x}`}
              >
                <Icon name="close" className="text-[16px]" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Onboarding() {
  const sb = createClient();
  const router = useRouter();
  const [step, setStep] = useState<Step>("kind");
  const [kind, setKind] = useState<PlaceKind>("property");
  const hunter = isHunterPlace({ kind });
  const [values, setValues] = useState<PropertyValues>({
    name: "",
    lat: "",
    lng: "",
  });
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const [courses, setCourses] = useState<string[]>([]);
  const [dogs, setDogs] = useState<string[]>([]);
  const [kennelName, setKennelName] = useState("");
  const [invite, setInvite] = useState({
    email: "",
    role: "handler" as "handler" | "manager",
  });
  const [invited, setInvited] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasOthers, setHasOthers] = useState(false);

  useEffect(() => {
    // Pick up invites first — an invited user shouldn't have to create a property.
    (async () => {
      const { data: accepted } = await sb.rpc("accept_pending_invites");
      const { count } = await sb
        .from("property_members")
        .select("id", { count: "exact", head: true });
      // Back from outlining the property (Boundaries → Continue setup): pick up where we left off.
      const q = new URLSearchParams(window.location.search);
      const back = q.get("property");
      const at = q.get("step");
      if (back && (at === "roster" || at === "team")) {
        const { data: p } = await sb
          .from("properties")
          .select("id, name")
          .eq("id", back)
          .maybeSingle();
        if (p) {
          setPropertyId(p.id);
          setValues((v) => ({ ...v, name: p.name }));
          setKennelName(`${p.name} Kennel`);
          setStep(at);
          setHasOthers(true);
          return;
        }
      }
      if ((accepted ?? 0) > 0) router.replace("/home");
      else setHasOthers((count ?? 0) > 0);
    })();
  }, [sb, router]);

  async function createProperty(e: React.FormEvent) {
    e.preventDefault();
    const bad = coordsError(values);
    if (bad) return setError(bad);
    setBusy(true);
    setError(null);
    const { data: auth } = await sb.auth.getUser();
    const { data, error } = await sb
      .from("properties")
      .insert({
        name: values.name.trim(),
        lat: parseCoord(values.lat, 90),
        lng: parseCoord(values.lng, 180),
        owner_id: auth.user!.id,
        // Only sent for hunter places, so land setup works before the places migration is applied.
        ...(kind !== "property" ? { kind } : {}),
      })
      .select("id")
      .single();
    setBusy(false);
    if (error) return setError(error.message);
    setPropertyId(data.id);
    setKennelName(`${values.name.trim()} Kennel`);
    try {
      // Open the app on the new property (outlining happens there next).
      localStorage.setItem("ct:propertyId", data.id);
      sessionStorage.setItem("ct:session-property", data.id);
    } catch {}
    // Public land and leases aren't yours to outline or divide into courses: straight to dogs.
    setStep(hunter ? "roster" : "outline");
  }

  async function saveRoster() {
    if (!propertyId) return;
    setBusy(true);
    setError(null);
    try {
      if (courses.length) {
        const { error } = await sb
          .from("courses")
          .insert(courses.map((name) => ({ name, property_id: propertyId })));
        if (error) throw error;
      }
      if (dogs.length) {
        const { error } = await sb
          .from("dogs")
          .insert(dogs.map((name) => ({ name, property_id: propertyId })));
        if (error) throw error;
      }
      // Every property gets a home kennel automatically; let them name it here.
      const name = kennelName.trim();
      if (name) {
        const { data: prop } = await sb
          .from("properties")
          .select("kennel_id")
          .eq("id", propertyId)
          .single();
        if (prop?.kennel_id)
          await sb
            .from("kennels")
            .update({ name: name.slice(0, 120) })
            .eq("id", prop.kennel_id);
      }
      setStep("team");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!propertyId || !invite.email.trim()) return;
    setBusy(true);
    setError(null);
    const email = invite.email.trim().toLowerCase();
    const { error } = await sb
      .from("property_invites")
      .insert({ property_id: propertyId, email, role: invite.role });
    setBusy(false);
    if (error) return setError(error.message);
    setInvited((l) => [...l, `${email} (${invite.role})`]);
    setInvite({ ...invite, email: "" });
  }

  const steps: Step[] = hunter
    ? ["kind", "property", "roster", "team"]
    : ["kind", "property", "outline", "roster", "team"];
  const stepName: Record<Step, string> = hunter
    ? {
        kind: "Where you hunt",
        property: "The place",
        outline: "Outline",
        roster: "Dogs and kennel",
        team: "Your hunting group",
      }
    : {
        kind: "Where you hunt",
        property: "The property",
        outline: "Outline the property",
        roster: "Courses, dogs and kennel",
        team: "Your team",
      };

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <div className="mb-6 flex items-center gap-3">
        <Image
          src="/logo-mark.png"
          alt=""
          width={48}
          height={48}
          className="h-12 w-12"
        />
        <div>
          <h1 className="h-page">
            {hunter ? "Set up a hunting place" : "Set up your property"}
          </h1>
          <p className="text-sm text-bark">
            Step {steps.indexOf(step) + 1} of {steps.length} · {stepName[step]}
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {step === "kind" && (
        <div className="card space-y-3">
          <p className="text-sm text-bark">
            Where will you use CoveyTracker? You can add more places later.
          </p>
          <div
            className="space-y-2"
            role="radiogroup"
            aria-label="Kind of place"
          >
            {SETUP_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left ${kind === k ? "border-forest bg-forest-light/50" : "border-line bg-white"}`}
              >
                <Icon name={PLACE_KINDS[k].icon} className="text-forest" />
                <span>
                  <span className="block font-semibold text-ink">
                    {PLACE_KINDS[k].label}
                  </span>
                  <span className="block text-xs text-bark">
                    {PLACE_KINDS[k].hint}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="text-xs text-bark">
            {hunter
              ? "Hunter mode: plan hunts, mark coveys and points, and keep your daily count against the bag limit. Your marks are private to you and the hunting group you invite."
              : "The full toolkit: outlines and courses, covey counts, harvest budgets, habitat work and reports."}
          </p>
          <button
            className="btn-primary w-full"
            onClick={() => setStep("property")}
          >
            Continue <Icon name="arrow_forward" />
          </button>
          {hasOthers && (
            <Link href="/home" className="btn-ghost w-full">
              Cancel
            </Link>
          )}
        </div>
      )}

      {step === "property" && (
        <form onSubmit={createProperty} className="card space-y-4">
          {hunter ? (
            <p className="text-sm text-bark">
              Name the place (for example the WMA or the farm you lease) and set
              its location: tap <strong>Use my current location</strong> when
              you&apos;re there, or paste coordinates from Google Maps. The
              location centers your maps and weather and tells the app which
              state&apos;s season and bag limit apply.
            </p>
          ) : (
            <p className="text-sm text-bark">
              Give the property a name and set its location. The easiest way:
              stand on the property and tap{" "}
              <strong>Use my current location</strong>, or paste coordinates
              from Google Maps. The location centers your maps and weather and
              tells the app which state&apos;s season applies.
            </p>
          )}
          <PropertyFields
            values={values}
            onChange={setValues}
            namePlaceholder={hunter ? "Silver Lake WMA" : undefined}
            nameLabel={hunter ? "Name of the place" : undefined}
          />
          <button
            className="btn-primary w-full"
            disabled={busy || !values.name.trim()}
          >
            {hunter ? "Add this place" : "Create property"}{" "}
            <Icon name="arrow_forward" />
          </button>
          <button
            type="button"
            className="btn-ghost w-full"
            onClick={() => setStep("kind")}
          >
            Back
          </button>
        </form>
      )}

      {step === "outline" && (
        <div className="card space-y-4">
          <p className="text-sm text-bark">
            Now draw {values.name.trim() || "the property"}&apos;s boundary. It
            puts the property on your map, sets your acres, and lets the app
            know which course you&apos;re standing on. Three ways to do it:
          </p>
          <ul className="space-y-2 text-sm">
            <li className="flex gap-2">
              <Icon name="upload_file" className="text-forest" />
              <span>
                <strong>Upload a file</strong> from onX, Google Earth or a
                survey (KML, KMZ, GPX or GeoJSON).
              </span>
            </li>
            <li className="flex gap-2">
              <Icon name="directions_walk" className="text-forest" />
              <span>
                <strong>Walk the boundary</strong> with your phone, dropping
                corners or tracing as you go.
              </span>
            </li>
            <li className="flex gap-2">
              <Icon name="touch_app" className="text-forest" />
              <span>
                <strong>Tap the corners</strong> on the satellite map.
              </span>
            </li>
          </ul>
          <a href="/boundaries?setup=1" className="btn-primary w-full">
            <Icon name="polyline" /> Outline it now
          </a>
          <button
            className="btn-ghost w-full"
            onClick={() => setStep("roster")}
          >
            Skip for now <Icon name="arrow_forward" />
          </button>
          <p className="text-xs text-bark">
            Several separate tracts? Outline them all: each one becomes a parcel
            of the farm.
          </p>
        </div>
      )}

      {step === "roster" && (
        <div className="card space-y-4">
          {hunter ? (
            <p className="text-sm text-bark">
              Add your <strong>dogs</strong> (just names for now). Their
              contacts and Garmin tracks build each dog&apos;s record. No dogs?
              Skip this.
            </p>
          ) : (
            <p className="text-sm text-bark">
              <strong>Courses</strong> are the areas you hunt (for example Big
              Woods or Pond Field). Type a name and tap <strong>+</strong>.
              You&apos;ll draw them on the map later. <strong>Dogs</strong> are
              just names for now. No courses yet? Skip this and use{" "}
              <strong>Scout</strong> to find where the coveys are first.
            </p>
          )}
          {!hunter && (
            <QuickList
              label="Courses"
              placeholder="e.g. Big Woods"
              items={courses}
              onAdd={(v) => setCourses((l) => [...l, v])}
              onRemove={(i) => setCourses((l) => l.filter((_, j) => j !== i))}
            />
          )}
          <label className="block">
            <span className="label">Your kennel&apos;s name</span>
            <input
              className="input"
              value={kennelName}
              maxLength={120}
              onChange={(e) => setKennelName(e.target.value)}
              placeholder="e.g. Pine Hill Kennel"
            />
            <span className="mt-1 block text-xs text-bark">
              Your dogs live in your kennel, not on the land, so each dog keeps
              one record wherever it hunts. Career stats are visible to your
              kennel only.
            </span>
          </label>
          <QuickList
            label="Dogs"
            placeholder="e.g. Belle"
            items={dogs}
            onAdd={(v) => setDogs((l) => [...l, v])}
            onRemove={(i) => setDogs((l) => l.filter((_, j) => j !== i))}
          />
          <p className="text-xs text-bark">
            You can add, rename or retire {hunter ? "dogs" : "courses and dogs"}{" "}
            any time in Manage.
          </p>
          <button
            className="btn-primary w-full"
            onClick={saveRoster}
            disabled={busy}
          >
            {courses.length || dogs.length ? "Save & continue" : "Continue"}{" "}
            <Icon name="arrow_forward" />
          </button>
        </div>
      )}

      {step === "team" && (
        <div className="card space-y-4">
          {hunter ? (
            <p className="text-sm text-bark">
              Optional: invite the people you hunt with. Everyone in the group
              sees the same marks, hunts and plans; nobody else does.{" "}
              <strong>Hunters</strong> log hunts and marks;{" "}
              <strong>organizers</strong> can also edit dogs and the
              place&apos;s settings.
            </p>
          ) : (
            <p className="text-sm text-bark">
              Invite the people who hunt or manage the property.{" "}
              <strong>Handlers</strong> (dog men, guides) log hunts, marks and
              counts. <strong>Managers</strong> can also set up dogs, courses
              and season dates. You can do this later too.
            </p>
          )}
          <form onSubmit={sendInvite} className="space-y-2">
            <span className="label">
              {hunter ? "Invite your hunting group" : "Invite your team"}
            </span>
            <input
              type="email"
              className="input"
              placeholder={
                hunter ? "friend@example.com" : "handler@plantation.com"
              }
              value={invite.email}
              onChange={(e) => setInvite({ ...invite, email: e.target.value })}
            />
            <div className="flex gap-2">
              <select
                className="input"
                value={invite.role}
                onChange={(e) =>
                  setInvite({
                    ...invite,
                    role: e.target.value as "handler" | "manager",
                  })
                }
              >
                <option value="handler">
                  {hunter
                    ? "Hunter — log hunts & marks"
                    : "Handler — log hunts & marks"}
                </option>
                <option value="manager">
                  {hunter
                    ? "Organizer — also edit dogs & settings"
                    : "Manager — also manage dogs/courses"}
                </option>
              </select>
              <button className="btn-secondary" disabled={busy}>
                Invite
              </button>
            </div>
          </form>
          {invited.length > 0 && (
            <ul className="space-y-1 text-sm">
              {invited.map((x) => (
                <li
                  key={x}
                  className="flex items-center gap-1 text-forest-dark"
                >
                  <Icon name="check" className="text-[18px]" /> {x}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-bark">
            Invitees just sign in at this site with that email — they&apos;ll be
            added to your {hunter ? "group" : "property"} automatically.
          </p>
          <button
            className="btn-primary w-full"
            onClick={() => router.replace("/home")}
          >
            <Icon name="check_circle" />{" "}
            {invited.length ? "Done: go to Home" : "Skip for now: go to Home"}
          </button>
          <p className="text-center text-xs text-bark">
            Home has a short checklist for the rest:{" "}
            {hunter
              ? "season dates and offline maps"
              : "drawing your courses, season dates and offline maps"}
            .
          </p>
        </div>
      )}
    </main>
  );
}
