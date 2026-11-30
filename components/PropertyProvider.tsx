"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient, type Supabase } from "@/lib/supabase/client";
import { isNetworkError } from "@/lib/outbox";
import { clearSupport, readSupport, writeSupport, type SupportView } from "@/lib/support";
import type { CourseRow, DogRow, PropertyRow, Role } from "@/types/database";

const STORAGE_KEY = "ct:propertyId";

export interface Membership {
  role: Role;
  property: PropertyRow;
}

interface Ctx {
  sb: Supabase;
  user: User;
  memberships: Membership[];
  property: PropertyRow;
  role: Role;
  canManage: boolean;
  isOwner: boolean;
  dogs: DogRow[];
  activeDogs: DogRow[];
  courses: CourseRow[];
  courseName: (id: string | null | undefined) => string;
  dogName: (id: string | null | undefined) => string;
  switchProperty: (id: string) => void;
  /** Property the app opens on (this device), if one was chosen. */
  defaultPropertyId: string | null;
  setDefaultProperty: (id: string | null) => void;
  reloadRoster: () => Promise<void>;
  reloadMemberships: () => Promise<void>;
  /** Set while a platform admin is viewing or supporting someone else's account. */
  support: SupportView | null;
  /** View-only support: no changes can be saved. */
  readOnly: boolean;
}

const PropertyContext = createContext<Ctx | null>(null);

export function useProperty(): Ctx {
  const ctx = useContext(PropertyContext);
  if (!ctx) throw new Error("useProperty must be used inside <PropertyProvider>");
  return ctx;
}

// Last-known data so Field Mode opens with no signal. Cleared on sign out.
const CACHE_PREFIX = "ct:cache:";

function readCache<T>(k: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + k);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCache(k: string, v: unknown) {
  // Never keep another account's data in this phone's offline copies while helping as support.
  if (readSupport()) return;
  try {
    localStorage.setItem(CACHE_PREFIX + k, JSON.stringify(v));
  } catch {}
}

/** Sign-out: forget everything CoveyTracker keeps on this phone (cache, queue, field session). */
export function clearLocalCache() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("ct:"))
      .forEach((k) => localStorage.removeItem(k));
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("ct:"))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {}
}

// The property you switched to stays put while the app is open (sessionStorage). Each time the
// app is opened fresh it starts on your default property if you chose one, else the last used.
// The default isn't under `ct:` so signing out doesn't forget it (it's only an id).
const SESSION_KEY = "ct:session-property";
const DEFAULT_KEY = "coveytracker:default-property";

