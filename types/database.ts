// Hand-maintained to match supabase/migrations. Regenerate with `npm run db:types`
// once a Supabase project exists (then keep the convenience aliases at the bottom).

export type Role = "owner" | "manager" | "handler";

/** [longitude, latitude] — GeoJSON order. */
export type LngLat = [number, number];
/** A named area: first ring is the outline, any further rings are holes. */
export type ParcelStatus = "active" | "development" | "not_hunted";
/** A named outline. On properties these are the farm's parcels (id + status); on courses, the course outline. */
export type BoundaryShape = { name: string; rings: LngLat[][]; id?: string; status?: ParcelStatus };
/** covey / contact from hunts and scouting; scout = a habitat or property note from Scout. */
export type MarkType = "covey" | "contact" | "scout" | "sighting";

// Generated = `generated always` columns, which can't be written. Columns with defaults
// (id, created_at, …) stay optional on Insert.
type Table<Row, Required extends keyof Row, Generated extends keyof Row = never> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required | Generated>>;
  Update: Partial<Omit<Row, Generated>>;
  Relationships: [];
};

/** A property's confirmed quail season (properties.hunting_season). */
export type HuntingSeason = {
  season: string; // "2026-2027"
  state: string | null; // "GA"
  type: "wild" | "preserve";
  start: string; // YYYY-MM-DD
  end: string;
  confirmedAt?: string;
};

export type PropertyRow = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  /** Parcels making up the property (null until outlined). */
  boundary: BoundaryShape[] | null;
  /** Confirmed quail season (null until set; absent before the migration runs). */
  hunting_season?: HuntingSeason | null;
  /** The property's home kennel (its own dogs). */
  kennel_id?: string | null;
  /** What this place is to its people: owned/managed land, or a hunter place (lib/places.ts). */
  kind?: "property" | "public_land" | "lease" | "preserve";
  /** What is hunted here (lib/huntAreas GAME ids); null until asked. Migration 20261227. */
  game?: string[] | null;
  /** Shooting preserve license details (lib/preserve.ts PreserveInfo); null until filled in. */
  preserve?: import("@/lib/preserve").PreserveInfo | null;
  owner_id: string;
  created_at: string;
}

export type PropertyMemberRow = {
  id: string;
  property_id: string;
  user_id: string;
  role: Role;
  created_at: string;
}

export type PropertyInviteRow = {
  id: string;
  property_id: string;
  email: string;
  role: Exclude<Role, "owner">;
  invited_by: string | null;
  created_at: string;
}

export type DogRow = {
  id: string;
  /** Home property (null for a dog in a personal kennel). Dogs belong to a kennel, not the land. */
  property_id: string | null;
  name: string;
  active: boolean;
  created_at: string;
  /** The dog's kennel (null for a quick-added guest). Absent before the kennels migration. */
  kennel_id?: string | null;
  /** Whose dog a quick-added guest is, e.g. "J. Smith". */
  guest_owner?: string | null;
  /** Client-side: on this property's roster as a guest (quick-added or brought from another kennel). */
  _guest?: boolean;
}

export type KennelRow = { id: string; name: string; created_by: string | null; created_at: string };
export type KennelRole = "owner" | "manager" | "member";
export type KennelMemberRow = { kennel_id: string; user_id: string; role: KennelRole; created_at: string };
export type PropertyGuestDogRow = { property_id: string; dog_id: string; added_by: string | null; created_at: string };
export type DogCareerRow = { season: string; property_name: string; hunts: number; contacts: number; hours: number; miles: number };

export type CourseRow = {
  id: string;
  property_id: string;
  name: string;
  acres: number | null;
  /** Course outline (usually one area; null until outlined). */
  boundary: BoundaryShape[] | null;
  /** Parcel of the farm this course is on (properties.boundary[].id, or its name for older parcels). */
  parcel_id?: string | null;
  created_at: string;
}

export type HuntRow = {
  /** Species (default "quail"; future modules add others). */
  species?: string;
  id: string;
  property_id: string;
  date: string;
  season: string;
  course_id: string | null;
  hours_spent: number | null;
  weather: string | null;
  temperature: string | null;
  wind: string | null;
  ground: string | null;
  barometric_pressure: string | null;
  comments: string | null;
  coveys_pointed: number;
  coveys_shot: number;
  coveys_flushed: number;
  coveys_flushed_wild: number;
  total_coveys_seen: number;
  birds_on_covey_rise: number;
  singles_shot: number;
  total_birds_cocks: number;
  total_birds_hens: number;
  total_birds_adult: number;
  total_birds_juvenile: number;
  /** How many of the juveniles were cocks / hens (the rest weren't sexed). Absent before migration 20261225. */
  juvenile_cocks?: number | null;
  juvenile_hens?: number | null;
  total_contacts: number;
  created_by: string | null;
  created_at: string;
}

