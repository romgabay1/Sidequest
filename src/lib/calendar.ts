/**
 * "My day": the person's own calendar as missions. Single-player and device-only:
 * the calendar link, the events, what's done and the history all live in this browser.
 * A small server function only fetches the private feed and returns the next 7 days.
 */
import type { QuestType } from "./quest";
import { haversineMeters, searchPlaces, type LngLat } from "./geo";

export const FEED_URL = (import.meta.env.VITE_CALENDAR_FEED_URL as string | undefined) || "";

export type CalEvent = {
  key: string;
  uid: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  online: boolean;
  recurring: boolean;
  /** only sample events come with coordinates; real ones are looked up */
  lat?: number;
  lng?: number;
};

export type CalSettings = { url: string; demo: boolean; onlyWithPlace: boolean; skipOnline: boolean; skipAllDay: boolean };
export type PastMission = { key: string; title: string; start: string; place: string; type: QuestType; doneAt: string };

const K = { settings: "sq.cal.v1", cache: "sq.calCache.v1", done: "sq.calDone.v1", past: "sq.calPast.v1", geo: "sq.geo.v1" };

function read<T>(k: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or blocked: the screen still works for this visit */
  }
}

export const DEFAULTS: CalSettings = { url: "", demo: false, onlyWithPlace: true, skipOnline: true, skipAllDay: true };
export const loadSettings = (): CalSettings => ({ ...DEFAULTS, ...read<Partial<CalSettings>>(K.settings, {}) });
export const saveSettings = (s: CalSettings) => write(K.settings, s);

export type Cache = { fetchedAt: string; name: string; events: CalEvent[] };
export const loadCache = () => read<Cache | null>(K.cache, null);
export const saveCache = (c: Cache) => write(K.cache, c);

/** Disconnect: forget the link and every event; finished missions are removed too. */
export function forgetCalendar() {
  for (const k of Object.values(K)) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* fine */
    }
  }
}

/* ---------- fetching ---------- */

export class FeedError extends Error {}

