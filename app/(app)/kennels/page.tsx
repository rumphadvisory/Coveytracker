"use client";

import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { useProperty } from "@/components/PropertyProvider";
import { ErrorNote, PageHeader } from "@/components/ui";
import { errorMessage } from "@/lib/data";
import { careerSummary } from "@/lib/kennels";
import type { DogCareerRow, DogRow, KennelRole } from "@/types/database";

interface MyKennel {
  id: string;
  name: string;
  role: KennelRole;
}

const SQL_HINT = "Kennels need a one-time database update (supabase/migrations/20261206000000_kennels.sql).";

export default function KennelsPage() {
  const { sb, user, property, memberships, dogs: roster, reloadRoster } = useProperty();
  const [kennels, setKennels] = useState<MyKennel[] | null>(null);
  const [dogs, setDogs] = useState<DogRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [newKennel, setNewKennel] = useState("");

  const load = useCallback(async () => {
    setError(null);
    const { data, error } = await sb.from("kennel_members").select("role, kennel:kennels(id,name)").eq("user_id", user.id);
    if (error) return setError(/kennel/i.test(error.message) && /exist|schema/i.test(error.message) ? SQL_HINT : errorMessage(error));
    const list = ((data ?? []) as unknown as { role: KennelRole; kennel: { id: string; name: string } | null }[])
      .filter((r) => r.kennel)
      .map((r) => ({ id: r.kennel!.id, name: r.kennel!.name, role: r.role }))
      .sort((a, b) => a.name.localeCompare(b.name));
    setKennels(list);
    if (list.length) {
      const d = await sb.from("dogs").select("*").in("kennel_id", list.map((k) => k.id)).order("name");
      setDogs(d.data ?? []);
    } else setDogs([]);
  }, [sb, user.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function createKennel(e: React.FormEvent) {
    e.preventDefault();
    if (!newKennel.trim()) return;
    const { error } = await sb.from("kennels").insert({ name: newKennel.trim(), created_by: user.id });
    if (error) return setError(errorMessage(error));
    setNewKennel("");
    load();
  }

  const homeKennel = property.kennel_id ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Kennels" icon="pets" />
      <p className="-mt-2 text-sm text-bark">
        Dogs belong to a kennel, not the land. A dog&apos;s career (every property it has hunted) is only visible to its
        kennel. Each property sees how dogs did on its own ground.
      </p>
      <ErrorNote error={error} />
      {kennels === null && !error && <p className="text-sm text-bark">Loading…</p>}
      {kennels?.map((k) => (
        <KennelCard
          key={k.id}
          kennel={k}
          dogs={dogs.filter((d) => d.kennel_id === k.id)}
          otherKennels={kennels.filter((x) => x.id !== k.id)}
          isHome={k.id === homeKennel}
          propertyName={property.name}
          onRoster={new Set(roster.map((d) => d.id))}
          homePropertyId={memberships.find((m) => m.property.kennel_id === k.id)?.property.id ?? null}
          onChange={async () => {
            await load();
            await reloadRoster();
          }}
        />
      ))}
      <section className="card space-y-2">
        <h2 className="h-section">Start a kennel</h2>
        <p className="text-sm text-bark">For a personal string you take to different properties (for example &ldquo;Ethan&apos;s string&rdquo;).</p>
        <form onSubmit={createKennel} className="flex gap-2">
          <input className="input" placeholder="Kennel name" value={newKennel} onChange={(e) => setNewKennel(e.target.value)} maxLength={120} />
          <button className="btn-primary" disabled={!newKennel.trim()}>
            <Icon name="add" /> Create
          </button>
        </form>
      </section>
    </div>
  );
}

function KennelCard({
  kennel,
  dogs,
  otherKennels,
  isHome,
  propertyName,
  onRoster,
  homePropertyId,
  onChange,
}: {
  kennel: MyKennel;
  dogs: DogRow[];
  otherKennels: MyKennel[];
  isHome: boolean;
  propertyName: string;
  onRoster: Set<string>;
  homePropertyId: string | null;
  onChange: () => Promise<void>;
}) {
  const { sb, property } = useProperty();
  const manager = kennel.role === "owner" || kennel.role === "manager";
  const [name, setName] = useState(kennel.name);
  const [members, setMembers] = useState<{ user_id: string; email: string; role: KennelRole }[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "manager">("member");
  const [dogName, setDogName] = useState("");
  const [career, setCareer] = useState<Record<string, DogCareerRow[] | "loading">>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setName(kennel.name), [kennel.name]);

  async function act(p: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    const { error } = await p;
    setBusy(false);
    if (error) {
      setError(errorMessage(error));
      return false;
    }
    await onChange();
    return true;
  }

  async function loadMembers() {
    const { data, error } = await sb.rpc("kennel_member_list", { p_kennel: kennel.id });
    if (error) return setError(errorMessage(error));
    setMembers(data ?? []);
  }

  async function toggleCareer(dogId: string) {
    if (career[dogId]) return setCareer((c) => ({ ...c, [dogId]: undefined as unknown as DogCareerRow[] }));
    setCareer((c) => ({ ...c, [dogId]: "loading" }));
    const { data, error } = await sb.rpc("dog_career", { p_dog: dogId });
    if (error) {
      setError(errorMessage(error));
      return setCareer((c) => ({ ...c, [dogId]: [] }));
    }
    setCareer((c) => ({ ...c, [dogId]: data ?? [] }));
  }

  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        {manager ? (
          <input
            className="input flex-1 py-1.5 font-display text-lg"
            value={name}
            aria-label="Kennel name"
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== kennel.name && act(sb.from("kennels").update({ name: name.trim() }).eq("id", kennel.id))}
          />
        ) : (
          <h2 className="h-section flex-1">{kennel.name}</h2>
        )}
        <span className="pill">{kennel.role}</span>
      </div>
      {isHome && <p className="-mt-1 text-xs text-bark">The home kennel for {propertyName}.</p>}

      <ul className="divide-y divide-line">
        {dogs.length === 0 && <li className="py-2 text-sm text-bark">No dogs in this kennel yet.</li>}
        {dogs.map((d) => {
          const c = career[d.id];
          const sum = Array.isArray(c) ? careerSummary(c) : null;
          const here = onRoster.has(d.id);
          return (
            <li key={d.id} className="space-y-2 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`min-w-0 basis-full font-medium sm:basis-auto sm:flex-1 ${d.active ? "" : "text-bark line-through"}`}>{d.name}</span>
                <button type="button" className="btn-ghost min-h-0 px-2 py-1 text-xs" onClick={() => toggleCareer(d.id)}>
                  <Icon name="insights" className="text-[16px]" /> Career
                </button>
                {!isHome && (
                  <button
                    type="button"
                    className={`chip min-h-0 px-2 py-1 text-xs ${here ? "chip-on" : ""}`}
                    disabled={busy}
                    onClick={() =>
                      here
                        ? act(sb.from("property_guest_dogs").delete().eq("property_id", property.id).eq("dog_id", d.id))
                        : act(sb.from("property_guest_dogs").insert({ property_id: property.id, dog_id: d.id }))
                    }
                  >
                    {here ? `Hunting at ${propertyName}` : `Bring to ${propertyName}`}
                  </button>
                )}
                {manager && otherKennels.length > 0 && (
                  <select
                    className="input w-auto py-1 text-xs"
                    aria-label={`Move ${d.name} to another kennel`}
                    value=""
                    onChange={(e) =>
                      e.target.value &&
                      confirm(`Move ${d.name} to ${otherKennels.find((k) => k.id === e.target.value)?.name}? Its whole record goes with it.`) &&
                      act(sb.rpc("move_dog", { p_dog: d.id, p_kennel: e.target.value }))
                    }
                  >
                    <option value="">Move to…</option>
                    {otherKennels.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {c === "loading" && <p className="text-xs text-bark">Loading career…</p>}
              {sum && (
                <div className="rounded-xl bg-sand p-2.5 text-xs">
                  {sum.total.hunts === 0 ? (
                    <p className="text-bark">No hunts recorded yet.</p>
                  ) : (
                    <>
                      <p className="font-semibold">
                        Career: {sum.total.hunts} hunts · {sum.total.contacts} contacts ·{" "}
                        {sum.total.perHour != null ? `${sum.total.perHour.toFixed(2)}/hr` : "—"}
                        {sum.total.miles > 0 ? ` · ${sum.total.miles.toFixed(1)} mi tracked` : ""} · {sum.total.properties} propert
                        {sum.total.properties === 1 ? "y" : "ies"}
                      </p>
                      <table className="mt-1.5 w-full">
                        <tbody>
                          {sum.seasons.map((s) => (
                            <tr key={s.label}>
                              <td className="py-0.5 pr-2">{s.label}</td>
                              <td className="py-0.5 text-right tabular-nums">{s.hunts} hunts</td>
                              <td className="py-0.5 text-right tabular-nums">{s.contacts} contacts</td>
                              <td className="py-0.5 text-right tabular-nums">{s.perHour != null ? `${s.perHour.toFixed(2)}/hr` : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {sum.properties.length > 1 && (
                        <p className="mt-1 text-bark">By property: {sum.properties.map((p) => `${p.label} ${p.contacts}`).join(" · ")}</p>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {manager && (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!dogName.trim()) return;
            if (await act(sb.from("dogs").insert({ name: dogName.trim(), kennel_id: kennel.id, property_id: homePropertyId }))) setDogName("");
          }}
        >
          <input className="input" placeholder="Add a dog to this kennel" value={dogName} onChange={(e) => setDogName(e.target.value)} />
          <button className="btn-secondary" aria-label="Add dog" disabled={busy}>
            <Icon name="add" />
          </button>
        </form>
      )}

      <details onToggle={(e) => (e.target as HTMLDetailsElement).open && members === null && loadMembers()}>
        <summary className="cursor-pointer text-sm font-semibold text-forest">People</summary>
        <div className="mt-2 space-y-2 text-sm">
          {members?.map((m) => (
            <div key={m.user_id} className="flex justify-between gap-2">
              <span className="truncate">{m.email}</span>
              <span className="pill">{m.role}</span>
            </div>
          ))}
          {manager && (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!email.trim()) return;
                if (await act(sb.rpc("add_kennel_member", { p_kennel: kennel.id, p_email: email.trim(), p_role: role }))) {
                  setEmail("");
                  loadMembers();
                }
              }}
            >
              <input className="input min-w-0 flex-1" type="email" placeholder="Add someone by email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <select className="input w-auto" value={role} onChange={(e) => setRole(e.target.value as "member" | "manager")}>
                <option value="member">Member</option>
                <option value="manager">Manager</option>
              </select>
              <button className="btn-secondary" disabled={busy}>
                Add
              </button>
            </form>
          )}
          <p className="text-xs text-bark">Members see the kennel&apos;s dogs and their careers; managers can add, move and edit dogs.</p>
        </div>
      </details>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </section>
  );
}
