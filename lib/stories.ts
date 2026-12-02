// Share with CoveyTracker: field stories for CoveyTracker's Instagram and Facebook. Credit is
// de-identified by default ("CoveyTracker member in Alabama"); a member is named only when they ask to be
// tagged and give their own handle. Never a place name or coordinates. Pure so it can be tested.

export const US_STATES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};

export type StoryKind = "covey" | "scout" | "hunt" | "dog" | "other";

export const STORY_KINDS: { id: StoryKind; label: string; icon: string }[] = [
  { id: "covey", label: "A covey", icon: "location_on" },
  { id: "dog", label: "A dog's work", icon: "pets" },
  { id: "hunt", label: "A hunt", icon: "my_location" },
  { id: "scout", label: "Habitat or sign", icon: "eco" },
  { id: "other", label: "Something else", icon: "photo_camera" },
];

export interface StoryCredit {
  state: string | null;
  tag_me: boolean;
  instagram: string | null;
  facebook: string | null;
}

/** "@pinehill.dogs" or "pinehill.dogs" → "pinehill.dogs"; null if it isn't a valid handle. */
export function cleanHandle(
  raw: string,
  network: "instagram" | "facebook",
): string | null {
  let h = raw.trim().replace(/^@+/, "");
  h = h
    .replace(/^https?:\/\/(www\.)?(instagram|facebook)\.com\//i, "")
    .replace(/[/?#].*$/, "");
  if (!h) return null;
  const ok =
    network === "instagram" ? /^[A-Za-z0-9._]{1,30}$/ : /^[A-Za-z0-9.]{1,50}$/;
  return ok.test(h) ? h : null;
}

/** How the member is credited in a post. */
export function creditLine(
  c: StoryCredit,
  network: "instagram" | "facebook" = "instagram",
): string {
  if (c.tag_me) {
    const handle =
      network === "instagram"
        ? (c.instagram ?? c.facebook)
        : (c.facebook ?? c.instagram);
    const sameNetwork = network === "instagram" ? !!c.instagram : !!c.facebook;
    if (handle)
      return sameNetwork ? `Shared by @${handle}` : `Shared by ${handle}`;
  }
  const where = c.state ? US_STATES[c.state] : null;
  return where
    ? `Shared by a CoveyTracker member in ${where}`
    : "Shared by a CoveyTracker member";
}

/** Ready-to-paste post text: their words, the credit, and a few hashtags. */
export function postText(
  s: StoryCredit & { caption: string },
  network: "instagram" | "facebook" = "instagram",
): string {
  const tags = "#quailhunting #bobwhite #birddogs #wildquail #CoveyTracker";
  return [
    s.caption.trim(),
    "",
    creditLine(s, network),
    "",
    network === "instagram" ? tags : "Track your coveys at coveytracker.com",
  ].join("\n");
}

/** A caption must not name the place or give its whereabouts: flag coordinates and long numbers for the admin. */
export function locationWarnings(
  caption: string,
  placeName?: string | null,
): string[] {
  const out: string[] = [];
  if (/-?\d{1,3}\.\d{3,}/.test(caption))
    out.push("It looks like it includes coordinates.");
  if (
    placeName &&
    placeName.trim().length >= 4 &&
    caption.toLowerCase().includes(placeName.trim().toLowerCase())
  )
    out.push(`It names the place (${placeName.trim()}).`);
  return out;
}
