"use client";

import { useMemo } from "react";
import { fetchBirdLots, fetchBirdReleases, fetchPreserveHunters, pendingLedger, fetchCounts, fetchDoveShoots, fetchHabitat, pendingDoveShoots, fetchMarks, pendingCounts, pendingHabitat, pendingMarks, withPending, type Pending } from "@/lib/data";
import type { BirdLotRow, BirdReleaseRow, PreserveHunterRow, CoveyCountRow, DoveShootRow, GpsMarkRow, HabitatWorkRow } from "@/types/database";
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
