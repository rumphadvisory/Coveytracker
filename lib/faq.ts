// Help Center questions and answers. Plain text (no HTML) so it's safe to render and easy for the
// support agent to quote. Keep answers short, accurate and in the app's own words.

export interface FaqItem {
  id: string;
  q: string;
  a: string;
  /** Optional in-app link that shows the thing being described. */
  href?: string;
  linkText?: string;
  /** Optional short how-to clip in /public (muted, plays inline), with a poster image. */
  video?: { src: string; poster: string; label: string };
}

export interface FaqSection {
  id: string;
  title: string;
  icon: string;
  items: FaqItem[];
}

export const FAQ: FaqSection[] = [
  {
    id: "start",
    title: "Getting started",
    icon: "rocket_launch",
    items: [
      {
        id: "what",
        q: "What is CoveyTracker?",
        a: "Quail management intelligence for plantations. Your team marks coveys and dog contacts with GPS in the field, and CoveyTracker turns it into course, dog, harvest and season reports, a daily briefing with the best mornings to hunt, and a management plan.",
        href: "/demo",
        linkText: "Take the 3-minute tour",
      },
      {
        id: "beta-offer",
        q: "What is the beta tester offer?",
        a: "Beta testers who engage keep every feature of CoveyTracker for good, at no cost, for as long as their account stays active. To qualify: (1) complete setup: your place's location, outline and courses (not needed on public land or a lease), your dogs, and your season dates; inviting a team and saving offline maps are optional. (2) Then log hunt or conservation activity every week or every other week for 2 months during the beta. Anything counts: a hunt, a covey or dog contact, a scout note, a covey count or a finished habitat job, by anyone on your team. A gap of more than one empty week starts the 2 months over. We track it for you, so there's nothing to sign up for.",
      },
      {
        id: "join",
        q: "How do I get access?",
        a: "CoveyTracker is invite-only during the beta. Sign up at coveytracker.com/beta and we'll email your invite. If someone on your plantation already uses it, ask them to invite you in Manage → Team, then sign in with that exact email: you'll get an 8-digit code and land on their property.",
        href: "/beta",
        linkText: "Join the free beta",
      },
      {
        id: "layout",
        q: "How is the app organized?",
        a: "Home is today's briefing. Then four sections follow the year: Hunt (start or log a hunt, hunts, courses, dogs, kennels, hunt forecast), Conserve (covey map, scouting, covey counts, habitat work, boundaries), Season (dashboard, harvest budget, reports) and Manage (property, parcels, team, help). Pick a section in the top bar or the bottom bar on a phone, then a page in the row of tabs under it.",
      },
      {
        id: "signin",
        q: "How do I sign in? There's no password.",
        a: "Enter your email and we send you a sign-in email with a link and an 8-digit code. Use one or the other: each email works once, and tapping the link uses up the code. On the home-screen app, always type the 8-digit code: links in email open your browser, not the app. If you ask for another email, only the newest one works. Not in your inbox? Check the Promotions and Spam folders; in Gmail, move it to Primary once and future codes land there.",
        href: "/login",
        linkText: "Sign in",
      },
      {
        id: "install",
        q: "Is there an app in the App Store?",
        a: "No App Store needed. On iPhone, open coveytracker.com in Safari, tap Share, then Add to Home Screen. On Android, open it in Chrome, tap the ⋮ menu, then Install app. It opens full-screen like any other app and works offline.",
      },
      {
        id: "setup",
        q: "What do I need to set up first?",
        a: "Create your property and set its location, then follow the Get set up checklist on Home: outline the property, add and draw your courses, add your dogs, confirm your season dates, invite your team and save maps for offline use. Each step takes a minute or two.",
        href: "/home",
        linkText: "Open Home",
      },
    ],
  },
  {
    id: "field",
    title: "In the field",
    icon: "my_location",
    items: [
      {
        id: "past-covey",
        q: "How do I log a covey I saw on an earlier day?",
        a: "Conserve, then Scout, then Log a past covey on the map. Pick the date and about what time, how you found it, the covey size and any notes; that morning's weather fills in from the weather service's records and you can change it. Then tap the spot on the map (or tap I'm standing there, or paste coordinates) and save. It shows on the Covey map under that date.",
        href: "/scout",
        linkText: "Open Scout",
      },
      {
        id: "offline",
        q: "Does it work with no cell signal?",
        a: "Yes. Marking coveys, scouting, logging hunts and covey counts all save on the phone and upload when you're back in range. Open the app once with signal before you go so it has your property, courses and dogs, and save the maps for offline use on the Map page.",
      },
      {
        id: "waiting",
        q: "What does 'Waiting to upload' mean?",
        a: "The item is saved on your phone and will upload by itself when you have signal. Don't sign out until it's gone, or the items still on the phone will be lost.",
      },
      {
        id: "gps",
        q: "My marks look off. How accurate is the GPS?",
        a: "Usually within 5 to 15 meters in the open. Each mark shows its accuracy (±m). Under heavy canopy or right after opening the app it can be worse: wait for the GPS badge to turn green before marking.",
      },
      {
        id: "course",
        q: "Why didn't it pick my course?",
        a: "Field Mode picks the course you're standing in from your course outlines. Draw the courses on the Boundaries page and it will select the right one automatically. You can always pick it by hand.",
        href: "/boundaries",
        linkText: "Draw courses",
      },
      {
        id: "dove",
        q: "Can I track dove shoots?",
        a: "Yes. Hunt → Dove. Start a shoot on the field for a big Bird down / Miss counter that tracks your birds against the daily bag of 15 and your shells per bird, with no signal needed. Finish with the number of guns and the party's birds. Or log a past shoot. Dove shows birds per gun and shells per bird for the season, ranks your fields, and has a field prep timeline (sunflowers, millet, mowing strips). Doves you see while scouting go in Scout → Other game.",
        href: "/dove",
        linkText: "Open Dove",
      },
      {
        id: "dove-fields",
        q: "How do I set up our dove fields, stands and planting?",
        a: "Hunt → Dove → Start setup (owners and managers), or tick Dove under Manage → What do you hunt here? and Home will offer it. Three short steps, each saved as you go: 1. Fields: pick parcels or courses you've already outlined, paste your field list straight from Excel or Google Sheets (Field, Acres, Crop or Planted, Hunters or Stands, Electric fence, Burn, in any order), add fields one by one, or upload a Google Earth KML/KMZ with outlines. 2. Stands: how many guns each field holds, or tap Drop stands and tap the map for numbered stand pins; Draw outline is optional. 3. Crops & prep: pick what's planted and the planting date. Each field then shows when the seed should be ready (sunflower about 90–110 days, millet 60–90), and the usual prep steps (burn down, bush hog, till, plant, weed control, burn or mow strips) go on your work plan, where you can change dates or mark them done. On each field card, Scout records doves seen (feeding, loafing or flying over), so you can see which fields are holding birds before a hunt. Fields and stand pins also show on the Covey map (Dove fields layer). Standing in a field? Hunt → Dove → Add field: name it, then tap its corners, walk its edge, or just mark where you are; it saves with no signal. Each field card has Log work (fed, feed all gone, mowed, disked, burned, planted, sprayed): after Fed, the card shows the field as baited until you log Feed all gone, then counts the 10 days before doves can be hunted there (the federal rule; your state may be stricter).",
        href: "/dove?setup=1",
        linkText: "Set up dove fields",
      },
      {
        id: "game",
        q: "Can I record woodcock, turkeys or other game I see?",
        a: "Yes. In Field Mode tap Other game under the big buttons, pick flushed, seen or heard and how many, then tap the species. In Scout use Other game. Sightings show on the hunt page and on the Covey map's Other game layer, and never change your quail numbers.",
        href: "/scout",
        linkText: "Open Scout",
      },
      {
        id: "scout",
        q: "We don't have courses or dogs yet. Can we still use it?",
        a: "Yes, use Scout. Walk the property and tap Covey or Habitat note. CoveyTracker finds covey hotspots, shows what's unscouted and builds a development plan you can share.",
        href: "/scout",
        linkText: "Open Scout",
      },
      {
        id: "garmin",
        q: "Can I add my dogs' Garmin tracks?",
        a: "Yes. After a hunt, export the tracks from your Garmin Astro or Alpha (or Garmin Explore/BaseCamp) as a GPX file and upload it on that hunt's page. CoveyTracker matches each track to a dog by name and shows the route, miles and time moving.",
      },
    ],
  },
  {
    id: "maps",
    title: "Maps and boundaries",
    icon: "map",
    items: [
      {
        id: "layers",
        q: "How do I show or hide things on the map?",
        a: "On the Covey map (Conserve → Covey map) tap Layers and turn on or off parcels, courses, habitat work, coveys, dog contacts, routes, covey counts and scout notes. The time range beside it (this season, last 30 days, last season, all time or your own dates) filters the dots, routes and habitat work, so you can stack a season of coveys over your courses or compare two seasons. Coveys show how they were found: solid for pointed, a ring for flushed wild, a dark rim for shot.",
        href: "/map",
        linkText: "Open the Covey map",
      },
      {
        id: "walk-boundary",
        q: "Can I walk the boundary with my phone to map it?",
        a: "Yes. Open Boundaries (Conserve → Boundaries), or tap Draw outline on a parcel or course, then choose Draw on map. Walk: drop corners is the most precise for fence lines: stand at each corner and tap Drop corner here. Walk: trace the edge records your path as you walk creeks and tree lines, skips bad GPS points and smooths the line. Keep the app open with the screen on while you walk; it uses about 10 to 15 percent battery an hour.",
        href: "/boundaries",
        linkText: "Open Boundaries",
      },
      {
        id: "boundary",
        q: "How do I outline my property or courses?",
        a: "On the Boundaries page: upload a KML, KMZ, GPX or GeoJSON file (from Google Earth, onX or Garmin), paste a list of corner coordinates, or draw it on the map. Acres are worked out for you.",
        href: "/boundaries",
        linkText: "Open Boundaries",
      },
      {
        id: "offlinemaps",
        q: "How do I save maps for offline use?",
        a: "On the Map page, tap Save maps for offline while you're on Wi-Fi. The topo and aerial maps for your property are kept on the phone. Satellite imagery from Esri can't be saved offline under its terms, so the map switches to the saved maps when there's no signal.",
        href: "/map",
        linkText: "Open the map",
      },
      {
        id: "no-phone",
        q: "Can we log a hunt afterward if phones aren't allowed in the field?",
        a: "Yes. Log hunt takes any date and fills in that morning's weather. For covey locations, record your route with something you already carry (a Garmin Alpha, an Apple Watch outdoor walk, onX, Gaia GPS or Strava) and the dogs' Garmin tracks. Afterward, open the hunt, add the GPX files (choose \"Your route\" for yours), tap Start marking, and slide along the route to mark each covey or contact where it happened. Spots where a dog stood still are suggested as possible points.",
        href: "/hunts",
        linkText: "Open your hunts",
      },
      {
        id: "habitat",
        q: "How do I record a burn or other habitat work?",
        a: "Conserve, then Habitat work. Pick the kind of work (prescribed fire, mowing, discing, food plot, timber, herbicide, predator control, water), Already done or Planned, the date, and where: draw the area on the map, choose a whole course or parcel, walk a strip end to end, or just type the acres. It saves with no signal. Burn rotation shows when each course was last burned and how much of the property burned this season.",
        href: "/habitat",
        linkText: "Open Habitat work",
      },
      {
        id: "strip",
        q: "How do I map a disc strip, mowed lane or firebreak by walking it?",
        a: "Conserve, then Habitat work. Pick the work (discing, mowing, food plot…), then under Where choose Walk it end to end. Set the strip's width in feet (about 20 ft for one disc pass), stand at one end and tap Start walking. Walk down the middle of the strip; the map traces your path. Tap Finish at the far end and the acres are figured from length × width. Tap Save. Keep the screen on while you walk; it works with no signal and uploads when you're back in range.",
        href: "/habitat",
        linkText: "Open Habitat work",
        video: { src: "/help/walk-a-strip.mp4", poster: "/help/walk-a-strip.jpg", label: "How to walk a disc strip in CoveyTracker" },
      },
    ],
  },
  {
    id: "seasons",
    title: "Seasons, harvest and reports",
    icon: "insights",
    items: [
      {
        id: "dates",
        q: "Where do the season dates come from?",
        a: "CoveyTracker suggests your state's quail season from the state wildlife agency, or your licensed preserve season, and links to the source. A manager confirms the dates. Always follow your state's current regulations.",
        href: "/manage#season",
        linkText: "Season settings",
      },
      {
        id: "harvest",
        q: "How is the harvest budget worked out?",
        a: "Your fall covey counts estimate each course's population (coveys heard × average covey size). The budget is a share of that (15% by default). Each bird bagged counts as 1.3 to allow for birds that weren't recovered.",
      },
      {
        id: "report",
        q: "How do I send a report to the owners?",
        a: "Open Reports, pick This week, This month or Season, then Save as PDF, Copy text for an email, or download the year-over-year table for a spreadsheet or slides.",
        href: "/report",
        linkText: "Open Reports",
      },
    ],
  },
  {
    id: "team",
    title: "Team and accounts",
    icon: "group",
    items: [
      {
        id: "invite",
        q: "How do I add my team?",
        a: "Owners invite people from Manage → Team by email. Handlers log hunts, marks and counts. Managers can also set up dogs, courses and season dates. The person just signs in with that email.",
        href: "/manage",
        linkText: "Open Manage",
      },
      {
        id: "leave",
        q: "What happens when a manager or dog man leaves?",
        a: "The records belong to the property, not the person. Remove them in Manage → Team and invite their replacement: every hunt, count and plan stays. Their own login goes with them to their next property.",
      },
      {
        id: "owner",
        q: "How do I hand the property to someone else?",
        a: "The owner invites the new owner, then taps the key next to their name in Manage → Team. The previous owner stays on as a manager and can leave later.",
      },
      {
        id: "parcels",
        q: "We have several parcels. Should each be its own property?",
        a: "Usually no: make the farm one property and each parcel a parcel inside it (Manage → Parcels), so you have one team, one season and one report, with each parcel's courses and stats. If you already set parcels up separately, an owner can combine them in Manage → Combine into one farm.",
        href: "/manage#parcels",
        linkText: "Open Parcels",
      },
      {
        id: "split",
        q: "What if a parcel is inherited, sold or leased separately?",
        a: "An owner can split it off in Manage → Parcels → Split off. It becomes its own property with its courses, the hunts on them, and the marks, scouting and counts on it: the birds stay with the land. Dogs stay with their owner, keeping one record across every property they hunt. Then invite the new owner and hand it over with the key in Team.",
      },
      {
        id: "kennels",
        q: "Whose dogs are they? What about guest dogs?",
        a: "Dogs belong to a kennel, not the land: your farm has its kennel, and a dog man can keep his own string. A dog keeps one record wherever it hunts, and its career stats are only visible to its kennel. Add a visiting dog as a guest in Manage → Dogs, or bring dogs from your own string to a property on the Kennels page.",
        href: "/kennels",
        linkText: "Open Kennels",
      },
      {
        id: "multi",
        q: "Can I manage more than one property?",
        a: "Yes. Add another property from Manage, and switch between them at the top of the screen. Tap the star to choose which one opens by default.",
      },
      {
        id: "hunter",
        q: "I hunt public land or a lease. Can I use CoveyTracker?",
        a: "Yes. When you add a place, choose Public land I hunt or A lease or a friend's land. That turns on hunter mode: plan with the scenting forecast, mark coveys, points and dog contacts, log hunts and see your count against the state's daily bag limit. Land-management tools (outlines and parcels, covey counts, harvest budgets, habitat work) are left out, because that ground is managed by someone else. Your marks are private to you and the hunting group you invite; nobody else using CoveyTracker can see them.",
        href: "/onboarding",
        linkText: "Add a place",
      },
    ],
  },
  {
    id: "data",
    title: "Your data",
    icon: "lock",
    items: [
      {
        id: "who",
        q: "Who can see my plantation's data?",
        a: "The people you invite, and the CoveyTracker team who run and support the service. We never sell your data. Our Privacy Policy and Terms explain how data is used and protected.",
      },
      {
        id: "share",
        q: "Can I share a photo or story with CoveyTracker?",
        a: "Yes. Tap Share with CoveyTracker on Scout or on any hunt, add a photo and a line about what you saw, and choose how you're credited. By default it's anonymous: \"Shared by a CoveyTracker member in Alabama\", with no name, place or location. Choose Tag me and give your Instagram or Facebook handle if you'd like to be named. The photo's hidden location data is removed on your phone before it's sent, and we review everything before it's posted on CoveyTracker's Instagram and Facebook.",
      },
      {
        id: "emails",
        q: "How do I change or stop CoveyTracker emails?",
        a: "Open Manage, then Notifications. Turn the weekly briefing or the setup tips on or off, pause everything until next season, or unsubscribe from all. Every email also has an Unsubscribe link at the bottom that works without signing in. Sign-in codes and invites always arrive.",
        href: "/manage#notifications",
        linkText: "Open Notifications",
      },
      {
        id: "streak",
        q: 'What does "weeks of steady records" on the Covey map mean?',
        a: "It counts the weeks in a row that something was logged on your property: a hunt, a covey, a dog contact, a scout note, a covey count or a finished habitat job. Weeks run Monday to Sunday, so a weekend hunt counts for its week, and everyone on the team adds to it. Each season (August to July) you get two rest weeks that cover a missed week automatically, so a rained-out week doesn't end it. Steady records are what make the population trend, harvest budget and reports trustworthy.",
        href: "/map",
        linkText: "Open the Covey map",
      },
      {
        id: "support-access",
        q: "Can CoveyTracker support make changes to my property?",
        a: "Only when you ask us to help and we turn on support access. Then, for up to 7 days, support can update your records like a manager (fix an outline, add a course or dog, correct a hunt) but can't delete your property or change its owner. You'll get an email, owners and managers see a notice on Home and in Manage, then Team, and you can tap End access at any time. Every time we open or change an account it's recorded.",
        href: "/manage",
        linkText: "Open Manage",
      },
      {
        id: "research",
        q: "Do you work with researchers and conservation groups?",
        a: "Yes, we're building partnerships with universities and conservation non-profits on bobwhite quail and habitat. If your organization is interested, choose Research or conservation partnership below.",
      },
    ],
  },
];

/** Questions matching a search (question and answer text), keeping section order. */
export function searchFaq(
  query: string,
  sections: FaqSection[] = FAQ,
): FaqSection[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (!words.length) return sections;
  return sections
    .map((s) => ({
      ...s,
      items: s.items.filter((i) =>
        words.every((w) => `${i.q} ${i.a}`.toLowerCase().includes(w)),
      ),
    }))
    .filter((s) => s.items.length > 0);
}
