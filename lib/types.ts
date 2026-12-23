// What the trip pages get from GET /api/trip. Shared by the server and the browser, so no server imports here.

export type Role = "planner" | "member";
export type StopKind = "start" | "campsite" | "hotel" | "food" | "sight" | "fuel" | "activity" | "stop" | "end";
export type Fuel = "gas" | "diesel";
export type CostCategory = "gas" | "camping" | "food" | "activity" | "supplies" | "lodging" | "other";
export type BookingKind = "campsite" | "hotel" | "activity" | "ferry" | "rental" | "other";
export type BookingStatus = "todo" | "booked" | "paid" | "cancelled";

export const STOP_KINDS: { id: StopKind; label: string; emoji: string; color: string }[] = [
  { id: "start", label: "Start", emoji: "🏁", color: "#22c55e" },
  { id: "campsite", label: "Campsite", emoji: "⛺", color: "#16a34a" },
  { id: "hotel", label: "Hotel / cabin", emoji: "🛏️", color: "#6366f1" },
  { id: "food", label: "Food", emoji: "🍔", color: "#f59e0b" },
  { id: "sight", label: "Sight / viewpoint", emoji: "📸", color: "#22d3ee" },
  { id: "activity", label: "Activity", emoji: "🥾", color: "#ec4899" },
  { id: "fuel", label: "Gas", emoji: "⛽", color: "#ef4444" },
  { id: "stop", label: "Stop", emoji: "📍", color: "#a855f7" },
  { id: "end", label: "Finish", emoji: "🏠", color: "#f97316" },
];
export const kindOf = (k: string) => STOP_KINDS.find(s => s.id === k) ?? STOP_KINDS[7];

export const COST_CATEGORIES: { id: CostCategory; label: string; emoji: string }[] = [
  { id: "gas", label: "Gas", emoji: "⛽" },
  { id: "camping", label: "Camping", emoji: "⛺" },
  { id: "lodging", label: "Lodging", emoji: "🛏️" },
  { id: "food", label: "Food", emoji: "🍔" },
  { id: "activity", label: "Activities", emoji: "🥾" },
  { id: "supplies", label: "Supplies", emoji: "🛒" },
  { id: "other", label: "Other", emoji: "💸" },
];

export const BOOKING_KINDS: { id: BookingKind; label: string; emoji: string }[] = [
  { id: "campsite", label: "Campsite", emoji: "⛺" },
  { id: "hotel", label: "Hotel / cabin", emoji: "🛏️" },
  { id: "activity", label: "Activity / tickets", emoji: "🎟️" },
  { id: "ferry", label: "Ferry", emoji: "⛴️" },
  { id: "rental", label: "Rental", emoji: "🛶" },
  { id: "other", label: "Other", emoji: "📄" },
];

export const BOOKING_STATUS: { id: BookingStatus; label: string }[] = [
  { id: "todo", label: "Not booked yet" },
  { id: "booked", label: "Booked" },
  { id: "paid", label: "Booked + paid" },
  { id: "cancelled", label: "Cancelled" },
];

export interface Trip {
  id: number; name: string; description: string; start_date: string | null; end_date: string | null;
  status: "current" | "past" | "draft"; is_public: number; timeline_on: number; currency: string;
  fuel_price: number; diesel_price: number;
  /** The secret in the trip's calendar link. Only people on the trip get it. */
  calendar_token?: string;
  /** Extras turned off for this trip, comma separated: range, convoy, photos, board. */
  features_off?: string;
  /** What an admin turned off for the whole site, as far as this person is concerned: admins still see everything. */
  site_off?: string;
  /** Admins only: what the others can't see right now. */
  site_hidden?: string;
  /** The Spotify Jam everyone's listening to. Only people on the trip get it. */
  jam_url?: string; jam_by?: number | null; jam_at?: string | null;
}

/** Extras a planner can turn off per trip. */
export const FEATURES = [
  { id: "range", label: "Gas range warnings", hint: "Flags stretches longer than a car's tank can go." },
  { id: "convoy", label: "Convoy view", hint: "How far apart the cars are, and when each gets to the next stop." },
  { id: "photos", label: "Photos and trip recap", hint: "Photos at each stop, and a recap page after the trip." },
  { id: "board", label: "Car leaderboard", hint: "Who got to each stop first, top speed, best MPG and more." },
] as const;
export type Feature = (typeof FEATURES)[number]["id"];

