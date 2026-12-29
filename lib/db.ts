import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

// During `next build`, many workers import this module at once and would compete for the same SQLite
// file, so the build phase gets an in-memory DB. Callers that need data at build time catch errors.
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

const dbPath = isBuildPhase
  ? ":memory:"
  : process.env.DATABASE_PATH || path.resolve(process.cwd(), "redline.db");

if (!isBuildPhase && dbPath !== ":memory:") {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

/**
 * Schema changes, in order. Each runs once; the count done is kept in PRAGMA user_version, so a new
 * change is a new entry at the end, never an edit to an old one.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    password TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    is_admin INTEGER NOT NULL DEFAULT 0,
    -- An admin can switch an account off without deleting what it added.
    disabled INTEGER NOT NULL DEFAULT 0,
    token_version INTEGER NOT NULL DEFAULT 0,
    amethyst_id TEXT,
    role_at INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX users_amethyst_id ON users(amethyst_id) WHERE amethyst_id IS NOT NULL;

  CREATE TABLE site_config (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');

  -- One trip is 'current' at a time; the others are 'past' (or 'draft' while being set up).
  CREATE TABLE trips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    start_date TEXT,                      -- YYYY-MM-DD
    end_date TEXT,
    status TEXT NOT NULL DEFAULT 'current',
    is_public INTEGER NOT NULL DEFAULT 1,
    timeline_on INTEGER NOT NULL DEFAULT 1,
    currency TEXT NOT NULL DEFAULT 'CAD',      -- always USD now (migration 3)
    fuel_price REAL NOT NULL DEFAULT 1.55,     -- per litre
    diesel_price REAL NOT NULL DEFAULT 1.75,
    kwh_price REAL NOT NULL DEFAULT 0.20,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Who's on a trip. Planners change the route, timeline and bookings; members change their own things.
  CREATE TABLE trip_members (
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member',  -- planner | member
    car_id INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    sharing_location INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (trip_id, user_id)
  );

  CREATE TABLE stops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'stop',    -- start | campsite | hotel | food | sight | fuel | activity | stop | end
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    day TEXT,                             -- YYYY-MM-DD, for the timeline
    arrive_time TEXT NOT NULL DEFAULT '', -- HH:MM
    depart_time TEXT NOT NULL DEFAULT '',
    nights INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_stops_trip ON stops(trip_id, position);

  -- Things on the timeline that aren't places: "Leave at 7", "Pick up Sam".
  CREATE TABLE events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    time TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    stop_id INTEGER REFERENCES stops(id) ON DELETE SET NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    emoji TEXT NOT NULL DEFAULT '🚗',
    color TEXT NOT NULL DEFAULT '#a855f7',
    fuel TEXT NOT NULL DEFAULT 'gas',     -- gas | diesel | electric
    economy REAL NOT NULL DEFAULT 9,      -- L/100 km, or kWh/100 km for electric
    seats INTEGER NOT NULL DEFAULT 5,
    driver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE costs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    amount REAL NOT NULL,
    category TEXT NOT NULL DEFAULT 'other', -- gas | camping | food | activity | supplies | lodging | other
    paid_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    day TEXT,
    stop_id INTEGER REFERENCES stops(id) ON DELETE SET NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- Who shares a cost, equally. No rows means everyone on the trip.
  CREATE TABLE cost_shares (
    cost_id INTEGER NOT NULL REFERENCES costs(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (cost_id, user_id)
  );

  CREATE TABLE lists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    -- Set: only that person sees it (their own packing list). Null: everyone's.
    owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE TABLE list_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    done_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE ideas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'sight',
    lat REAL,
    lng REAL,
    address TEXT NOT NULL DEFAULT '',
    stop_id INTEGER REFERENCES stops(id) ON DELETE SET NULL, -- set once it's been put on the route
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE idea_votes (
    idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (idea_id, user_id)
  );

  CREATE TABLE bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'campsite', -- campsite | hotel | activity | ferry | rental | other
    title TEXT NOT NULL,
    stop_id INTEGER REFERENCES stops(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'todo',  -- todo | booked | paid | cancelled
    confirmation TEXT NOT NULL DEFAULT '',
    check_in TEXT,                        -- YYYY-MM-DD
    check_out TEXT,
    site TEXT NOT NULL DEFAULT '',        -- site / room number
    hookups TEXT NOT NULL DEFAULT '',     -- campsites: "30 amp, water" etc.
    people INTEGER,
    vehicles INTEGER,
    cost REAL,
    url TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- The newest position of each person sharing their location. Members only; never public.
  CREATE TABLE locations (
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    accuracy REAL,
    heading REAL,
    speed REAL,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (trip_id, user_id)
  );

  -- Driving routes from OSRM, by the stops' coordinates, so they're fetched once.
  CREATE TABLE route_cache (
    key TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE sign_ins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    ip TEXT,
    device TEXT,
    ok INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX idx_sign_ins_user ON sign_ins(user_id, at);
  `,
  // 2: phone notifications, and a private calendar link per trip.
  `
  CREATE TABLE push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_push_user ON push_subscriptions(user_id);
  -- Which notifications each person wants: plan changes, reminders, on-the-trip alerts.
  ALTER TABLE users ADD COLUMN notify_plan INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE users ADD COLUMN notify_reminders INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE users ADD COLUMN notify_trip INTEGER NOT NULL DEFAULT 1;
  -- Reminders and arrivals already sent, so each goes out once.
  CREATE TABLE notices_sent (
    key TEXT PRIMARY KEY,
    at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  ALTER TABLE trips ADD COLUMN calendar_token TEXT NOT NULL DEFAULT '';
  `,
  // 3: everything in US dollars. Trips still on the old Canadian default prices get US ones
  // (prices stay stored per litre: $3.29/gal gas, $3.79/gal diesel, $0.17/kWh).
  `
  UPDATE trips SET fuel_price = 0.8691, diesel_price = 1.0012, kwh_price = 0.17
    WHERE fuel_price = 1.55 AND diesel_price = 1.75 AND kwh_price = 0.2;
  UPDATE trips SET currency = 'USD';
  `,
  // 4: gas range (tank size), the convoy and the leaderboard (when each car reached each stop), photos per stop,
  // and switches to turn those extras off per trip.
  `
  ALTER TABLE cars ADD COLUMN tank REAL NOT NULL DEFAULT 0;          -- litres (kWh for electric); 0 = not set
  ALTER TABLE trips ADD COLUMN features_off TEXT NOT NULL DEFAULT '';  -- comma list: range, convoy, photos, board
  CREATE TABLE stop_arrivals (
    stop_id INTEGER NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    at TEXT NOT NULL,
    PRIMARY KEY (stop_id, car_id)
  );
  CREATE INDEX idx_arrivals_trip ON stop_arrivals(trip_id);
  CREATE TABLE photos (
    id INTEGER PRIMARY KEY,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    stop_id INTEGER REFERENCES stops(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    file TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_photos_trip ON photos(trip_id, stop_id);
  `,
  // 5: the group's Spotify Jam, and each car's top speed for the leaderboard.
  `
  ALTER TABLE trips ADD COLUMN jam_url TEXT NOT NULL DEFAULT '';
  ALTER TABLE trips ADD COLUMN jam_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
  ALTER TABLE trips ADD COLUMN jam_at TEXT;
  ALTER TABLE cars ADD COLUMN top_speed REAL NOT NULL DEFAULT 0;     -- metres per second, from live location
  ALTER TABLE cars ADD COLUMN top_speed_at TEXT;
  -- The secret in each person's OwnTracks link, and when the app last got through.
  ALTER TABLE users ADD COLUMN tracker_key TEXT;
  ALTER TABLE users ADD COLUMN tracker_at TEXT;
  CREATE UNIQUE INDEX idx_users_tracker ON users(tracker_key);
  -- Electric cars are gone: any there are become 25 MPG gas cars with no tank size, for their owner to fix.
  UPDATE cars SET fuel = 'gas', economy = 9.41, tank = 0 WHERE fuel = 'electric';
  `,
  // 6: whose car it is (apart from who's driving), and drawn cars in any color instead of an emoji.
  `
  ALTER TABLE cars ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
  ALTER TABLE cars ADD COLUMN icon TEXT NOT NULL DEFAULT 'sedan';
  ALTER TABLE cars ADD COLUMN rims TEXT NOT NULL DEFAULT '#c7ccd6';
  UPDATE cars SET owner_id = COALESCE(created_by, driver_id);
  UPDATE cars SET icon = CASE
    WHEN emoji LIKE '🚙%' THEN 'suv' WHEN emoji LIKE '🛻%' THEN 'pickup' WHEN emoji LIKE '🚐%' THEN 'van'
    WHEN emoji LIKE '🚌%' THEN 'rv' WHEN emoji LIKE '🚚%' THEN 'truck' WHEN emoji LIKE '🏎%' THEN 'corvette'
    WHEN emoji LIKE '🏍%' THEN 'motorcycle' WHEN emoji LIKE '🚜%' THEN 'jeep' ELSE 'sedan' END;
  `,
  // 7: the Activities page. Empty: goes by the kind of stop; 1 or 0: a planner put it there or took it off.
  `
  ALTER TABLE stops ADD COLUMN fun INTEGER;
  `,
  // 8: each admin's key for planning in Claude's own app. Only its hash is kept.
  `
  CREATE TABLE claude_keys (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    hash TEXT UNIQUE NOT NULL,
    hint TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    used_at TEXT
  );
  `,
  // 9: what Claude remembers about each trip, such as "12 people might come, plus 2 kids". Admins only.
  `
  CREATE TABLE facts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_facts_trip ON facts(trip_id);
  `,
  // Accounts people made themselves on the sign-up page. Their names were picked by whoever signed up, so Amethyst
  // doesn't link them by name alone. For the ones already here there's no telling, so all unlinked ones count.
  `
  ALTER TABLE users ADD COLUMN self_signup INTEGER NOT NULL DEFAULT 0;
  UPDATE users SET self_signup = 1 WHERE amethyst_id IS NULL AND is_admin = 0;
  `,
];

/** Opens the database and brings its tables up to date. */
function open(): Database.Database {
  const db = new Database(dbPath);
  db.pragma("busy_timeout = 5000");
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  const done = db.pragma("user_version", { simple: true }) as number;
  for (let i = done; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i]);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
  return db;
}

const g = globalThis as unknown as { __redlineDb?: Database.Database };

/**
 * Opened on first use and shared by every part of the server, so a restore can close it and swap the file.
 * The next query opens it again.
 */
const db = new Proxy({} as Database.Database, {
  get(_target, prop) {
    const real = g.__redlineDb ?? (g.__redlineDb = open());
    const value = Reflect.get(real, prop);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export const DB_PATH = dbPath;

/** Closes the database so a restore can swap the file. */
export function closeDb() {
  g.__redlineDb?.close();
  g.__redlineDb = undefined;
}

export function getSiteConfig(): Record<string, string> {
  const rows = db.prepare("SELECT key, value FROM site_config").all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export function setSiteConfigKey(key: string, value: string) {
  db.prepare("INSERT OR REPLACE INTO site_config (key, value) VALUES (?, ?)").run(key, value);
}

export function userCount(): number {
  const row = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  return row.c;
}

export function adminCount(): number {
  const row = db.prepare("SELECT COUNT(*) as c FROM users WHERE is_admin = 1 AND disabled = 0").get() as { c: number };
  return row.c;
}

export default db;
