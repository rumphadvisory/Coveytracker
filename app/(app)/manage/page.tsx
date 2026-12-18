"use client";

import SeasonSettings from "@/components/SeasonSettings";
import ParcelsManager from "@/components/ParcelsManager";
import CombineProperties from "@/components/CombineProperties";
import NotificationPrefs from "@/components/NotificationPrefs";
import { PlaceGame } from "@/components/GamePicker";
import { isHunterPlace, placeKind, placeWords } from "@/lib/places";
import { seasonForDate, todayISO } from "@/lib/seasons";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import PropertyFields, {
  coordsError,
  parseCoord,
  type PropertyValues,
} from "@/components/PropertyForm";
import { clearLocalCache, useProperty } from "@/components/PropertyProvider";
import { cacheClear } from "@/lib/cache";
import { totalQueued } from "@/lib/outbox";
import { ErrorNote, PageHeader } from "@/components/ui";
import type { MemberListRow, PropertyInviteRow, Role } from "@/types/database";
import SupportAccessNotice from "@/components/SupportAccessNotice";

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card space-y-3">
      <h2 className="h-section flex items-center gap-2">
        <Icon name={icon} className="text-forest" /> {title}
      </h2>
      {children}
    </section>
  );
}

export default function ManagePage() {
  const {
    sb,
    user,
    property,
    role,
    canManage,
    isOwner,
    dogs,
    courses,
    memberships,
    reloadRoster,
    reloadMemberships,
  } = useProperty();
  const hunter = isHunterPlace(property);
  const words = placeWords(property);
  const [guestMode, setGuestMode] = useState(false);
  const [guestOwner, setGuestOwner] = useState("");
  const [kennelName, setKennelName] = useState<string | null>(null);
  const [guestKennels, setGuestKennels] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = [
      ...new Set(
        [
          property.kennel_id,
          ...dogs
            .filter((d) => d._guest && d.kennel_id)
            .map((d) => d.kennel_id),
        ].filter(Boolean),
      ),
    ] as string[];
    if (!ids.length) return;
    sb.from("kennels")
      .select("id,name")
      .in("id", ids)
      .then(({ data }) => {
        const names = Object.fromEntries(
          (data ?? []).map((k) => [k.id, k.name]),
        );
        if (property.kennel_id)
          setKennelName(names[property.kennel_id] ?? null);
        setGuestKennels(names);
      });
  }, [sb, property.kennel_id, dogs]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Property settings
  const [values, setValues] = useState<PropertyValues>({
    name: property.name,
    lat: property.lat?.toString() ?? "",
    lng: property.lng?.toString() ?? "",
  });
  useEffect(() => {
    setValues({
      name: property.name,
      lat: property.lat?.toString() ?? "",
      lng: property.lng?.toString() ?? "",
    });
  }, [property]);

  async function saveProperty(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const bad = coordsError(values);
    if (bad) return setError(bad);
    const { error } = await sb
      .from("properties")
      .update({
        name: values.name.trim(),
        lat: parseCoord(values.lat, 90),
        lng: parseCoord(values.lng, 180),
      })
      .eq("id", property.id);
    if (error) return setError(error.message);
    setNotice("Property saved");
    reloadMemberships();
  }

  // Dogs & courses
  const [dogName, setDogName] = useState("");
  const [course, setCourse] = useState({ name: "", acres: "" });

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    setError(null);
    const { error } = await p;
    if (error) setError(error.message);
    await reloadRoster();
    return !error;
  }

  // Team
  const [members, setMembers] = useState<MemberListRow[]>([]);
  const [invites, setInvites] = useState<PropertyInviteRow[]>([]);
  const [invite, setInvite] = useState<{
    email: string;
    role: "handler" | "manager";
  }>({ email: "", role: "handler" });

  const loadTeam = useCallback(async () => {
    const [m, i] = await Promise.all([
      sb.rpc("property_member_list", { p_property: property.id }),
      sb
        .from("property_invites")
        .select("*")
        .eq("property_id", property.id)
        .order("created_at"),
    ]);
    setMembers((m.data as MemberListRow[] | null) ?? []);
    setInvites(i.data ?? []);
  }, [sb, property.id]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    const email = invite.email.trim().toLowerCase();
    if (!email) return;
    setError(null);
    const { error } = await sb
      .from("property_invites")
      .insert({ property_id: property.id, email, role: invite.role });
    if (error) return setError(error.message);
    setInvite({ ...invite, email: "" });
    setNotice(
      `Invited ${email}. They'll join when they sign in with that email.`,
    );
    loadTeam();
  }

  async function changeRole(id: string, r: Role) {
    const { error } = await sb
      .from("property_members")
      .update({ role: r })
      .eq("id", id);
    if (error) setError(error.message);
    loadTeam();
  }

  async function transferOwnership(m: MemberListRow) {
    if (
      !confirm(
        `Make ${m.email} the owner of ${property.name}?\n\nThey get full control, including the team and danger zone. You stay on as a manager, and can leave or be removed later. All records stay with the property.`,
      )
    )
      return;
    const { error } = await sb.rpc("transfer_ownership", {
      p_property: property.id,
      p_new_owner: m.user_id,
    });
    if (error) {
      return setError(
        /function|schema cache/i.test(error.message)
          ? "Ownership transfer needs a one-time database update (supabase/migrations/20261201000000_transfer_ownership.sql). Ask for the SQL link."
          : error.message,
      );
    }
    setNotice(`${m.email} is now the owner. You're a manager.`);
    reloadMemberships();
    loadTeam();
  }

  async function leaveProperty() {
    if (
      !confirm(
        `Leave ${property.name}? Your records stay with the property; you'll lose access until you're invited back.`,
      )
    )
      return;
    const { error } = await sb
      .from("property_members")
      .delete()
      .eq("property_id", property.id)
      .eq("user_id", user.id);
    if (error) return setError(error.message);
    window.location.href = "/home";
  }

  async function removeMember(m: MemberListRow) {
    if (!confirm(`Remove ${m.email} from ${property.name}?`)) return;
    const { error } = await sb.from("property_members").delete().eq("id", m.id);
    if (error) setError(error.message);
    loadTeam();
  }

  // Danger zone
  const [confirmName, setConfirmName] = useState("");
  async function clearHunts() {
    if (confirmName !== property.name) return;
    const { error } = await sb.rpc("clear_hunt_data", {
      p_property: property.id,
    });
    if (error) return setError(error.message);
    setConfirmName("");
    setNotice("All hunts and GPS marks were deleted.");
  }

  return (
    <>
      <PageHeader title="Manage" icon="settings" />
      <ErrorNote error={error} />
      {notice && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-forest-light p-3 text-sm text-forest-dark">
          <Icon name="check_circle" /> {notice}
          <button
            className="ml-auto"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
          >
            <Icon name="close" />
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Dogs" icon="pets">
          <p className="text-sm text-bark">
            {kennelName ? (
              <>
                Your dogs are in the <strong>{kennelName}</strong>. Dogs belong
                to their kennel, not the land, so each dog keeps one record
                wherever it hunts.{" "}
              </>
            ) : null}
            <Link
              href="/kennels"
              className="font-semibold text-forest underline"
            >
              Kennels
            </Link>{" "}
            has career stats and lets you bring dogs from your own string.
          </p>
          {canManage && (
            <form
              className="space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!dogName.trim()) return;
                const row: {
                  property_id: string;
                  name: string;
                  guest_owner?: string;
                } = { property_id: property.id, name: dogName.trim() };
                if (guestMode && guestOwner.trim())
                  row.guest_owner = guestOwner.trim();
                if (await run(sb.from("dogs").insert(row))) {
                  setDogName("");
                  setGuestOwner("");
                }
              }}
            >
              <div className="flex gap-2">
                <input
                  className="input"
                  placeholder={guestMode ? "Guest dog's name" : "Dog name"}
                  value={dogName}
                  onChange={(e) => setDogName(e.target.value)}
                />
                <button
                  className="btn-primary"
                  aria-label={guestMode ? "Add guest dog" : "Add dog"}
                >
                  <Icon name="add" />
                </button>
              </div>
              {guestMode && (
                <input
                  className="input"
                  placeholder="Whose dog? (e.g. J. Smith)"
                  value={guestOwner}
                  onChange={(e) => setGuestOwner(e.target.value)}
                />
              )}
              <button
                type="button"
                className="text-xs font-semibold text-forest"
                onClick={() => setGuestMode((g) => !g)}
              >
                {guestMode
                  ? "Add one of our dogs instead"
                  : "+ Add a guest dog (someone else's)"}
              </button>
            </form>
          )}
          <ul className="divide-y divide-line">
            {dogs.length === 0 && (
              <li className="py-2 text-sm text-bark">No dogs yet.</li>
            )}
            {dogs.map((d) => {
              const lent = d._guest && !d.guest_owner;
              return (
                <li key={d.id} className="flex items-center gap-2 py-2">
                  <span
                    className={`min-w-0 flex-1 font-medium ${d.active ? "" : "text-bark line-through"}`}
                  >
                    {d.name}
                    {d._guest && (
                      <span className="ml-1.5 rounded-full bg-sand-dark px-2 py-0.5 text-[11px] font-semibold text-bark">
                        Guest
                        {d.guest_owner
                          ? ` · ${d.guest_owner}`
                          : d.kennel_id && guestKennels[d.kennel_id]
                            ? ` · ${guestKennels[d.kennel_id]}`
                            : ""}
                      </span>
                    )}
                  </span>
                  {lent ? (
                    <button
                      className="btn-ghost min-h-0 py-1 text-xs"
                      onClick={() =>
                        run(
                          sb
                            .from("property_guest_dogs")
                            .delete()
                            .eq("property_id", property.id)
                            .eq("dog_id", d.id),
                        )
                      }
                    >
                      Remove guest
                    </button>
                  ) : (
                    canManage && (
                      <>
                        <button
                          className="btn-ghost min-h-0 py-1 text-xs"
                          onClick={() =>
                            run(
                              sb
                                .from("dogs")
                                .update({ active: !d.active })
                                .eq("id", d.id),
                            )
                          }
                        >
                          {d.active ? "Retire" : "Reactivate"}
                        </button>
                        <button
                          className="p-1 text-bark"
                          aria-label={`Delete ${d.name}`}
                          onClick={() =>
                            confirm(
                              `Delete ${d.name}? Their contact history on past hunts is deleted too. Retire instead to keep history.`,
                            ) && run(sb.from("dogs").delete().eq("id", d.id))
                          }
                        >
                          <Icon name="delete" className="text-[20px]" />
                        </button>
                      </>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Courses" icon="landscape">
          {canManage && (
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!course.name.trim()) return;
                const acres = parseFloat(course.acres);
                if (
                  await run(
                    sb.from("courses").insert({
                      property_id: property.id,
                      name: course.name.trim(),
                      acres: Number.isFinite(acres) ? acres : null,
                    }),
                  )
                )
                  setCourse({ name: "", acres: "" });
              }}
            >
              <input
                className="input"
                placeholder="Course name"
                value={course.name}
                onChange={(e) => setCourse({ ...course, name: e.target.value })}
              />
              <input
                className="input w-24"
                placeholder="Acres"
                inputMode="decimal"
                value={course.acres}
                onChange={(e) =>
                  setCourse({ ...course, acres: e.target.value })
                }
              />
              <button className="btn-primary" aria-label="Add course">
                <Icon name="add" />
              </button>
            </form>
          )}
          <ul className="divide-y divide-line">
            {courses.length === 0 && (
              <li className="py-2 text-sm text-bark">No courses yet.</li>
            )}
            {courses.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-2">
                <span className="flex-1 font-medium">{c.name}</span>
                {c.acres != null && (
                  <span className="text-xs text-bark">{c.acres} ac</span>
                )}
                {canManage && (
                  <Link
                    href={`/boundaries?course=${c.id}`}
                    className={`text-xs font-semibold underline ${c.boundary?.length ? "text-bark" : "text-forest"}`}
                  >
                    {c.boundary?.length ? "Redraw" : "Draw outline"}
                  </Link>
                )}
                {canManage && (
                  <button
                    className="p-1 text-bark"
                    aria-label={`Delete ${c.name}`}
                    onClick={() =>
                      confirm(
                        `Delete course ${c.name}? Past hunts stay but lose their course.`,
                      ) && run(sb.from("courses").delete().eq("id", c.id))
                    }
                  >
                    <Icon name="delete" className="text-[20px]" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section title={words.Place} icon={hunter ? "forest" : "home_work"}>
          <form onSubmit={saveProperty} className="space-y-3">
            <PropertyFields
              values={values}
              onChange={setValues}
              disabled={!canManage}
              nameLabel={hunter ? "Name of the place" : undefined}
              namePlaceholder={hunter ? "Pine Ridge WMA" : undefined}
            />
            {canManage && (
              <button className="btn-primary w-full">Save {words.place}</button>
            )}
          </form>
          <PlaceGame />
          {hunter && (
            <p className="text-xs text-bark">
              Hunter mode: hunting and scouting tools only. Land management
              (counts, harvest budgets, habitat work) is left to whoever manages
              this ground. Your marks are private to your hunting group.
            </p>
          )}
          <Link href="/onboarding" className="btn-ghost w-full text-sm">
            <Icon name="add_home_work" /> Add another place
          </Link>
        </Section>

        {!hunter && (
          <div id="parcels" className="scroll-mt-24">
            <Section title="Parcels" icon="layers">
              <ParcelsManager />
            </Section>
          </div>
        )}

        {!hunter &&
          isOwner &&
          memberships.some(
            (m) =>
              m.role === "owner" &&
              m.property.id !== property.id &&
              placeKind(m.property) === placeKind(property),
          ) && (
            <Section title="Combine into one farm" icon="merge">
              <CombineProperties />
            </Section>
          )}

        <div id="season" className="scroll-mt-24">
          <Section title="Hunting season" icon="event">
            <SeasonSettings season={seasonForDate(todayISO())} />
          </Section>
        </div>

        <div id="team" className="scroll-mt-24">
        <Section title={words.Team} icon="group">
          <SupportAccessNotice compact />
          <ul className="divide-y divide-line">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {m.email}
                  {m.user_id === user.id && (
                    <span className="text-bark"> (you)</span>
                  )}
                </span>
                {isOwner && m.role !== "owner" ? (
                  <>
                    <select
                      className="input w-auto py-1 text-xs"
                      value={m.role}
                      onChange={(e) => changeRole(m.id, e.target.value as Role)}
                    >
                      <option value="manager">manager</option>
                      <option value="handler">handler</option>
                    </select>
                    <button
                      className="p-1 text-bark"
                      aria-label={`Make ${m.email} the owner`}
                      title="Make owner"
                      onClick={() => transferOwnership(m)}
                    >
                      <Icon name="key" className="text-[20px]" />
                    </button>
                    <button
                      className="p-1 text-bark"
                      aria-label={`Remove ${m.email}`}
                      onClick={() => removeMember(m)}
                    >
                      <Icon name="person_remove" className="text-[20px]" />
                    </button>
                  </>
                ) : (
                  <span className="pill">{m.role}</span>
                )}
              </li>
            ))}
            {invites.map((i) => (
              <li
                key={i.id}
                className="flex items-center gap-2 py-2 text-sm text-bark"
              >
                <span className="min-w-0 flex-1 truncate">{i.email}</span>
                <span className="pill">invited · {i.role}</span>
                {isOwner && (
                  <button
                    className="p-1"
                    aria-label={`Revoke invite for ${i.email}`}
                    onClick={async () => {
                      await sb.from("property_invites").delete().eq("id", i.id);
                      loadTeam();
                    }}
                  >
                    <Icon name="close" className="text-[20px]" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="rounded-xl bg-sand p-3 text-xs text-bark">
            <strong className="text-ink">
              Records stay with the property.
            </strong>{" "}
            When a manager or dog man moves on, remove them and invite their
            replacement: every hunt, mark, count and plan stays here.
            {isOwner ? (
              <>
                {" "}
                To hand the whole property to someone (for example, the
                plantation owner), invite them, then tap{" "}
                <Icon name="key" className="align-middle text-[14px]" /> next to
                their name.
              </>
            ) : (
              " Their own login goes with them, ready to use at their next property."
            )}
          </div>
          {isOwner && (
            <form onSubmit={sendInvite} className="space-y-2">
              <input
                type="email"
                className="input"
                placeholder="Invite by email"
                value={invite.email}
                onChange={(e) =>
                  setInvite({ ...invite, email: e.target.value })
                }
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
                  <option value="handler">Handler</option>
                  <option value="manager">Manager</option>
                </select>
                <button className="btn-primary">
                  <Icon name="person_add" /> Invite
                </button>
              </div>
              <p className="text-xs text-bark">
                Share this site&apos;s address with them. When they sign in with
                the invited email they&apos;re added automatically.
              </p>
            </form>
          )}
        </Section>
        </div>

        <div id="notifications" className="scroll-mt-24">
          <Section title="Notifications" icon="notifications">
            <NotificationPrefs />
          </Section>
        </div>

        <Section title="Account" icon="account_circle">
          <p className="text-sm">
            Signed in as <strong>{user.email}</strong> ·{" "}
            <span className="pill">{role}</span>
          </p>
          <form
            action="/auth/signout"
            method="post"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const pending = totalQueued();
              if (
                pending &&
                !confirm(
                  `${pending} item(s) saved on this phone haven't uploaded yet and will be lost if you sign out. Sign out anyway?`,
                )
              )
                return;
              // Forget everything kept on this phone for this account before leaving.
              clearLocalCache();
              await cacheClear();
              navigator.serviceWorker?.controller?.postMessage({
                type: "clear",
              });
              form.submit();
            }}
          >
            <button className="btn-secondary w-full">
              <Icon name="logout" /> Sign out
            </button>
          </form>
          {isOwner ? (
            <p className="text-xs text-bark">
              To leave {property.name}, first make someone else the owner in
              Team.
            </p>
          ) : (
            <button
              className="btn-ghost w-full text-sm text-red-800"
              onClick={leaveProperty}
            >
              <Icon name="exit_to_app" /> Leave {property.name}
            </button>
          )}
        </Section>

        {isOwner && (
          <section className="card space-y-3 border-red-200">
            <h2 className="h-section flex items-center gap-2 text-red-800">
              <Icon name="warning" /> Danger zone
            </h2>
            <p className="text-sm">
              Clear <strong>all hunts, dog runs and GPS marks</strong> for{" "}
              {property.name}. Dogs, courses and covey counts are kept. This
              cannot be undone.
            </p>
            <input
              className="input"
              placeholder={`Type "${property.name}" to confirm`}
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
            />
            <button
              className="btn-danger w-full"
              disabled={confirmName !== property.name}
              onClick={clearHunts}
            >
              <Icon name="delete_forever" /> Clear all hunt data
            </button>
          </section>
        )}
      </div>
    </>
  );
}