/** What an admin can turn off for everyone else, in Admin. What people added is kept. */
export const SITE_FEATURES = [
  { id: "timeline", group: "Pages", label: "Timeline", hint: "The day-by-day page and its plans." },
  { id: "activities", group: "Pages", label: "Activities", hint: "Everything fun on the trip, day by day." },
  { id: "bookings", group: "Pages", label: "Bookings", hint: "Campsites, hotels and tickets." },
  { id: "radio", group: "Pages", label: "Group radio", hint: "The shared Spotify Jam." },
  { id: "costs", group: "Pages", label: "Costs", hint: "Who paid what, and settling up." },
  { id: "lists", group: "Pages", label: "Checklists", hint: "Shared and personal lists." },
  { id: "ideas", group: "Pages", label: "Ideas", hint: "Suggestions and votes." },
  { id: "photos", group: "Pages", label: "Photos & recap", hint: "Photos at each stop, and the recap page." },
  { id: "trips", group: "Pages", label: "All trips", hint: "Past trips. Off: only the current trip can be opened." },
  { id: "board", group: "Map and cars", label: "Leaderboard & scoreboard", hint: "First to each stop, top speed, cheapest car." },
  { id: "convoy", group: "Map and cars", label: "Convoy", hint: "How far apart the cars are." },
  { id: "range", group: "Map and cars", label: "Gas range", hint: "Stretches too long for a tank." },
  { id: "gasplan", group: "Map and cars", label: "Fewest gas stops", hint: "Where to fill up." },
  { id: "location", group: "Map and cars", label: "Live location", hint: "Sharing, OwnTracks and the cars on the map." },
  { id: "weather", group: "Map and cars", label: "Weather", hint: "The forecast on each stop." },
  { id: "notify", group: "Notifications", label: "All notifications", hint: "The main switch for the three below." },
  { id: "notify_plan", group: "Notifications", label: "Plan changes", hint: "Someone changed the route or timeline." },
  { id: "notify_reminders", group: "Notifications", label: "Reminders", hint: "Before the trip, each morning, and bookings to do." },
  { id: "notify_trip", group: "Notifications", label: "Trip messages", hint: "Message everyone, arrivals and the group radio." },
  { id: "signup", group: "Accounts", label: "New sign-ups", hint: "Off: only an admin can make accounts." },
] as const;
export type SiteFeature = (typeof SITE_FEATURES)[number]["id"];
const has = (list: string | undefined, f: string) => (list ?? "").split(",").includes(f);
/** Not turned off for the whole site (for this person). */
export const siteOn = (trip: Pick<Trip, "site_off">, f: SiteFeature) => !has(trip.site_off, f);
/** Not turned off for this trip by its planners. */
export const tripFeatureOn = (trip: Pick<Trip, "features_off">, f: Feature) => !has(trip.features_off, f);
export const featureOn = (trip: Pick<Trip, "features_off" | "site_off">, f: Feature) => tripFeatureOn(trip, f) && siteOn(trip, f);

export interface Member {
  user_id: number; name: string; username?: string; role: Role; car_id: number | null; sharing_location?: number;
}

export interface Stop {
  id: number; position: number; name: string; kind: StopKind; lat: number; lng: number; address: string;
  day: string | null; arrive_time: string; depart_time: string; nights: number; notes: string; url: string;
  /** On the Activities page: 1 or 0 when a planner chose, otherwise it goes by the kind of stop. */
  fun?: number | null;
}
/** Whether a stop is on the Activities page. */
export const isFun = (s: Pick<Stop, "kind" | "fun">) => (s.fun == null ? s.kind === "sight" || s.kind === "activity" : !!s.fun);

export interface EventItem { id: number; day: string; time: string; title: string; notes: string; stop_id: number | null }

export interface Car {
  id: number; name: string; model: string; color: string;
  /** Which drawing (lib/carIcons), and its wheel color. The emoji stands in for it in notifications. */
  icon: string; rims: string; emoji: string; fuel: Fuel; economy: number; seats: number;
  /** Litres. 0: not set. */
  tank: number;
  /** Whose car it is, and who's driving it: not always the same person. */
  owner_id: number | null; driver_id: number | null; created_by: number | null;
  /** Fastest seen by live location, metres per second. 0: none yet. Members only. */
  top_speed?: number;
}

export interface Cost {
  id: number; title: string; amount: number; category: CostCategory; paid_by: number | null; day: string | null;
  stop_id: number | null; created_by: number | null; shares: number[];
}

export interface ListItem { id: number; text: string; done: number; done_by: number | null; assigned_to: number | null; position: number; created_by: number | null }
export interface List { id: number; title: string; owner_id: number | null; position: number; created_by: number | null; items: ListItem[] }

export interface Idea {
  id: number; title: string; notes: string; url: string; kind: StopKind; lat: number | null; lng: number | null; address: string;
  stop_id: number | null; created_by: number | null; created_at: string; votes: number[];
}

export interface Booking {
  id: number; kind: BookingKind; title: string; stop_id: number | null; status: BookingStatus; confirmation: string;
  check_in: string | null; check_out: string | null; site: string; hookups: string; people: number | null; vehicles: number | null;
  cost: number | null; url: string; phone: string; notes: string; created_by: number | null;
}

/** Something Claude should remember about the trip. */
export interface Fact { id: number; text: string }

export interface LiveLocation { user_id: number; lat: number; lng: number; accuracy: number | null; heading: number | null; speed: number | null; at: string }

export interface Leg { km: number; minutes: number }
export interface Arrival { stop_id: number; car_id: number; at: string }
export interface Photo { id: number; stop_id: number | null; user_id: number | null; caption: string; width: number; height: number; created_at: string }
export interface Route {
  /** [lat, lng] points along the roads, or straight lines when the routing service couldn't be reached. */
  line: [number, number][];
  legs: Leg[];
  km: number;
  minutes: number;
  straight: boolean;
}

/** Who a message got to, and why it didn't get to the others. */
export interface Report { reached: string[]; missed: { name: string; why: "off" | "muted" | "failed" | "site" }[] }

/** What this person may do on this trip. */
export interface Perms {
  signedIn: boolean;
  member: boolean;
  planner: boolean;
  admin: boolean;
}

export interface TripState {
  trip: Trip;
  version: number;
  perms: Perms;
  me: { id: number; name: string } | null;
  members: Member[];
  stops: Stop[];
  events: EventItem[];
  cars: Car[];
  // Members only (empty for the public):
  costs: Cost[];
  lists: List[];
  ideas: Idea[];
  bookings: Booking[];
  locations: LiveLocation[];
  /** When each car reached each stop (members only). */
  arrivals: Arrival[];
  /** Photos: members, and everyone on a public trip. */
  photos: Photo[];
  /** What Claude remembers about the trip. Admins only (empty for everyone else). */
  facts: Fact[];
}

export interface TripSummary { id: number; name: string; start_date: string | null; end_date: string | null; status: string; is_public: number; stops: number; can_edit?: boolean }
