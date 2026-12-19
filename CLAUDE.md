# CoveyTracker

Quail plantation hunting management SaaS. GPS covey mapping, dog performance analytics, weather integration, harvest budget tracking.

## Stack
- Next.js 14 (App Router) + Tailwind CSS + TypeScript
- Supabase (Postgres, Auth, Realtime, RLS) via `@supabase/ssr`
- Leaflet.js maps: Esri satellite, hybrid (satellite + roads/labels) and USGS topo basemaps
- Open-Meteo API for weather (no key needed)
- Vercel for hosting

## Project Structure
```
app/
  layout.tsx            # Root layout, fonts (Libre Baskerville / DM Sans), Material Symbols
  page.tsx              # Public home page: overview, features, waitlist form, "Beta sign-in"
  login/page.tsx        # Magic-link / code sign-in (signed-in users are sent to /home)
  admin/send/page.tsx   # Records a personal note as a coaching touch, then opens the admin's mail app
  admin/page.tsx        # Command center (platform admins only): overview, activity, map, coaching, accounts (+detail), users, trouble, questions, waitlist, admins
  for/[slug]/page.tsx   # Public "Who it's for" pages (lib/useCases.ts): plantations, dove-clubs, preserves, public-land; home page cards
  beta/page.tsx         # Public beta tester signup (share link): pitch, beta offer, WaitlistForm tagged source "beta[:from]"
  help/page.tsx         # Public Help & FAQ (lib/faq.ts, searchable) + "Questions? Connect with us" (support_tickets)
                        #   FaqItem.video plays a short muted how-to clip from public/help/ (e.g. walk-a-strip.mp4 + poster)
  demo/page.tsx         # Public guided tour on sample data (lib/demoData.ts): 11 steps, Home briefing to season decisions
  robots.ts             # Private beta: disallow all crawlers (root layout also sets noindex)
  auth/callback/        # Magic link + token_hash exchange
  auth/signout/         # POST sign out
  onboarding/page.tsx   # Create property → outline it (/boundaries?setup=1, back via ?property=&step=roster) → courses/dogs/kennel → invite team
  (app)/
    layout.tsx          # PropertyProvider + Nav (auth required)
    home/page.tsx       # Landing: season countdown, Up next actions, conditions + 7-day scenting forecast, season to date, calendar
    field/page.tsx      # Field Mode (GPS marking)
    scout/page.tsx      # Scout: coveys + habitat notes with no hunt/dog/course; Map; Plan (development plan)
    log/page.tsx        # Hunt logger wizard (?from=field pre-fills from the field session)
    dove/page.tsx       # Dove: live Bird down / Miss counter (localStorage ct:dove:*), finish sheet, past shoot, season + fields, prep
    hunts/page.tsx      # Hunt list with filters (each links to /hunt?id=…)
    hunt/page.tsx       # One hunt: map (course, marks, Garmin dog tracks), summary, dogs vs season, timeline, GPX upload
    dogs/page.tsx       # Dog performance on this property's ground (guests marked)
    kennels/page.tsx    # Kennels: my kennels, dogs, career stats (kennel only), bring dogs to a property, move dogs, people
    courses/page.tsx    # Course stats
    weather/page.tsx    # Weather dashboard + scenting + hunt advisor
    map/page.tsx        # Covey map: layers (parcels, courses, habitat work, coveys, contacts, routes, counts, scout) + time range
    counts/page.tsx     # Fall covey count surveys
    harvest/page.tsx    # Harvest budget calculator
    season/page.tsx     # Season dashboard
    habitat/page.tsx    # Habitat work log: fire, mowing, discing, food plots…; draw area or pick course/parcel; burn rotation; plan
    report/page.tsx     # Weekly / monthly / season report vs same dates last year: PDF (print), copy text, YOY CSV
    boundaries/page.tsx # Property parcels + course outlines: upload KML/KMZ/GPX/GeoJSON, paste points, draw
    manage/page.tsx     # Dogs, courses, property, team, danger zone
components/
  PropertyProvider.tsx  # Current user/property/role/dogs/courses context (useProperty)
  Nav.tsx               # Sections (top bar on tablet/desktop, bottom bar on phones) + the active section's sub-tabs
  HuntWizard.tsx        # 5-step hunt form
  MapView.tsx           # Leaflet wrapper (client-only; load with next/dynamic ssr:false)
  QueueSync.tsx         # Background uploads of the outbox + offline/pending status strip (useOutbox)
  useCachedQuery.ts     # Cached-first data hook (IndexedDB copy, then server); useHunts/useCounts/useMarks build on it
  OfflineMaps.tsx       # "Save maps for offline" panel on the Map page
  ServiceWorker.tsx     # Registers public/sw.js (production only) and pre-caches field pages
  DogChipGrid, WeatherCard, ScentingBadge, HarvestGauge, StatBox, ui.tsx (shared bits)
lib/
  supabase/{client,server,middleware}.ts
  data.ts               # Query helpers
  weather.ts            # Open-Meteo fetch + scenting model + pressure note
  stats.ts              # Aggregations (totals, rates, dog/course stats, advisor)
  harvest.ts            # Harvest budget model
  seasons.ts            # Season helpers (Aug–Jul)
  gps.ts                # Geolocation wrapper
  fieldSession.ts       # Active Field Mode session in localStorage
  outbox.ts             # Offline-first ordered write queue (marks, hunts, dog runs, counts), idempotent
  cache.ts              # IndexedDB copies of server data for offline reads
  tiles.ts              # Tile math + saveable USGS basemaps; offlineMaps.ts downloads them
  geo.ts                # Boundary parsers (KML/GPX/GeoJSON/point lists), acres, point-in-area, bounds
  boundaryFiles.ts      # Browser file loading for boundaries (unzips KMZ with fflate)
  areas.ts              # Property/course outlines → map areas (colors, acre labels)
  coords.ts             # Lat/lng parsing (decimal, N/S/E/W, DMS, pasted pairs)
  tracks.ts             # Garmin/GPX dog tracks: parse, trim to hunt date, thin, stats, match dog, position at time
  scouting.ts           # Scout categories, covey hotspots, unscouted share, development plan + plain-text copy
  report.ts             # Report windows, KPIs vs last year, courses/harvest/dogs/population, outlook, YOY + text/CSV
  places.ts             # Place kinds (property/public_land/lease/preserve), isHunterPlace, LAND_ONLY_PAGES, placeWords
  bag.ts                # Daily bag limit for a place + date (split from regulations so the nav stays light)
  regulations.ts        # Quail seasons by state (hand-maintained, sourced; re-check each season), state from location, suggestions
  usMap.ts              # Command center map: albersUsa() projection (matches d3), pins (admin exact / share blurred to 0.5° grid, no names), stats
  usMapShapes.ts        # Pre-projected US state outlines (us-atlas, public domain) for that map
  stateShapes.ts        # Simplified state outlines (us-atlas, public domain) for stateAt()
  parcels.ts            # Farm → parcels → courses: farmParcels (by parcel_id or outline), parcelAt, parcel ids, statuses
  kennels.ts            # careerSummary over dog_career() rows
  admin.ts              # Command center roll-ups: account summaries, users, drop-offs, grouped trouble, overview, invite email
  alerts.ts             # Pipeline alerts (admin_alerts kinds), touchesFor(email) history, signinNoteHref
  coaching.ts           # Beta coaching cadence (day 0/1/3/7/14/30): testers, step status, next touch, ready messages
  faq.ts                # Help Center Q&A (plain text) + searchFaq
  telemetry.ts          # Trouble-signal throttle + device summary (components/telemetry-client.ts sends them)
  install.ts            # Add-to-home-screen: platform from user agent (iOS/Android/in-app browser), dismiss window
  setup.ts              # "Get set up" checklist steps (components/SetupChecklist on Home)
  home.ts               # Season status, management calendar, next actions for Home
  nav.ts                # SECTIONS: Home, Hunt, Conserve, Season, Manage and their sub-tabs; sectionFor(path)
  layers.ts             # Map layers (LAYERS, DEFAULT_LAYERS, parseLayers) + time ranges (rangeFor, seasonRange, inRange)
  walk.ts               # Walk-the-boundary GPS: acceptFix, bestRecentFix, simplifyPath, closeLoop, accuracyLabel
  habitat.ts            # Habitat kinds, acres, season totals, burn rotation by course, burned share, plan
  preserve.ts           # Preserve ledger: species, license year by state, report due, ledger/on hand/recovery, lots, receipt, CSV exports
  dove.ts               # Dove: DOVE_BAG 15, doveTotals, fieldStats, live counter (tap/undo/liveHours), prepTimeline
  species.ts            # Other game sightings: SPECIES (woodcock, dove, turkey, ducks, predators…), sightingTitle, sightingTally
  insights.ts           # Season → management decisions (best course, harvest pressure, trend, reproduction, dogs, hunt quality)
  demoData.ts           # Seeded sample plantation for /demo
public/sw.js            # Service worker: network-first pages, cache-first static assets/fonts, saved USGS tiles
public/manifest.json    # PWA manifest (start_url /home) + icon-*.png
types/database.ts       # DB types (hand-maintained; keep as `type`, not `interface`)
supabase/migrations/    # SQL schema, triggers, RPCs, RLS
supabase/functions/     # Edge functions (Deno; excluded from tsconfig/eslint): send-invite, support-access, coaching-run, admin-alerts
                        #   coaching-run/index.ts is GENERATED (lib/coaching.ts + run.ts): npm run build:functions
tests/                  # node:test unit tests for lib/ logic
```

