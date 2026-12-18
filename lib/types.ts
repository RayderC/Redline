// What the trip pages get from GET /api/trip. Shared by the server and the browser, so no server imports here.

export type Role = "planner" | "member";
export type StopKind = "start" | "campsite" | "hotel" | "food" | "sight" | "fuel" | "activity" | "stop" | "end";
export type Fuel = "gas" | "diesel" | "electric";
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
  { id: "fuel", label: "Gas / charging", emoji: "⛽", color: "#ef4444" },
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
  fuel_price: number; diesel_price: number; kwh_price: number;
  /** The secret in the trip's calendar link. Only people on the trip get it. */
  calendar_token?: string;
}

export interface Member {
  user_id: number; name: string; username?: string; role: Role; car_id: number | null; sharing_location?: number;
}

export interface Stop {
  id: number; position: number; name: string; kind: StopKind; lat: number; lng: number; address: string;
  day: string | null; arrive_time: string; depart_time: string; nights: number; notes: string; url: string;
}

export interface EventItem { id: number; day: string; time: string; title: string; notes: string; stop_id: number | null }

export interface Car {
  id: number; name: string; model: string; emoji: string; color: string; fuel: Fuel; economy: number; seats: number;
  driver_id: number | null; created_by: number | null;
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

export interface LiveLocation { user_id: number; lat: number; lng: number; accuracy: number | null; heading: number | null; speed: number | null; at: string }

export interface Leg { km: number; minutes: number }
export interface Route {
  /** [lat, lng] points along the roads, or straight lines when the routing service couldn't be reached. */
  line: [number, number][];
  legs: Leg[];
  km: number;
  minutes: number;
  straight: boolean;
}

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
}

export interface TripSummary { id: number; name: string; start_date: string | null; end_date: string | null; status: string; is_public: number; stops: number }
