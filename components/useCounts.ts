"use client";

import { useMemo } from "react";
import { fetchCounts, fetchDoveShoots, fetchHabitat, pendingDoveShoots, fetchMarks, pendingCounts, pendingHabitat, pendingMarks, withPending, type Pending } from "@/lib/data";
import type { CoveyCountRow, DoveShootRow, GpsMarkRow, HabitatWorkRow } from "@/types/database";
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