export type DogRunRow = {
  id: string;
  hunt_id: string;
  dog_id: string;
  contacts: number;
  hours: number | null;
}

export type GpsMarkRow = {
  /** Species (default "quail"; future modules add others). */
  species?: string;
  id: string;
  property_id: string;
  hunt_id: string | null;
  type: MarkType;
  lat: number;
  lng: number;
  accuracy: number | null;
  dog_id: string | null;
  course_id: string | null;
  season: string;
  timestamp: string;
  notes: string | null;
  created_by: string | null;
  /** Scout: how a covey was found (seen/heard/flushed) or the note's category (lib/scouting.ts). */
  category?: string | null;
  /** Scout: rough covey size, if counted. */
  birds?: number | null;
  /** The hunt area (dove field, pond…) a scouting mark is for. Absent before migration 20261226. */
  area_id?: string | null;
}

export type CoveyCountRow = {
  /** Species (default "quail"; future modules add others). */
  species?: string;
  id: string;
  property_id: string;
  date: string;
  season: string;
  course_id: string | null;
  coveys_heard: number;
  avg_covey_size: number;
  acres_surveyed: number | null;
  estimated_birds: number;
  lat: number | null;
  lng: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

/** [longitude, latitude, unix seconds] */
export type TrackPoint = [number, number, number];

export type DogTrackRow = {
  id: string;
  property_id: string;
  hunt_id: string;
  dog_id: string | null;
  name: string;
  points: TrackPoint[];
  distance_m: number;
  duration_s: number;
  moving_s: number;
  started_at: string | null;
  ended_at: string | null;
  created_by: string | null;
  created_at: string;
}

/** A platform admin's temporary manager access to a property (Command center → support access). */
export type SupportSessionRow = {
  id: string;
  property_id: string;
  admin_id: string;
  reason: string | null;
  started_at: string;
  expires_at: string;
  ended_at: string | null;
  ended_by: string | null;
};

/** One row (id 1): automatic coaching emails (Command center → Coaching). */
export type CoachingSettingsRow = {
  id: number;
  auto_send: boolean;
  enabled_by: string | null;
  digest_to: string | null;
  last_run_at: string | null;
  last_run: Record<string, unknown> | null;
  updated_at: string;
  /** Business postal address for email footers (CAN-SPAM). */
  mailing_address?: string | null;
  /** Pipeline alert emails (Command center → Activity); admin_alerts migration. */
  alerts_on?: boolean;
  alerts_to?: string | null;
};

/** Command center pipeline alerts, written by triggers (lib/alerts.ts). */
export type AdminAlertRow = {
  id: string;
  kind: "signup" | "question" | "story" | "place" | "account" | "first_signin" | "stuck_signin" | "trouble";
  title: string;
  body: string | null;
  email: string | null;
  link: string | null;
  ref: string | null;
  created_at: string;
  emailed_at: string | null;
  seen_at: string | null;
};

/** Share with CoveyTracker: a member's photo and story for CoveyTracker's social posts (lib/stories.ts). */
export type FieldStoryRow = {
  id: string;
  user_id: string;
  property_id: string | null;
  kind: "covey" | "scout" | "hunt" | "dog" | "other";
  caption: string;
  photo_path: string | null;
  state: string | null;
  tag_me: boolean;
  instagram: string | null;
  facebook: string | null;
  consent: boolean;
  status: "new" | "approved" | "posted" | "declined";
  admin_notes: string | null;
  created_at: string;
  posted_at: string | null;
};

/** One row per person: which emails they get; `token` powers unsubscribe links (lib/notify.ts). */
export type NotificationPrefsRow = {
  user_id: string;
  briefing: boolean;
  coaching: boolean;
  push: boolean;
  paused_until: string | null;
  unsubscribed_at: string | null;
  token: string;
  updated_at: string;
};

export type HabitatKind = "burn" | "mow" | "disc" | "food_plot" | "timber" | "herbicide" | "predator" | "water" | "other";

export type HabitatWorkRow = {
  id: string;
  property_id: string;
  date: string;
  season: string;
  kind: HabitatKind;
  status: "done" | "planned";
  acres: number | null;
  /** The worked area (same shape format as boundaries), if drawn or taken from a course/parcel. */
  area: BoundaryShape[] | null;
  lat: number | null;
  lng: number | null;
  parcel_id: string | null;
  course_id: string | null;
  /** Hunt area this job is for (dove field prep). Absent before migration 20261226. */
  area_id?: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

/** A stand on a hunt area: numbered, optionally pinned. */
export type AreaStand = { n: number; lat: number; lng: number };
/** A no-shoot line (a wire, a road, a house side): [lng, lat] points. */
export type AreaHazard = { name: string; line: [number, number][] };

/** Dove fields (and next ponds / deer areas) a club sets up itself (migration 20261226). */
export type HuntAreaRow = {
  id: string;
  property_id: string;
  kind: "dove_field" | "pond" | "deer_area";
  name: string;
  acres: number | null;
  boundary: BoundaryShape[] | null;
  lat: number | null;
  lng: number | null;
  crops: string[];
  planted_on: string | null;
  electric_fence: boolean | null;
  burn: boolean | null;
  stand_count: number | null;
  stands: AreaStand[];
  hazards: AreaHazard[];
  notes: string | null;
  sort: number;
  archived: boolean;
  created_by: string | null;
  created_at: string;
};

export type DoveShootRow = {
  id: string;
  property_id: string;
  season: string;
  date: string;
  /** Field name as typed or taken from a course/parcel. */
  field: string | null;
  course_id: string | null;
  /** Dove field (hunt area) this shoot was on. Absent before migration 20261226. */
  area_id?: string | null;
  parcel_id: string | null;
  lat: number | null;
  lng: number | null;
  /** Party totals. */
  guns: number;
  birds: number;
  shells: number | null;
  /** The logger's own birds and shells (from the live counter). */
  my_birds: number | null;
  my_shells: number | null;
  hours: number | null;
  started_at: string | null;
  weather: string | null;
  temperature: string | null;
  wind: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type BirdLotRow = {
  id: string;
  property_id: string;
  received_on: string;
  species: string;
  count: number;
  source: "bought" | "raised";
  supplier: string | null;
  supplier_address: string | null;
  supplier_phone: string | null;
  supplier_license: string | null;
  npip_no: string | null;
  invoice_no: string | null;
  cost: number | null;
  losses: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type BirdReleaseRow = {
  id: string;
  property_id: string;
  lot_id: string | null;
  released_on: string;
  released_at: string | null;
  species: string;
  count: number;
  course_id: string | null;
  band_from: string | null;
  band_to: string | null;
  lat: number | null;
  lng: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type PreserveHunterRow = {
  id: string;
  property_id: string;
  hunt_id: string | null;
  date: string;
  name: string;
  address: string | null;
  phone: string | null;
  license_no: string | null;
  license_kind: "state" | "preserve" | "operator" | "exempt";
  /** Birds taken by species: { quail: 6, pheasant: 2 }. */
  taken: Record<string, number>;
  guide: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type WaitlistRole = "owner" | "manager" | "dog_man" | "hunter" | "other";

export type SupportTopic = "question" | "problem" | "idea" | "account" | "research" | "other";

export type SupportTicketRow = {
  id: string;
  created_at: string;
  user_id: string | null;
  name: string | null;
  email: string;
  property_id: string | null;
  topic: SupportTopic;
  message: string;
  page: string | null;
  device: string | null;
  status: "new" | "open" | "answered" | "closed";
  admin_notes: string | null;
};

export type ClientEventKind = "error" | "stuck_upload" | "auth_failed" | "setup" | "offline";

export type ClientEventRow = {
  id: string;
  created_at: string;
  user_id: string | null;
  property_id: string | null;
  kind: ClientEventKind;
  message: string | null;
  page: string | null;
  device: string | null;
  detail: Record<string, unknown> | null;
};

export type PlatformAdminRow = { user_id: string; role: "admin" | "support" | "research"; created_at: string };

export type AdminAccessLogRow = {
  id: string;
  at: string;
  admin_id: string;
  action: string;
  property_id: string | null;
  detail: Record<string, unknown> | null;
};

export type WaitlistRow = {
  id: string;
  name: string;
  email: string;
  property_name: string | null;
  state: string | null;
  acres: string | null;
  role: WaitlistRole | null;
  heard_from: string | null;
  /** "home", "beta" or "beta:<from>" (absent before the waitlist_source migration). */
  source?: string | null;
  created_at: string;
  /** Set when an admin invites them to the beta (absent before the admin-tools migration). */
  invited_at?: string | null;
  emails_off?: boolean;
  unsub_token?: string;
}

export type MemberListRow = {
  id: string;
  user_id: string;
  email: string;
  role: Role;
  created_at: string;
}

export type Database = {
  public: {
    Tables: {
      properties: Table<PropertyRow, "name">;
      property_members: Table<PropertyMemberRow, "property_id" | "user_id" | "role">;
      property_invites: Table<PropertyInviteRow, "property_id" | "email" | "role">;
      dogs: Table<DogRow, "name">;
      courses: Table<CourseRow, "property_id" | "name">;
      hunts: Table<
        HuntRow,
        "property_id" | "season",
        "total_coveys_seen" | "total_birds_adult" | "total_contacts"
      >;
      dog_runs: Table<DogRunRow, "hunt_id" | "dog_id">;
      gps_marks: Table<GpsMarkRow, "property_id" | "type" | "lat" | "lng" | "season">;
      covey_counts: Table<CoveyCountRow, "property_id" | "season", "estimated_birds">;
      waitlist: Table<WaitlistRow, "name" | "email">;
      support_tickets: Table<SupportTicketRow, "email" | "message">;
      client_events: Table<ClientEventRow, "kind">;
      platform_admins: Table<PlatformAdminRow, "user_id">;
      admin_access_log: Table<AdminAccessLogRow, "action">;
      kennels: Table<KennelRow, "name">;
      kennel_members: Table<KennelMemberRow, "kennel_id" | "user_id">;
      property_guest_dogs: Table<PropertyGuestDogRow, "property_id" | "dog_id">;
      habitat_work: Table<HabitatWorkRow, "property_id" | "season" | "kind">;
      dove_shoots: Table<DoveShootRow, "property_id" | "season">;
      coaching_settings: Table<CoachingSettingsRow, "id">;
      notification_prefs: Table<NotificationPrefsRow, never, "token">;
      field_stories: Table<FieldStoryRow, "caption" | "consent", "id" | "created_at">;
      support_sessions: Table<SupportSessionRow, "property_id" | "admin_id" | "expires_at">;
      dog_tracks: Table<DogTrackRow, "property_id" | "hunt_id" | "points">;
      admin_alerts: Table<AdminAlertRow, "kind" | "title">;
      bird_lots: Table<BirdLotRow, "property_id" | "count">;
      bird_releases: Table<BirdReleaseRow, "property_id" | "count">;
      preserve_hunters: Table<PreserveHunterRow, "property_id" | "name">;
      hunt_areas: Table<HuntAreaRow, "property_id" | "name">;
    };
    Views: { [_ in never]: never };
    Functions: {
      accept_pending_invites: { Args: Record<PropertyKey, never>; Returns: number };
      property_member_list: { Args: { p_property: string }; Returns: MemberListRow[] };
      clear_hunt_data: { Args: { p_property: string }; Returns: undefined };
      transfer_ownership: { Args: { p_property: string; p_new_owner: string }; Returns: undefined };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      merge_properties: { Args: { p_target: string; p_source: string }; Returns: undefined };
      kennel_member_list: { Args: { p_kennel: string }; Returns: { user_id: string; email: string; role: KennelRole }[] };
      add_kennel_member: { Args: { p_kennel: string; p_email: string; p_role?: string }; Returns: undefined };
      dog_career: { Args: { p_dog: string }; Returns: DogCareerRow[] };
      move_dog: { Args: { p_dog: string; p_kennel: string }; Returns: undefined };
      split_parcel: { Args: { p_property: string; p_parcel: string; p_name: string; p_courses?: string[] }; Returns: string };
      admin_invite_tester: { Args: { p_email: string; p_name?: string | null }; Returns: undefined };
      admin_start_support: {
        Args: { p_property: string; p_reason?: string | null; p_days?: number };
        Returns: { session_id: string; expires_at: string; property_name: string; owner_email: string | null; owner_name: string | null }[];
      };
      end_support: { Args: { p_session: string }; Returns: undefined };
      admin_users: { Args: Record<PropertyKey, never>; Returns: { id: string; email: string; created_at: string; last_sign_in_at: string | null }[] };
      member_role: { Args: { p_property: string }; Returns: string | null };
      my_beta_name: { Args: Record<string, never>; Returns: string | null };
      admin_delete_user: { Args: { p_user: string }; Returns: unknown };
      admin_delete_property: { Args: { p_property: string }; Returns: unknown };
      unsubscribe_by_token: { Args: { p_token: string; p_scope?: string }; Returns: { ok: boolean; scope?: string } };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}

/** A hunt with its dog runs joined (as selected by lib/data.ts). */
export type HuntWithRuns = HuntRow & { dog_runs: DogRunRow[] };
