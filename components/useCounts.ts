"use client";

import { queuedRows } from "@/lib/outbox";
import { useMemo } from "react";
import { fetchBirdLots, fetchBirdReleases, fetchPreserveHunters, pendingLedger, fetchCounts, fetchDoveShoots, fetchHabitat, pendingDoveShoots, fetchMarks, pendingCounts, pendingHabitat, pendingMarks, withPending, type Pending } from "@/lib/data";
import type { BirdLotRow, BirdReleaseRow, PreserveHunterRow, CoveyCountRow, DoveShootRow, GpsMarkRow, HabitatWorkRow, HuntAreaRow } from "@/types/database";
import { useProperty } from "./PropertyProvider";
import { useCachedQuery } from "./useCachedQuery";

/** Covey counts for a season: cached copy first, then server; plus counts saved offline. */
export function useCounts(season: string) {
  const { sb, property } = useProperty();
  const q = useCachedQuery(`counts:${property.id}:${season}`, () => fetchCounts(sb, property.id, season));
  const counts = useMemo<Pending<CoveyCountRow>[] | null>(
    () => (q.data ? withPending(q.data, pendingCounts(property.id, season)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data, q.bump, property.id, season],
  );
  return { counts, error: q.error, offline: q.offline, reload: q.reload };
}

/** GPS marks for a season: cached copy first, then server; plus marks still on the phone. */
export function useMarks(season: string) {
  const { sb, property } = useProperty();
  const q = useCachedQuery(`marks:${property.id}:${season}`, () => fetchMarks(sb, property.id, season));
  const marks = useMemo<Pending<GpsMarkRow>[] | null>(
    () => (q.data ? withPending(q.data, pendingMarks(property.id, season)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data, q.bump, property.id, season],
  );
  return { marks, error: q.error, offline: q.offline, reload: q.reload };
}

/** All habitat work for the property: cached copy first, then server; plus entries still on the phone. */
export function useHabitat() {
  const { sb, property } = useProperty();
  const q = useCachedQuery(`habitat:${property.id}`, () => fetchHabitat(sb, property.id));
  const work = useMemo<Pending<HabitatWorkRow>[] | null>(
    () => (q.data ? withPending(q.data, pendingHabitat(property.id)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data, q.bump, property.id],
  );
  return { work, error: q.error, offline: q.offline, reload: q.reload };
}

/** All dove shoots for the place: cached copy first, then server; plus shoots still on the phone. */
export function useDoveShoots() {
  const { sb, property } = useProperty();
  const q = useCachedQuery(`dove:${property.id}`, () => fetchDoveShoots(sb, property.id));
  const shoots = useMemo<Pending<DoveShootRow>[] | null>(
    () => (q.data ? withPending(q.data, pendingDoveShoots(property.id)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data, q.bump, property.id],
  );
  return { shoots, error: q.error, offline: q.offline, reload: q.reload };
}

/** A preserve's bird ledger: lots, releases and the hunter register (cached first, plus rows still on the phone). */
export function useBirdLedger() {
  const { sb, property } = useProperty();
  const lotsQ = useCachedQuery(`birdlots:${property.id}`, () => fetchBirdLots(sb, property.id));
  const relQ = useCachedQuery(`birdreleases:${property.id}`, () => fetchBirdReleases(sb, property.id));
  const regQ = useCachedQuery(`preservehunters:${property.id}`, () => fetchPreserveHunters(sb, property.id));
  const lots = useMemo<Pending<BirdLotRow>[] | null>(
    () => (lotsQ.data ? withPending(lotsQ.data, pendingLedger<BirdLotRow>(property.id, "bird_lots")) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lotsQ.data, lotsQ.bump, property.id],
  );
  const releases = useMemo<Pending<BirdReleaseRow>[] | null>(
    () => (relQ.data ? withPending(relQ.data, pendingLedger<BirdReleaseRow>(property.id, "bird_releases")) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [relQ.data, relQ.bump, property.id],
  );
  const register = useMemo<Pending<PreserveHunterRow>[] | null>(
    () => (regQ.data ? withPending(regQ.data, pendingLedger<PreserveHunterRow>(property.id, "preserve_hunters")) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [regQ.data, regQ.bump, property.id],
  );
  return {
    lots,
    releases,
    register,
    error: lotsQ.error ?? relQ.error ?? regQ.error,
    offline: lotsQ.offline || relQ.offline || regQ.offline,
    reload: () => {
      lotsQ.reload();
      relQ.reload();
      regQ.reload();
    },
  };
}

/** Dove fields (and later ponds / deer areas) set up for the place. Cached first; written online by managers. */
export function useHuntAreas(kind: HuntAreaRow["kind"]) {
  const { sb, property } = useProperty();
  const q = useCachedQuery(`areas:${property.id}:${kind}`, async () => {
    const { data, error } = await sb.from("hunt_areas").select("*").eq("property_id", property.id).eq("kind", kind).eq("archived", false).order("sort").order("created_at");
    if (error) {
      // Before migration 20261226 the table isn't there: no areas yet.
      if (/hunt_areas/.test(error.message) && /does not exist|schema cache/i.test(error.message)) return [] as HuntAreaRow[];
      throw error;
    }
    return (data ?? []) as HuntAreaRow[];
  });
  // Fields added at the field with no signal sit in the outbox until they upload.
  const areas = useMemo<Pending<HuntAreaRow>[] | null>(() => {
    if (!q.data) return null;
    const queued = queuedRows<HuntAreaRow>(property.id, "hunt_areas")
      .filter((a) => a.kind === kind)
      .map((a) => ({ ...a, crops: a.crops ?? [], stands: a.stands ?? [], hazards: a.hazards ?? [], archived: a.archived ?? false, sort: a.sort ?? 999, created_at: a.created_at ?? new Date().toISOString(), _pending: true }));
    return withPending(q.data, queued);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, q.bump, property.id, kind]);
  return { areas, error: q.error, offline: q.offline, reload: q.reload };
}
