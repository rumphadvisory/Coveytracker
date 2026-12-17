// Birds in the bag by age and by sex, the way plantation hunt cards record them: every bird is an
// adult or a juvenile, and (when it can be told) a cock or a hen. The hunts table keeps adults as
// cocks + hens (total_birds_adult is generated from them), juveniles as a total, and how many of the
// juveniles were cocks and hens (juvenile_cocks / juvenile_hens); the rest of the juveniles are unsexed.

export type BirdCounts = {
  adultCocks: number;
  adultHens: number;
  juvCocks: number;
  juvHens: number;
  /** Juveniles whose sex wasn't recorded. */
  juvUnsexed: number;
};

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

export function birdBreakdown(c: BirdCounts) {
  const adults = n(c.adultCocks) + n(c.adultHens);
  const juveniles = n(c.juvCocks) + n(c.juvHens) + n(c.juvUnsexed);
  return {
    adults,
    juveniles,
    cocks: n(c.adultCocks) + n(c.juvCocks),
    hens: n(c.adultHens) + n(c.juvHens),
    unsexed: n(c.juvUnsexed),
    total: adults + juveniles,
  };
}

/** The hunts columns for these counts. juvenile_cocks/hens are sent only when used, so saving still
 *  works on a database that hasn't had the bird_age_sex migration yet. */
export function birdColumns(c: BirdCounts): Record<string, number> {
  const b = birdBreakdown(c);
  return {
    total_birds_cocks: n(c.adultCocks),
    total_birds_hens: n(c.adultHens),
    total_birds_juvenile: b.juveniles,
    ...(n(c.juvCocks) ? { juvenile_cocks: n(c.juvCocks) } : {}),
    ...(n(c.juvHens) ? { juvenile_hens: n(c.juvHens) } : {}),
  };
}

/** Counts back from a saved hunt row. */
export function birdCountsOf(h: {
  total_birds_cocks?: number | null;
  total_birds_hens?: number | null;
  total_birds_juvenile?: number | null;
  juvenile_cocks?: number | null;
  juvenile_hens?: number | null;
}): BirdCounts {
  const jc = n(h.juvenile_cocks);
  const jh = n(h.juvenile_hens);
  return { adultCocks: n(h.total_birds_cocks), adultHens: n(h.total_birds_hens), juvCocks: jc, juvHens: jh, juvUnsexed: Math.max(0, n(h.total_birds_juvenile) - jc - jh) };
}

/** Hunts saved before the age × sex screen (Dec 17, 2026) recorded cocks and hens for ALL birds and
 *  juveniles as a separate count, so total birds was cocks + hens. Newer hunts (or ones already fixed)
 *  have juvenile_cocks/hens set or no juveniles at all. */
export const AGE_SEX_SINCE = "2026-12-17T00:10:00Z";

export type LegacyBirds = {
  counts: BirdCounts;
  /** What the old card said, to check the split against: cocks, hens and total for all birds. */
  card: { cocks: number; hens: number; juveniles: number; total: number };
  /** true: every bird was a juvenile, so the split is certain; false: some adults whose sex isn't known. */
  sure: boolean;
};

/** Read a hunt the old way and propose the age × sex split, or null when it doesn't need one. */
export function legacyBirds(h: Parameters<typeof birdCountsOf>[0] & { created_at?: string | null }): LegacyBirds | null {
  const c = n(h.total_birds_cocks);
  const hn = n(h.total_birds_hens);
  const j = n(h.total_birds_juvenile);
  if (!j || !(c + hn) || n(h.juvenile_cocks) || n(h.juvenile_hens)) return null;
  if (h.created_at && h.created_at >= AGE_SEX_SINCE) return null;
  const card = { cocks: c, hens: hn, juveniles: j, total: Math.max(c + hn, j) };
  if (c + hn <= j)
    // All juveniles; the ones beyond cocks + hens weren't sexed.
    return { counts: { adultCocks: 0, adultHens: 0, juvCocks: c, juvHens: hn, juvUnsexed: j - c - hn }, card, sure: true };
  // Some adults (cocks + hens − juveniles of them), but which sex they were isn't on the card.
  return { counts: { adultCocks: 0, adultHens: 0, juvCocks: 0, juvHens: 0, juvUnsexed: j }, card, sure: false };
}
