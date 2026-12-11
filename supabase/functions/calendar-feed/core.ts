/**
 * Calendar feed reader for Side Quest "My day".
 *
 * Takes a private iCal link (POST body, never a query string), fetches it from an allowlisted
 * calendar host, and returns only the events in the next few days. Nothing is stored or logged:
 * the link and the calendar pass through memory and are gone when the request ends.
 *
 * Platform-neutral: the iCal parser is passed in, so the same code runs as a Supabase Edge
 * Function (Deno), a Cloudflare Worker, or in Node tests.
 */

// deno-lint-ignore-file no-explicit-any
type ICALModule = any;

export type FeedEvent = {
  key: string;
  uid: string;
  title: string;
  start: string; // ISO, UTC
  end: string;
  allDay: boolean;
  location: string;
  online: boolean;
  recurring: boolean;
};
export type FeedResult = { name: string; tz: string; from: string; to: string; events: FeedEvent[] };

const HOSTS = [
  /^calendar\.google\.com$/,
  /^p\d+-caldav\.icloud\.com$/,
  /^caldav\.icloud\.com$/,
  /^outlook\.(live|office365|office)\.com$/,
];
const MAX_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_OCCURRENCES_SCANNED = 60_000;

/** webcal:// → https://; https only; known calendar hosts only; no credentials or custom ports. */
export function normalizeUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  let s = raw.trim().replace(/^webcals?:\/\//i, "https://");
  if (!/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
    if (!HOSTS.some((h) => h.test(u.hostname.toLowerCase()))) return null;
    return u;
  } catch {
    return null;
  }
}

/* ---------- time zones ---------- */

const WINDOWS_TZ: Record<string, string> = {
  "Israel Standard Time": "Asia/Jerusalem",
  "Jerusalem Standard Time": "Asia/Jerusalem",
  "UTC": "UTC",
  "GMT Standard Time": "Europe/London",
  "W. Europe Standard Time": "Europe/Berlin",
  "Romance Standard Time": "Europe/Paris",
  "Central Europe Standard Time": "Europe/Budapest",
  "E. Europe Standard Time": "Europe/Chisinau",
  "FLE Standard Time": "Europe/Kiev",
  "GTB Standard Time": "Europe/Bucharest",
  "Russian Standard Time": "Europe/Moscow",
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles",
};