## Key Conventions
- Mobile-first design. All pages must work at 400px width.
- Fonts: Libre Baskerville (display), DM Sans (body). Icons: Material Symbols Outlined.
- Color palette: forest green accent (#3d6e38), earthy neutrals (see tailwind.config.ts)
- Covey marks: orange (#e76624). Dog contacts: blue (#257de0). Current position: green.
- Season format: "2025-2026" (Aug–Jul boundary) — always use `seasonForDate()`.
- All data scoped to property_id via RLS. Never trust the client for authorization.
- Magic link auth (no passwords); 8-digit code entry also supported.
- DB auto-calcs (generated columns / triggers — never write these from the client):
  - total_coveys_seen = pointed + flushed_wild
  - total_birds_adult = cocks + hens (total_birds_cocks/hens are ADULT cocks/hens)
  - Birds by age and sex (lib/birds.ts, migration 20261225): juveniles = total_birds_juvenile, of which juvenile_cocks /
    juvenile_hens were sexed (rest unsexed); total birds = adults + juveniles. Log hunt → Birds is an Adults/Juveniles ×
    Cocks/Hens grid (like plantation hunt cards); juvenile_* are sent only when non-zero. Edit hunt (/log?edit=<id>, hunt page "Edit"; managers or the
    hunt's creator; online, straight update + dog_runs diff). Hunts from before Dec 17, 2026 recorded cocks/hens for ALL birds:
    legacyBirds() proposes the split (all juvenile when cocks + hens ≤ juveniles) and Edit opens on Birds with the old card's totals.
  - estimated_birds = coveys_heard × avg_covey_size
  - hunts.total_contacts = sum(dog_runs.contacts)
- Harvest adjustment: multiply bag by 1.3× for unrecovered birds (`lib/harvest.ts`).
- Weather auto-fills on hunt start from Open-Meteo using the property's center.
- Offline: field data entry must work with no signal. Inserts of gps_marks, hunts, dog_runs and
  covey_counts go through the outbox (`enqueue(insertOp(...))` with a client `crypto.randomUUID()`),
  never straight to Supabase. Order matters (hunt before its dog runs and mark updates). Screens read
  through `useCachedQuery` and merge queued rows (`pending*`, `withPending`, shown "Waiting to upload").
  PropertyProvider renders from `ct:cache:*` first. Sign out clears `ct:*`, IndexedDB and saved maps.
- Offline maps: only public-domain USGS tiles (Topo, Imagery+Topo) may be saved; Esri imagery terms
  forbid offline caching, so Esri layers stay online-only and MapView falls back to USGS when offline.
- The service worker never touches Supabase/Open-Meteo/Esri requests; it serves saved USGS tiles from
  `ct-tiles-v1` and only the explicit download adds to it. Bump `VERSION` in sw.js when changing caching.
- Boundaries: `properties.boundary` (parcels) and `courses.boundary` are JSON arrays of
  `{ name, rings: [[lng, lat], ...][], id?, status? }` (GeoJSON order; first ring outline, rest holes).
  A property is the farm; its boundary shapes are parcels (stable `id`, `status` active|development|not_hunted;
  `rings: []` = named but not outlined yet). `courses.parcel_id` links a course to a parcel id (or name for
  older parcels); otherwise courses are placed by where their outline sits. Home shows FarmOverview (map of
  parcels, opens on the parcel you're standing in) when a farm has 2+ parcels, else PropertyMap (outline, courses, this
  season's coveys, plus Outline / Add a course prompts; "Put it on the map" when there's no location or outline); Manage → Parcels edits them.
  `merge_properties(p_target, p_source)` folds a property the caller owns into another as a parcel
  (moves dogs with same-name merge, courses, hunts, marks, counts, tracks, members, invites; deletes source).
  `split_parcel(p_property, p_parcel, p_name, p_courses)` reverses it: the parcel becomes a new property owned by
  the caller with its courses, their hunts (+ runs, tracks), and marks/counts on those courses or inside the outline
  (`point_in_ring`). Dogs are never moved or copied: they belong to their owner, not the land; a dogs policy lets
  members see dogs that hunted on their property, and PropertyProvider's dogName falls back to every visible dog.
  Hand-over is then invite + transfer_ownership. Course acres
  are recalculated from the outline on save. Field Mode preselects the course containing the GPS fix.
- Drawing outlines (Boundaries): `?parcel=<key>` outlines a parcel, `?course=<id>` a course (replace), `?addCourse=<parcel key>`
  a new course saved with that parcel_id; the map zooms to the parcel/course (`focus`). Linked from Manage → Parcels
  (Draw outline, Add a course), Manage → Courses and Hunt → Courses ("Not outlined · Draw it"). Three ways to draw: tap
  the map, walk and drop corners (`bestRecentFix`: most accurate fix of the last 8 s taken where you stand), or walk and
  trace (`acceptFix` ≤20 m accuracy, ≥3 m moved; then `simplifyPath` 2 m + `closeLoop`). Walking keeps the screen
  awake (Wake Lock where supported; GPS stops when a web app's screen locks). lib/walk.ts.
- Map layers (Covey map): toggles per layer + a time range (this season, last 30 days, last season, all time, dates),
  saved per device under `coveytracker:map-layers` (kept at sign-out). Dots, routes and habitat work follow the range;
  outlines always show. Coveys: solid = pointed/scouted, white ring = flushed, dark rim = shot. Routes load only when
  that layer is on; with more than 4 routes their end labels become tap popups. MapArea kind "work" (dashed = planned)
  labels on tap only.
- Popups, tooltips and other user text in Leaflet: build DOM with `textContent`, never innerHTML
  (tooltips get an HTMLElement, not a string).
- Dog tracks (`public.dog_tracks`): imported from GPX after a hunt (online only), one row per dog,
  `points` = `[lng, lat, unixSeconds][]` thinned to ≥4 s apart (max 3000). Distance skips jumps faster
  than 18 m/s; "moving" = ≥0.6 m/s. The hunt page is `/hunt?id=` (static, so it's cached for offline).
  A track with dog_id null is the hunter's own route (Garmin Alpha, Apple Watch / onX / Gaia / Strava GPX).
- Field Mode records the hunter's route while the screen is open (lib/fieldSession.ts addRoutePoint: ≤30 m accuracy, ≥4 s
  and ≥5 m apart, max 3000; session.route). Log hunt saves it through the outbox as a dog_tracks row (dog_id null,
  "Hunter (Field Mode)") after the hunt insert. The route pauses when the phone locks (web apps lose GPS then).
- Make this a course (hunt page, managers; components/RouteToCourse, lib/routeCourse.ts): the hunter's route (dog_id null track)
  becomes a course outline: a strip 100–400 ft wide along it (acres = length × width) or the inside of a loop (ends within 150 m);
  replaces a course's outline or creates a new course. Previewed dashed on the hunt map.
- Covey counts: Edit (pencil) loads a saved count into the form; saves online (manager or creator).
- Mark along the track (hunt page): after a hunt with no phone out, slide along a track (or tap the map: snaps with
  `nearestPointIndex`) and mark coveys (category pointed|flushed|shot) or dog contacts at that point and time; through
  the outbox, notes "Marked after the hunt from the GPS track". `detectStops` (≥45 s within 15 m) on dog tracks lists
  possible points, skipping ones already marked within 40 m / 3 min. Hunt totals stay as entered in Log hunt.
- Log a past covey (Scout → Record): components/PastCovey, two steps. What (date ≤ today, time, how found: seen/heard/
  flushed/pointed/shot, size, notes, that hour's weather via fetchPastConditions, editable) then where (tap the map,
  "I'm standing there", or pasted coordinates). Saved through the outbox as a covey mark (hunt_id null, timestamp from
  `localTimestamp`, notes + "Weather: …" line, course from the outline it falls in). Scout's log excludes hunt marks.
- Log hunt for an earlier date fetches that morning's weather (8 AM) via `fetchPastConditions`: forecast API with
  start/end_date for the last 6 days, archive API for older dates.
- Public routes are `/`, `/login`, `/demo`, `/help`, `/beta`, `/for/*`, `/auth/*` (lib/supabase/middleware.ts PUBLIC_PATHS);
  everything else requires sign-in and redirects to `/login?next=…`.
- Invite-only accounts: Supabase "Before User Created" auth hook → `public.hook_invite_only(event)` allows a new email only
  if it has a property invite or a waitlist row with invited_at (command center → Invite). Existing users unaffected.
  Enabled in the dashboard (Authentication → Auth Hooks); LoginForm maps "Not invited" to a friendly message.
- Beta signup link: `/beta?from=instagram` (any slug, lib/signupSource.ts cleanFrom) saves waitlist.source "beta:instagram"
  ("beta" bare, "home" from the home page form) and prefills "How did you hear". Command center → Waitlist shows
  "Where signups come from" (sourceCounts) with copyable share links and a source pill per row; Overview's Waitlist tile
  shows new this week and via /beta. Before the waitlist_source migration the form saves without source.
- Waitlist (`public.waitlist`): anon may INSERT only; no select policy, so the list is only visible in
  the Supabase dashboard. Duplicate emails (23505) are treated as "already on the list".
- Other game sightings (lib/species.ts): gps_marks type 'sighting' with `species` (SPECIES id), `category` = how
  (flushed|seen|heard), `birds` = how many (≤999). Field Mode "Other game" sheet (pick how/count, tap a species; part of the
  session, attached to the hunt), Scout → Record "Other game", hunt page timeline + tally, Covey map layer "game", MapView
  draws them in the species color. Quail stats only count covey/contact, so sightings never touch them. Migration 20261220.
- Dove module (`public.dove_shoots`, migration 20261221): one row per shoot: field (text, matched to a course/parcel by
  name or GPS), guns, party birds/shells, my_birds/my_shells from the live counter, hours, weather. Inserted through the
  outbox ("dove_shoots" OutboxTable); useDoveShoots (cached + pending). RLS like habitat_work; merge/split wrappers move
  it with the land. Hunt → Dove (all place kinds). Dove shoots count toward the weekly record and beta offer on Home/Map.
- Dove fields, self-serve (migration 20261226; lib/huntAreas.ts, components/DoveSetup + DoveFields on /dove): `public.hunt_areas`
  (kind dove_field now; pond / deer_area reserved for waterfowl and deer): name, acres, boundary, lat/lng, crops text[], planted_on,
  electric_fence, burn, stand_count or `stands` [{n, lat, lng}] pins, hazards (no-shoot lines, not drawn yet), sort, archived.
  Members read; owners/managers write online. Setup walkthrough (/dove?setup=1|fields|stands|crops): 1 Fields (paste a table from
  Excel/Sheets: parseFieldTable reads Field/Acres/Crop|Planted/Hunters|Stands/Fence/Burn headers; add one; KML/KMZ/GPX outlines,
  same name fills the outline), 2 Stands (count, or tap-to-drop numbered pins; optional tap-corners outline), 3 Crops & prep
  (readyWindow: sunflower 90–110 d, millet 60–90, corn 100–120, sorghum 90–110; prepPlan → habitat_work rows through the outbox
  with area_id, notes "Dove prep: <step>", past dates saved done). Board cards: crop + ready, stands, next prep (Done), last scout +
  trend. Scout = gps_marks sighting species dove, category seen, birds, notes "<activity> · …", area_id. gps_marks / habitat_work /
  dove_shoots gained area_id (shoots match a field by name or spot). Merge moves hunt_areas; split leaves them.
  Finding it (iteration 1.5): `properties.game` text[] (migration 20261227; quail/dove/ducks/deer, null = not asked) set in
  onboarding (saved best-effort after insert) and Manage → Place (components/GamePicker PlaceGame). Home DoveNudge = `doveNudge()`:
  no fields → "Hunting doves this fall?" Feb–Jul (any time if game has dove; never if game is set without it; managers), setup
  unfinished → "Finish dove setup", all set Aug 10–Sep 6 → "Dove opener is close"; dismissed per id+year in localStorage
  `coveytracker:nudge-dismissed:*`. Setup opens on an intro (no fields yet), step 1 offers "From your map" (`mappedCandidates`:
  outlined parcels/courses), Done shows a finish summary + next steps. Each step has a closed "Why this matters" note;
  Crops shows `plantingWindow(crops, nextOpener())` (Sep 1 default) and warns when planted too late. Covey map layer "dove" draws field outlines + stand pins.
  Add a field on the spot (components/QuickField; Dove page "Add field" / empty state "Add a field now", /dove?add=1): name + tap
  corners, walk the edge (acceptFix → simplifyPath + closeLoop, wake lock) or mark where I am; hunt_areas inserts go through the
  outbox ("hunt_areas" OutboxTable; useHuntAreas merges queued rows, shown "Waiting to upload"). Field cards: "Log work" sheet
  (FIELD_WORK: Fed, Feed all gone, Mowed, Disked, Burned, Planted, Sprayed, Other) → habitat_work done row with area_id, notes
  "Dove work: <label>\n<detail>", created_at stamped (same-day order); prepStatus ignores these. `baitStatus()`: Fed with no later
  "Feed all gone" = baited; gone → clear BAIT_DAYS (10, 50 CFR 20.21(i)) later; shown on the card and under Start a shoot's field.
- Shooting preserves (migration 20261224; lib/preserve.ts): `properties.kind` 'preserve' is offered at setup and keeps the full
  land toolkit plus Hunt → Birds (`preserveOnly` nav item). `properties.preserve` jsonb = license (state, license_no, type,
  acres, expires_on, notes; managers edit on Birds → License). `bird_lots` (received: species, count, bought|raised, supplier
  name/address/phone/license, NPIP, invoice, cost, losses), `bird_releases` (date, species, count, lot_id, course, band range,
  GPS spot for today's releases) and `preserve_hunters` (hunter register: name, address, phone, license kind/no., `taken`
  jsonb by species, guide) all go through the outbox. Lots/releases read like habitat work; the register (customers' personal
  data) is readable by managers and the row's creator only. License year: Jul–Jun, GA Apr–Mar, TX Sep–Aug. Report dates on
  file: NC, SC, AR, OK; bands required NC/LA/TX. State report forms wait for the agencies' templates; CSV exports cover the
  purchase log, release log and hunter register. merge_properties moves the ledger; split leaves it with the original place.
- Scouting uses `gps_marks`: coveys are `type 'covey'` with `category` seen/heard/flushed and optional
  `birds`; habitat notes are `type 'scout'` with a `category` from `NOTE_CATEGORIES` (lib/scouting.ts).
  Both go through the outbox, hunt_id/dog_id null; course_id set only if the fix is inside a course outline.
- Roles: owner (everything + team + danger zone), manager (dogs/courses/settings, delete),
  handler (log hunts, marks, counts; may delete only their own unattached marks).
- Records belong to the property, not the person. `transfer_ownership(p_property, p_new_owner)` RPC makes
  another member the owner (caller becomes manager, properties.owner_id updated); non-owners can leave.
- Season dates: `properties.hunting_season` jsonb `{ season, state, type: wild|preserve, start, end, confirmedAt }`,
  suggested from `lib/regulations.ts` (agency sources, "official" vs "verify") and confirmed by a manager. Unconfirmed →
  suggested/default dates are used. Update the STATES table before each season (check each agency's page).
- Default property: per device (`coveytracker:default-property`, survives sign-out); the property switched to stays for
  the open session (sessionStorage). Home is the landing page; Field stays one tap away.
- Opening the app (components/ResumeLaunch, lib/resume.ts): iPhones keep the start page from when the icon was added
  (icons added before Nov 28 open /field). On a fresh launch (sessionStorage `ct:launched` unset) onto /home or /field:
  a Field Mode hunt in progress → /field; else the last page (`ct:last-page`, within 12 h) → else /home. Direct links
  are respected. `ct:last-page` is cleared at sign-out like all ct:* keys.
- Install banner (components/InstallBanner on Home): phones only, hidden when running standalone or for 14 days after
  "Not now"; Android uses beforeinstallprompt when offered; iOS steps say to sign in with the 8-digit code.
- Support & admin: `support_tickets` (anyone inserts; sender or platform admin reads), `client_events` (trouble signals:
  error, stuck_upload, auth_failed, setup, offline; insert-only for the app, admins read; throttled 25/session, once
  each), `platform_admins` (added only via SQL editor) with `is_platform_admin()`, admin select policies on all tables,
  `admin_users()` RPC and `admin_access_log`. Never add an API path that grants admin. Deleting accounts: Command center →
  Users (trash icon) or an account → Delete this place, typed confirmation; `admin_delete_user()` / `admin_delete_property()`
  (security definer, is_platform_admin() checked inside, never self or another admin, logged first, cascades the data).
  Command center → Map (components/TesterMap): places as pins on a US map. Admin view = exact spots + names (tap → account);
  Share view = mapPins(share) blurs to a ~50 km grid, merges, drops names; "Post image (4:5)" / "Story or reel (9:16)"
  draw a branded PNG on a canvas (zoomed to the pins, soft edges, legend, free-beta CTA). Never post the admin view. /admin checks
  `is_platform_admin()`, logs "open command center" and each "view account"; Manage → Command center tab is admins only.
  Beta invites: Command center → Waitlist → Invite a tester calls the `send-invite` edge function (supabase/functions,
  deployed from the Supabase dashboard; secret RESEND_API_KEY; checks is_platform_admin with the caller's JWT, never a
  service key) → `admin_invite_tester()` (upserts waitlist + invited_at, logs) + branded Resend email. If the function
  isn't deployed it records the invite and falls back to mailto. Support replies still open the admin's email (mailto).
- Support access (Command center → account → Help this account): "Open in app · view only" any time (sessionStorage
  `ct:support` {propertyId, mode view|support}; PropertyProvider loads that property alone, writes no ct:cache, switching off;
  `enqueue` throws ReadOnlyError in view mode; SupportStrip in the Nav header + Exit, which clears IndexedDB). "Turn on support
  access" → `support-access` edge function → `admin_start_support()` (7 days, logged) + owner email (mailto fallback).
  `public.support_sessions`; `member_role()` returns 'manager' for an admin with an active session (never owner; admin is
  not added to the team or kennel). Owners/managers see SupportAccessNotice on Home and Manage → Team and can `end_support()`.
  Telemetry is muted while in support mode.
- Coaching (Command center → Coaching): everyone: property owners (admins too), team members (role member: sign in, use, check-ins), signed up without a property, invited not signed up
  (lib/coaching.ts buildTesters). Steps tick off from data (sign in, outline, courses+dogs drawn, first activity); check-ins
  (day 14, 30) are done when sent. "Mark sent" inserts admin_access_log action "coaching sent" {step, email}; a step is due
  again 4 days after a touch, overdue 3 days late; later steps wait for sign-in; quiet = no activity 10+ days.
  Automatic emails: `coaching_settings` (one row, admins only; auto_send, enabled_by). pg_cron "coaching-daily" (13:20 UTC)
  → pg_net POST to the coaching-run edge function with x-cron-secret (Vault coaching_cron_secret = function secret CRON_SECRET;
  deployed with Verify JWT off). It sends due sign-in/outline/roster/first-use reminders via Resend (max 30/run, one per person
  per 20 h, never to admins), logs them as "coaching sent" {auto: true} under enabled_by, and emails the admin a summary with
  the check-ins and quiet notes to send personally. Command center → Coaching → Automatic emails: switch, Preview today, Send now.
- Pipeline alerts (Command center → Activity; migration 20261223): `public.admin_alerts` (admins read/update) filled by
  security-definer triggers that never block the write: waitlist insert (signup), support_tickets (question), field_stories
  (story), properties (place), auth.users insert (account: a sign-in code was asked for) and first last_sign_in_at (first_signin),
  client_events error/stuck_upload/auth_failed (trouble, one per person+kind per ET day via unique (kind, ref)). pg_cron
  "admin-alerts" every 5 min → admin-alerts edge function (cron secret or admin JWT; Verify JWT off): adds stuck_signin for
  accounts 30+ min old that never signed in (last 3 days), emails unsent alerts in one message to coaching_settings.alerts_to
  || digest_to || enabled_by's email (alerts_on switch), with action buttons (prewritten mailto notes, Command center links),
  stamps emailed_at. Activity tab: feed ("Needs a person" = signup/question/stuck_signin/story), Seen, settings, Send a test;
  badge = unseen needing a person. Users: never-signed-in people show their touches (waitlist, invite, coaching) + sign-in note
  + Mark sent. Personal notes go through /admin/send?kind=signin|welcome|signup|reply&to=&alert= (app/admin/send): checks admin,
  logs admin_access_log "coaching sent" {step: NOTE_STEP[kind], email, via: "note"} (so coaching counts it), marks the alert seen,
  then opens the mailto (lib/alerts.ts noteHref). The alert email's buttons link there too, never straight to mailto.
- Notifications (lib/notify.ts, shared with coaching-run): `notification_prefs` per user (briefing, coaching, push, paused_until,
  unsubscribed_at, token; RLS own row; token never writable from the app). Manage → Notifications (components/NotificationPrefs,
  `#notifications`). Unsubscribe without sign-in: /unsubscribe?t=&s= (asks for a tap) and one-click POST /api/unsubscribe
  (List-Unsubscribe headers) → `unsubscribe_by_token()` (anon; also waitlist.unsub_token/emails_off for invitees). Every
  automatic email checks `emailAllowed()` and carries the footer (`emailFooter`) with coaching_settings.mailing_address
  (CAN-SPAM; set in Command center → Coaching). Sign-in codes and invites ignore preferences.
- Share with CoveyTracker (components/ShareStory on Scout and the hunt page; lib/stories.ts): `field_stories` (caption, kind, state,
  tag_me + instagram/facebook handles, consent required, status new|approved|posted|declined; insert own, read own/admin, admins
  update) + private storage bucket `field-stories` (`<user id>/<uuid>.jpg`). Photos are re-encoded on a canvas before upload, which
  strips EXIF/GPS. Credit is anonymous by state ("Shared by a CoveyTracker member in Alabama") unless tag_me with a handle; never
  a place name or coordinates (`locationWarnings` flags them). Command center → Stories: signed photo links, copy Instagram/Facebook
  text (`postText`), approve / mark posted / decline; tab badge = new stories.
- Beta tester offer (lib/betaOffer.ts; Help "What is the beta tester offer?"): engaged testers keep every feature for good.
  Qualify = setup complete (setupSteps except team/offline) + a run of 8+ weeks of activity with no more than one empty week
  between active weeks (hunts, marks, scout notes, counts, done habitat work). Command center → Accounts shows
  "Beta offer X/8 wks" or "Beta offer earned" per place (accountSummaries offer* fields).
  Home: components/BetaOfferStrip (owners/managers): 8 dots, setup steps left or weeks so far, "How it works" → /help#beta-offer
  (Help opens the answer named in the hash); hidden once earned and dismissed (localStorage coveytracker:beta-offer-seen:*).
- Weekly records (components/StreakCard, a quiet strip under the Covey map in Conserve; lib/streak.ts): weeks in a row (Mon–Sun) with anything logged on the property
  (hunts, marks of any type, counts, done habitat work; pending outbox rows count). 2 rest weeks per season (Aug–Jul) cover
  missed weeks automatically; the current week never breaks it, only adds. Milestones 4/8/12/26/52 get a small one-time
  note (localStorage `coveytracker:streak-cheer:*`). Framed around better conservation records, not a game: no alarms.
- Kudos (lib/kudos.ts + components/Kudos, mounted in the app layout): `enqueue()` fires `ct:recorded` {propertyId, ops} and a
  short note slides up: fact ("Discing recorded · 0.8 ac") + one line on what it adds to the record. Priority: firsts → steady-week
  milestones (4/8/12/26/52) → round numbers (coveys 10/25/50…, hunts 5/10/25…, habitat acres 10/25/50…, doves 50/100…) → "N weeks of
  steady records." (only on the week's first record, 2+ weeks) + season context. Specific numbers about the land, never "Great job",
  no exclamation points or emoji; one note per save, 5 s (7 s milestones), tap to dismiss. Silent for Field Mode marks (the logged
  hunt gets the note). History hooks mount only while a note is due; with no history on the phone it claims nothing beyond the fact.
- Feedback: components/FeedbackButton in the Nav header on every app page opens ContactForm (topic idea, page attached);
  rendered through a portal because the header's backdrop blur traps fixed overlays.
- Kennels: dogs belong to a kennel (`dogs.kennel_id`), not the land. Each property has a home kennel
  (`properties.kennel_id`, auto-created; owners/managers synced as kennel owners/managers). Roster = dogs with
  property_id = this property (home dogs + quick guests with `guest_owner`) + `property_guest_dogs` (brought from
  another kennel); guests carry `_guest` client-side. Career stats only via `dog_career()` (kennel members);
  `move_dog()` moves a dog and its record; `add_kennel_member()` by email. Merge folds the source home kennel in.
- Navigation: five sections in lib/nav.ts follow the year (Hunt, Conserve, Season, Manage, plus Home). Pages keep
  their own URLs (offline caching depends on it); a new page must be added to a section's items. Admin-only tabs
  use `adminOnly`. Weather has no top-level tab: Home, Hunt forecast (/weather) and pages that need it show it.
- Habitat work (`public.habitat_work`): one row per job (kind burn|mow|disc|food_plot|timber|herbicide|predator|water|other,
  status done|planned, date/season, acres, optional `area` (BoundaryShape[]), lat/lng, parcel_id, course_id).
  Where = draw (tap corners), walk (a strip: walk end to end, pick a width in ft; `bufferLine` turns the path into the area,
  notes get "Walked strip: N ft long × W ft wide"), a whole course or parcel, or none. Inserts and
  "mark done" go through the outbox. Belongs to the land: merge_properties/split_parcel wrap `*_inner` and move it too.
- Places and hunter mode (lib/places.ts): `properties.kind` property|public_land|lease|preserve (default property).
  Public land and leases are hunter places: nav hides LAND_ONLY_PAGES (/counts, /habitat, /harvest), Conserve reads
  "Scout", Manage says Place / Hunting group and hides Parcels + Combine (combine only within the same kind), Home drops
  the harvest budget, management calendar and LAND_ACTIONS and shows the daily bag limit, setupSteps/coaching skip outline
  and courses. Onboarding starts with a kind step; hunter places skip the outline. Only send `kind` on insert when it
  isn't "property". Hunter onboarding: optional outline step ("Skip: just mark coveys" primary; WMA files from state agencies),
  kennel named after the person (`personalKennel(my_beta_name())`, e.g. "Rumph Kennel"), and dogs already in their kennels
  can be brought along (property_guest_dogs) instead of re-added. PropertyFields has "Pick on the map" (MapView `startView`).
  Sign-in codes are 8 digits (Supabase OTP length); copy says 8-digit. Daily bag limit: lib/bag.ts `bagLimit(place, date)` from STATES (wild seasons only), shown in Log hunt.
  `species` (default 'quail') on gps_marks, hunts, covey_counts readies future dove/waterfowl modules.
- Print: app chrome (Nav header/bottom bar, QueueSync strip) is `print:hidden`; reports print cleanly to PDF.

## Commands
- `npm run dev` — local dev server
- `npm run build` — production build (runs lint + typecheck)
- `npm test` — unit tests for lib/ logic
- `npm run typecheck`
- `npx supabase db push` — apply migrations to a linked Supabase project
- `npx supabase gen types typescript --project-id <id>` — regenerate DB types
- `vercel` — deploy
