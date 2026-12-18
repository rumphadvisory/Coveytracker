// Public "Who it's for" pages (/for/<slug>) and the cards on the home page. Plain data; claims must match what ships.
// Use sample names only (never a real tester's place) and no endorsements.

export type UseCase = {
  slug: string;
  icon: string;
  title: string;
  /** One line on the home page card. */
  card: string;
  headline: string;
  intro: string;
  steps: { icon: string; title: string; text: string }[];
  /** Short field-craft notes: the educational part of the page. */
  tips: { title: string; text: string }[];
  coming?: string[];
  /** Waitlist source slug: /beta?from=<from>. */
  from: string;
};

export const USE_CASES: UseCase[] = [
  {
    slug: "plantations",
    icon: "forest",
    title: "Quail plantations",
    card: "Coveys, dogs, courses, burns and harvest budgets on one map, season after season.",
    headline: "Run the plantation from the phone in your pocket",
    intro:
      "Mark every covey and dog contact as it happens, see which courses and dogs are producing, and keep the harvest inside what your fall counts say the land can carry. The records stay with the land when people change.",
    steps: [
      { icon: "polyline", title: "Outline parcels and courses", text: "Upload Google Earth, onX or Garmin files, walk the boundary, or tap the corners. Acres are calculated for you." },
      { icon: "my_location", title: "Mark coveys in the field", text: "Two big buttons, one hand, no signal needed. Weather and scenting fill in on their own." },
      { icon: "hearing", title: "Count in the fall", text: "Covey call counts estimate the population and set a harvest budget for each course." },
      { icon: "local_fire_department", title: "Log the habitat work", text: "Burns, mowing, discing and food plots on the map, with a burn rotation by course." },
    ],
    tips: [
      { title: "Count before you hunt", text: "Morning covey call counts in October and November give you a population estimate before the first hunt, so the harvest budget is set by the birds you have, not by last year." },
      { title: "Watch coveys per hour, not just birds", text: "A course whose finds per hour drop while the dogs hold steady is telling you about the birds or the cover, not the dogs." },
      { title: "Burn on a rotation", text: "Quail use the first and second growing season after fire most. A map of when each block last burned keeps the rotation honest." },
    ],
    from: "plantations",
  },
  {
    slug: "dove-clubs",
    icon: "flutter_dash",
    title: "Dove clubs and fields",
    card: "Fields, stands, planting dates, prep and scouting: the whole club sees one board.",
    headline: "Set up your dove fields in five minutes",
    intro:
      "Paste your field list from a spreadsheet, pin numbered stands on the map, and enter what's planted and when. You see when each field should be ready, the prep steps land on a work plan, and evening scouting shows which fields are holding birds before you invite guests.",
    steps: [
      { icon: "content_paste", title: "Paste your fields", text: "Copy the table from Excel or Google Sheets (field, acres, crop, hunters, fence, burn) and every field comes in at once. Or pick parcels you've already outlined." },
      { icon: "location_on", title: "Pin the stands", text: "Tap the map for numbered stands so every guest knows where to set up." },
      { icon: "agriculture", title: "Crops and prep", text: "Planting dates give a ready window; burndown, bush hog, planting, weed control and strips go on the work plan." },
      { icon: "visibility", title: "Scout before the hunt", text: "Doves seen and whether they're feeding, loafing or flying over, by field, with the trend since last time." },
    ],
    tips: [
      { title: "Work back from opening day", text: "Browntop millet makes seed in about 60–90 days; sunflowers and sorghum need about 90–110. For a September 1 opener, sunflowers usually go in by late May or early June." },
      { title: "Strips, not seed", text: "For doves, mowing, disking or burning strips of a planted crop puts seed on the ground legally. Scattering extra grain or seed is baiting. Waterfowl rules are stricter; check your state's guide." },
      { title: "Scout in the evening", text: "Birds feeding and loafing in the afternoon, the week before a shoot, are the best sign a field will hold on hunt day. Rest a field between hunts if its counts fall." },
    ],
    coming: ["Hunt-day sign-up, stand assignments and the guest list", "No-shoot lines on the map", "Waterfowl ponds and deer areas", "Trail camera photos"],
    from: "dove-clubs",
  },
  {
    slug: "preserves",
    icon: "inventory_2",
    title: "Shooting preserves",
    card: "Bird purchases, releases and the hunter register, ready for your state report.",
    headline: "Keep the preserve's books as you go",
    intro:
      "Record birds received with supplier and NPIP details, each release by course, and the hunter register. On hand, recovery and the license year are worked out for you, and the logs export as spreadsheets for your state report.",
    steps: [
      { icon: "badge", title: "Your license", text: "State, license number, acres and expiry, with your state's license year and report date where we have them on file." },
      { icon: "local_shipping", title: "Birds received", text: "Species, count, supplier, NPIP number, invoice and losses for each lot." },
      { icon: "flight_takeoff", title: "Releases", text: "Date, species, count, course and band range, with a GPS spot for today's release." },
      { icon: "groups", title: "Hunter register", text: "Who hunted and what they took, kept private to managers and whoever entered it." },
    ],
    tips: [
      { title: "Log releases the day they happen", text: "A release recorded on the spot, with its course, makes recovery by course meaningful and the year-end report a download instead of a weekend." },
    ],
    from: "preserves",
  },
  {
    slug: "public-land",
    icon: "hiking",
    title: "Public land and leases",
    card: "Mark coveys, track your dogs and scout new ground, even where there's no signal.",
    headline: "Learn new ground faster",
    intro:
      "Mark coveys and dog contacts as you hunt, bring your Garmin tracks in afterward, and build your own covey map of a WMA or lease. Your marks are private to your hunting group.",
    steps: [
      { icon: "my_location", title: "Mark as you hunt", text: "Coveys, contacts and other game, with your route recorded while the screen is on." },
      { icon: "route", title: "Bring in your tracks", text: "Garmin Alpha, onX, Gaia or Strava GPX: each dog's track on the hunt map, with likely points to mark." },
      { icon: "explore", title: "Scout without a hunt", text: "Coveys heard at dawn and habitat notes, with covey hotspots across seasons." },
      { icon: "gavel", title: "Season and bag limit", text: "Your state's quail season and daily bag on the screen where you log the hunt." },
    ],
    tips: [
      { title: "Hunt the edges you found last year", text: "Coveys tend to use the same cover year to year when the habitat holds. A few seasons of marks on the same ground shows you where to start." },
    ],
    from: "public-land",
  },
];

export const findUseCase = (slug: string) => USE_CASES.find((u) => u.slug === slug);