function readStored(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(DEFAULT_KEY) ?? localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function readDefault(): string | null {
  try {
    return localStorage.getItem(DEFAULT_KEY);
  } catch {
    return null;
  }
}

export default function PropertyProvider({ children }: { children: React.ReactNode }) {
  const sb = createClient();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const [dogs, setDogs] = useState<DogRow[]>([]);
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [knownDogs, setKnownDogs] = useState<Record<string, string>>(() => readCache<Record<string, string>>("dog-names") ?? {});
  const [error, setError] = useState<string | null>(null);
  const [support, setSupport] = useState<SupportView | null>(null);

  /** Admin opening a tester's account (Command center → Open in app). Returns true when handled. */
  const loadSupport = useCallback(async (): Promise<boolean> => {
    const want = readSupport();
    if (!want) return false;
    const { data: auth } = await sb.auth.getUser();
    const [admin, prop] = await Promise.all([
      sb.rpc("is_platform_admin"),
      sb.from("properties").select("*").eq("id", want.propertyId).maybeSingle(),
    ]);
    if (!auth.user || !admin.data || !prop.data) {
      clearSupport();
      return false;
    }
    let view = want;
    if (want.mode === "support") {
      // Only while this admin's support session is still on; otherwise fall back to view only.
      const s = await sb
        .from("support_sessions")
        .select("id, expires_at")
        .eq("property_id", want.propertyId)
        .eq("admin_id", auth.user.id)
        .is("ended_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      view = s.data
        ? { ...want, sessionId: s.data.id, expiresAt: s.data.expires_at }
        : { propertyId: want.propertyId, propertyName: want.propertyName, mode: "view" };
    }
    view = { ...view, propertyName: prop.data.name };
    writeSupport(view);
    setSupport(view);
    setUser(auth.user);
    setMemberships([{ role: view.mode === "support" ? "manager" : "handler", property: prop.data as PropertyRow }]);
    setPropertyId(want.propertyId);
    return true;
  }, [sb]);

  const reloadMemberships = useCallback(async () => {
    if (await loadSupport()) return;
    // getSession reads the local session (works with no signal); getUser verifies it with the server.
    const {
      data: { session },
    } = await sb.auth.getSession();
    if (!session) {
      router.replace("/login");
      return;
    }
    // Render from the last-known memberships straight away; the network check below can take seconds.
    const early = readCache<Membership[]>(`memberships:${session.user.id}`);
    if (early?.length) {
      setUser(session.user);
      setMemberships(early);
      const stored = readStored();
      setPropertyId((cur) => {
        const want = cur ?? stored;
        return early.some((m) => m.property.id === want) ? want : early[0].property.id;
      });
    }
    const { data: auth, error: authErr } = await sb.auth.getUser();
    const offline = authErr != null && isNetworkError(authErr);
    if (!auth.user && !offline) {
      router.replace("/login");
      return;
    }
    const me = auth.user ?? session.user;
    setUser(me);

    let list: Membership[] | null = null;
    if (!offline) {
      await sb.rpc("accept_pending_invites");
      const { data, error } = await sb
        .from("property_members")
        .select("role, property:properties(*)")
        .eq("user_id", me.id)
        .order("created_at");
      if (!error) {
        list = ((data ?? []) as unknown as { role: Role; property: PropertyRow | null }[]).filter(
          (m): m is Membership => m.property != null,
        );
        writeCache(`memberships:${me.id}`, list);
      } else if (!isNetworkError(error)) {
        setError(error.message);
        return;
      }
    }
    list ??= readCache<Membership[]>(`memberships:${me.id}`);
    if (!list) {
      setError("No signal, and this phone hasn't loaded your property yet. Open CoveyTracker once with signal.");
      return;
    }
    if (list.length === 0) {
      router.replace("/onboarding");
      return;
    }
    setSupport(null);
    setMemberships(list);
    const stored = readStored();
    setPropertyId((cur) => {
      const want = cur ?? stored;
      return list.some((m) => m.property.id === want) ? want : list[0].property.id;
    });
  }, [sb, router, loadSupport]);

  const reloadRoster = useCallback(async () => {
    if (!propertyId) return;
    // Show the last-known roster immediately (the network may be slow or absent), then refresh.
    const cachedNow = readCache<{ dogs: DogRow[]; courses: CourseRow[] }>(`roster:${propertyId}`);
    if (cachedNow) {
      setDogs(cachedNow.dogs);
      setCourses(cachedNow.courses);
    }
    const [d, c, known] = await Promise.all([
      sb.from("dogs").select("*").eq("property_id", propertyId).order("name"),
      sb.from("courses").select("*").eq("property_id", propertyId).order("name"),
      // Every dog this user can see (their other properties' dogs, guest dogs, dogs that hunted
      // here before a parcel was split off): names only, so hunt history never says "Unknown dog".
      sb.from("dogs").select("id,name").limit(2000),
    ]);
    if (!known.error && known.data) {
      const names = Object.fromEntries(known.data.map((x) => [x.id, x.name]));
      setKnownDogs(names);
      writeCache("dog-names", names);
    }
    // Guest dogs: dogs from another kennel brought to hunt here (absent before the kennels migration).
    let roster: DogRow[] = (d.data ?? []).map((x) => (x.guest_owner ? { ...x, _guest: true } : x));
    if (!d.error) {
      const links = await sb.from("property_guest_dogs").select("dog_id").eq("property_id", propertyId);
      const ids = (links.data ?? []).map((l) => l.dog_id).filter((id) => !roster.some((x) => x.id === id));
      if (ids.length) {
        const guests = await sb.from("dogs").select("*").in("id", ids).order("name");
        if (guests.data) roster = [...roster, ...guests.data.map((g) => ({ ...g, _guest: true }))];
      }
    }
    if (d.error || c.error) {
      // Offline: fall back to the last roster this phone saw.
      const cached = readCache<{ dogs: DogRow[]; courses: CourseRow[] }>(`roster:${propertyId}`);
      if (cached) {
        setDogs(cached.dogs);
        setCourses(cached.courses);
      }
      return;
    }
    setDogs(roster);
    setCourses(c.data ?? []);
    writeCache(`roster:${propertyId}`, { dogs: roster, courses: c.data ?? [] });
  }, [sb, propertyId]);

  useEffect(() => {
    reloadMemberships();
  }, [reloadMemberships]);

  useEffect(() => {
    reloadRoster();
  }, [reloadRoster]);

  const [defaultPropertyId, setDefaultId] = useState<string | null>(null);
  useEffect(() => setDefaultId(readDefault()), []);
  const setDefaultProperty = useCallback((id: string | null) => {
    if (readSupport()) return;
    try {
      if (id) localStorage.setItem(DEFAULT_KEY, id);
      else localStorage.removeItem(DEFAULT_KEY);
    } catch {}
    setDefaultId(id);
  }, []);

  const switchProperty = useCallback((id: string) => {
    if (readSupport()) return; // helping one account at a time
    try {
      localStorage.setItem(STORAGE_KEY, id);
      sessionStorage.setItem(SESSION_KEY, id);
    } catch {}
    setDogs([]);
    setCourses([]);
    setPropertyId(id);
  }, []);

  const value = useMemo<Ctx | null>(() => {
    if (!user || !memberships || !propertyId) return null;
    const m = memberships.find((x) => x.property.id === propertyId);
    if (!m) return null;
    const courseMap = new Map(courses.map((c) => [c.id, c.name]));
    const dogMap = new Map(dogs.map((d) => [d.id, d.name]));
    return {
      sb,
      user,
      memberships,
      property: m.property,
      role: m.role,
      canManage: support ? support.mode === "support" : m.role === "owner" || m.role === "manager",
      isOwner: m.role === "owner",
      dogs,
      activeDogs: dogs.filter((d) => d.active),
      courses,
      courseName: (id) => (id ? courseMap.get(id) ?? "Unknown course" : "No course"),
      dogName: (id) => (id ? dogMap.get(id) ?? knownDogs[id] ?? "Unknown dog" : "—"),
      switchProperty,
      defaultPropertyId,
      setDefaultProperty,
      reloadRoster,
      reloadMemberships,
      support,
      readOnly: support?.mode === "view",
    };
  }, [sb, user, memberships, propertyId, dogs, courses, knownDogs, switchProperty, defaultPropertyId, setDefaultProperty, reloadRoster, reloadMemberships, support]);

  if (error) {
    return <div className="p-6 text-red-700">Couldn&apos;t load your properties: {error}</div>;
  }
  if (!value) {
    return (
      <div className="flex min-h-screen items-center justify-center text-bark">
        <span className="material-symbols-outlined mr-2 animate-spin">progress_activity</span> Loading…
      </div>
    );
  }
  return <PropertyContext.Provider value={value}>{children}</PropertyContext.Provider>;
}