export async function fetchFeed(url: string): Promise<Cache> {
  if (!FEED_URL) throw new FeedError("generic");
  let res: Response;
  try {
    res = await fetch(FEED_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, days: 7, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
  } catch {
    throw new FeedError("generic");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string; name?: string; events?: CalEvent[] };
  if (!res.ok || !Array.isArray(json.events)) throw new FeedError(json.error || "generic");
  return { fetchedAt: new Date().toISOString(), name: json.name ?? "", events: json.events };
}

/** A believable sample day around Tel Aviv, timed around now so some missions are past, one is live and some are ahead. */
export function sampleDay(titles: { title: string; location: string }[]): Cache {
  const spots: [number, number][] = [
    [32.0627, 34.7707], [32.0717, 34.7869], [32.0794, 34.7816], [32.0868, 34.7697],
    [32.0684, 34.8248], [32.0779, 34.7743], [32.1452, 34.8099],
  ];
  const now = new Date();
  now.setMinutes(Math.round(now.getMinutes() / 15) * 15, 0, 0);
  const plan = [-180, -60, 40, 150, 300, 24 * 60 + 60, 24 * 60 + 600]; // minutes from now
  const lengths = [45, 60, 30, 60, 120, 60, 150];
  const events = titles.slice(0, plan.length).map((x, i) => {
    const start = new Date(now.getTime() + plan[i] * 60e3);
    return {
      key: `sample-${i}|${start.toISOString()}`, uid: `sample-${i}`, title: x.title,
      start: start.toISOString(), end: new Date(start.getTime() + lengths[i] * 60e3).toISOString(),
      allDay: false, location: x.location, online: false, recurring: false, lat: spots[i][0], lng: spots[i][1],
    };
  });
  return { fetchedAt: new Date().toISOString(), name: "", events };
}

/* ---------- which events become missions ---------- */

export function missionsFrom(events: CalEvent[], s: CalSettings): CalEvent[] {
  return events.filter((e) => {
    if (s.skipAllDay && e.allDay) return false;
    if (s.skipOnline && e.online) return false;
    if (s.onlyWithPlace && (!e.location || e.online)) return false;
    return true;
  });
}

const KEYWORDS: [QuestType, RegExp][] = [
  ["coffee", /קפה|coffee|caf[eé]|espresso|אספרסו/i],
  ["dessert", /גלידה|קינוח|ice ?cream|dessert/i],
  ["dinner", /ארוחת|ארוחה|צהריים|בראנץ|מסעדה|dinner|lunch|breakfast|brunch|restaurant/i],
  ["date", /דייט|יום נישואין|date night|\bdate\b|anniversary/i],
  ["ride", /איסוף|לאסוף|הסעה|גן |בית ספר|שדה התעופה|נתב״ג|נתב"ג|רכבת|pick ?up|school|airport|train/i],
  ["groceries", /סופר|קניות|שוק|groceries|grocery|supermarket|shopping|market/i],
  ["walk", /הליכה|ריצה|אימון|חדר כושר|בריכה|יוגה|פילאטיס|run|walk|gym|workout|swim|yoga|pilates|training/i],
  ["flowers", /פרחים|יום הולדת|מתנה|flowers|birthday|gift/i],
  ["laundry", /כביסה|ניקוי יבש|laundry|dry clean/i],
  ["home", /תיקון|אינסטלטור|חשמלאי|הובלה|דירה|repair|plumber|electrician|moving|apartment/i],
];
export const typeFor = (title: string): QuestType => KEYWORDS.find(([, re]) => re.test(title))?.[0] ?? "errand";

/* ---------- places ---------- */

type GeoCache = Record<string, { lat: number; lng: number } | null>;
const ISRAEL: LngLat = { lng: 34.85, lat: 32.0 };

/** Look a place up once and remember it on this device (null = not found, don't ask again). */
export async function placeFor(location: string, near?: LngLat): Promise<{ lat: number; lng: number } | null> {
  const key = location.trim().toLowerCase();
  const cache = read<GeoCache>(K.geo, {});
  if (key in cache) return cache[key];
  try {
    const [hit] = await searchPlaces(location, near ?? ISRAEL);
    const v = hit ? { lat: hit.lat, lng: hit.lng } : null;
    write(K.geo, { ...read<GeoCache>(K.geo, {}), [key]: v });
    return v;
  } catch {
    return null; // offline: try again next time
  }
}

/** Rough travel time: walking under 1.2 km, city driving under 15 km, faster roads beyond. */
export function travel(me: LngLat, to: LngLat): { minutes: number; walk: boolean } {
  const m = haversineMeters(me, to) * 1.3; // streets aren't straight lines
  if (m < 1200) return { minutes: Math.max(2, Math.round(m / 75)), walk: true }; // 4.5 km/h
  const kmh = m < 15000 ? 25 : 55;
  return { minutes: Math.round((m / 1000 / kmh) * 60) + 5, walk: false }; // +5 to park
}

/* ---------- done, past missions, streak ---------- */

export const doneMap = () => read<Record<string, string>>(K.done, {});
export const pastMissions = () => read<PastMission[]>(K.past, []);

export function setDone(e: CalEvent, done: boolean) {
  const d = doneMap();
  if (done) d[e.key] = new Date().toISOString();
  else delete d[e.key];
  write(K.done, d);
  const past = pastMissions().filter((p) => p.key !== e.key);
  if (done) past.unshift({ key: e.key, title: e.title, start: e.start, place: e.location, type: typeFor(e.title), doneAt: d[e.key] });
  write(K.past, past.slice(0, 500));
}

const dayId = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Days in a row (ending today, or yesterday if nothing is done yet today) with at least one finished mission. */
export function streak(past: PastMission[], now = new Date()): number {
  const days = new Set(past.map((p) => dayId(new Date(p.start))));
  const d = new Date(now);
  if (!days.has(dayId(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayId(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export const sameDay = (a: Date, b: Date) => dayId(a) === dayId(b);