export function isTz(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function tzOffsetMs(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - utcMs;
}

type Wall = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/** Wall-clock time in an IANA zone → UTC ms (correct across summer-time switches). */
export function wallToUtc(w: Wall, tz: string): number {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  const off1 = tzOffsetMs(guess, tz);
  let utc = guess - off1;
  const off2 = tzOffsetMs(utc, tz);
  if (off2 !== off1) utc = guess - off2;
  return utc;
}

export function startOfDayUtc(ms: number, tz: string): number {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  const [y, m, d] = p.split("-").map(Number);
  return wallToUtc({ year: y, month: m, day: d, hour: 0, minute: 0, second: 0 }, tz);
}

/** An ICAL.Time → UTC ms, using the property's TZID when it is a real zone name. */
function timeToMs(ICAL: ICALModule, t: any, tzid: string | null, userTz: string): number {
  const wall: Wall = { year: t.year, month: t.month, day: t.day, hour: t.isDate ? 0 : t.hour, minute: t.isDate ? 0 : t.minute, second: t.isDate ? 0 : t.second };
  if (t.isDate) return wallToUtc(wall, userTz); // all-day: midnight where the user is
  if (t.zone === ICAL.Timezone.utcTimezone || tzid === "UTC" || tzid === "Z") return t.toUnixTime() * 1000;
  if (tzid) {
    const iana = isTz(tzid) ? tzid : WINDOWS_TZ[tzid];
    if (iana) return wallToUtc(wall, iana);
    if (ICAL.TimezoneService.has(tzid)) return t.toUnixTime() * 1000; // custom zone defined in the feed
  }
  return wallToUtc(wall, userTz); // floating time: the user's zone
}

const tzidOf = (comp: any, prop: "dtstart" | "dtend" | "recurrence-id"): string | null =>
  comp.getFirstProperty(prop)?.getParameter("tzid") ?? null;

const ONLINE = /(zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com|skype\.com|microsoft teams|teams meeting|zoom meeting|google meet|online meeting)/i;

/* ---------- parsing ---------- */

export function parseFeed(ICAL: ICALModule, text: string, fromMs: number, toMs: number, userTz: string): FeedResult {
  const root = new ICAL.Component(ICAL.parse(text));
  if (root.name !== "vcalendar") throw new Error("not_calendar");
  for (const vtz of root.getAllSubcomponents("vtimezone")) {
    const id = vtz.getFirstPropertyValue("tzid");
    if (id && !ICAL.TimezoneService.has(id)) ICAL.TimezoneService.register(vtz);
  }

  const masters = new Map<string, any>();
  const loose: any[] = [];
  const exceptions: any[] = [];
  for (const v of root.getAllSubcomponents("vevent")) {
    const ev = new ICAL.Event(v);
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else if (ev.uid && !masters.has(ev.uid)) masters.set(ev.uid, ev);
    else loose.push(ev);
  }
  for (const ex of exceptions) {
    const m = masters.get(ex.uid);
    if (m) m.relateException(ex);
    else loose.push(ex);
  }

  const out: FeedEvent[] = [];
  const cancelled = (comp: any) => String(comp.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED";

  const push = (item: any, startT: any, endT: any, recurring: boolean, uid: string) => {
    const comp = item.component;
    if (cancelled(comp)) return;
    const start = timeToMs(ICAL, startT, tzidOf(comp, "dtstart"), userTz);
    let end = endT ? timeToMs(ICAL, endT, tzidOf(comp, "dtend") ?? tzidOf(comp, "dtstart"), userTz) : start;
    if (startT.isDate && end <= start) end = start + 86_400_000;
    if (end < start) end = start;
    if (end <= fromMs || start >= toMs) return;
    const location = String(item.location ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
    const desc = String(comp.getFirstPropertyValue("description") ?? "");
    out.push({
      key: `${uid}|${new Date(start).toISOString()}`,
      uid,
      title: String(item.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      allDay: !!startT.isDate,
      location,
      online: ONLINE.test(location) || /^https?:\/\//i.test(location) || (!location && ONLINE.test(desc)),
      recurring,
    });
  };

  for (const ev of [...masters.values(), ...loose]) {
    if (cancelled(ev.component)) continue;
    if (!ev.isRecurring()) {
      push(ev, ev.startDate, ev.endDate, false, ev.uid);
      continue;
    }
    const it = ev.iterator();
    let next;
    let scanned = 0;
    while ((next = it.next())) {
      if (++scanned > MAX_OCCURRENCES_SCANNED) break;
      const startMs = timeToMs(ICAL, next, tzidOf(ev.component, "dtstart"), userTz);
      if (startMs >= toMs) break;
      // skip quickly through the past; anything that could still overlap the window gets details
      if (startMs < fromMs - 14 * 86_400_000) continue;
      const d = ev.getOccurrenceDetails(next);
      push(d.item, d.startDate, d.endDate, true, ev.uid);
    }
  }

  out.sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
  return {
    name: String(root.getFirstPropertyValue("x-wr-calname") ?? "").slice(0, 120),
    tz: userTz,
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
    events: out.slice(0, 400),
  };
}

/* ---------- HTTP ---------- */

async function readLimited(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return await res.text();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("too_big");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder("utf-8").decode(all);
}

export function makeHandler(ICAL: ICALModule, opts: { origins: string[]; fetcher?: typeof fetch; now?: () => number }) {
  const doFetch = opts.fetcher ?? fetch;
  const now = opts.now ?? Date.now;

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get("origin") ?? "";
    const okOrigin = opts.origins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
    const headers: Record<string, string> = {
      "Access-Control-Allow-Origin": okOrigin ? origin : opts.origins[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    };
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return reply({ error: "method" }, 405);
    if (!okOrigin) return reply({ error: "origin" }, 403);

    let body: any;
    try {
      body = await req.json();
    } catch {
      return reply({ error: "bad_request" }, 400);
    }
    const url = normalizeUrl(body?.url);
    if (!url) return reply({ error: "not_allowed" }, 400);
    const tz = isTz(body?.tz) ? body.tz : "Asia/Jerusalem";
    const days = Math.min(14, Math.max(1, Math.round(Number(body?.days) || 7)));
    const from = startOfDayUtc(now(), tz);
    const to = from + days * 86_400_000;

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await doFetch(url.toString(), {
        headers: { accept: "text/calendar, text/plain;q=0.9, */*;q=0.1", "user-agent": "SideQuest-calendar/1.0" },
        redirect: "follow",
        signal: ctl.signal,
      });
      if (res.url && !normalizeUrl(res.url)) return reply({ error: "not_allowed" }, 400);
      if (res.status === 401 || res.status === 403 || res.status === 404) return reply({ error: "not_found" }, 404);
      if (!res.ok) return reply({ error: "fetch_failed" }, 502);
      const text = await readLimited(res);
      if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 4000))) return reply({ error: "not_calendar" }, 422);
      return reply(parseFeed(ICAL, text, from, to, tz));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg === "too_big") return reply({ error: "too_big" }, 413);
      if (msg === "not_calendar") return reply({ error: "not_calendar" }, 422);
      return reply({ error: ctl.signal.aborted ? "timeout" : "fetch_failed" }, 502);
    } finally {
      clearTimeout(timer);
    }
  };
}
