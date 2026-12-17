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
