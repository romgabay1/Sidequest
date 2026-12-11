import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import { CalendarDays, Check, MapPin, Navigation, RefreshCw, Settings2, Trophy, Undo2, Video, X } from "lucide-react";
import { GameMap, MapMarker } from "../map/GameMap";
import { PlayerBlip, QuestPin } from "../components/QuestCard";
import { Banner } from "../components/Banner";
import { HeartSolid, TypeIcon } from "../components/icons";
import { LangToggle, useLang, type Strings } from "../i18n";
import type { CalProvider } from "../i18n/strings";
import { sfx } from "../lib/sfx";
import { useEscape } from "../lib/useEscape";
import { DEFAULT_CENTER, navLinks, type LngLat } from "../lib/geo";
import {
  FEED_URL, FeedError, doneMap, fetchFeed, forgetCalendar, loadCache, loadSettings, missionsFrom, pastMissions, placeFor,
  sameDay, sampleDay, saveCache, saveSettings, setDone, streak, travel, typeFor, type Cache, type CalEvent, type CalSettings,
} from "../lib/calendar";

const REFRESH_MS = 10 * 60e3;
const pad = (n: number) => String(n).padStart(2, "0");
const clock = (sec: number) => `${Math.floor(sec / 3600)}:${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`;

export function MyDay() {
  const { t } = useLang();
  const [settings, setSettings] = useState<CalSettings>(loadSettings);
  const [cache, setCache] = useState<Cache | null>(() => (loadSettings().demo ? sampleDay(t.day.sample) : loadCache()));
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"missions" | "past">("missions");
  const [dayIdx, setDayIdx] = useState(0);
  const [places, setPlaces] = useState<Record<string, { lat: number; lng: number } | null>>({});
  const [me, setMe] = useState<(LngLat & { heading: number | null }) | null>(null);
  const [done, setDoneState] = useState(doneMap);
  const [banner, setBanner] = useState<null | { kind: "next" | "done"; title: string; sub?: string; kicker: string }>(null);
  const [sheet, setSheet] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [selected, setSelected] = useState<string | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const nextShown = useRef(false);
  const connected = settings.demo || !!settings.url;
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(t.locale, { hour: "2-digit", minute: "2-digit" });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  /* refresh the feed on open, every 10 minutes, and when the app comes back to the front */
  const refresh = useCallback(async () => {
    const s = loadSettings();
    if (s.demo || !s.url) return;
    setLoading(true);
    setErr("");
    try {
      const c = await fetchFeed(s.url);
      saveCache(c);
      setCache(c);
    } catch (e) {
      setErr(t.day.errors[e instanceof FeedError ? e.message : "generic"] ?? t.day.errors.generic);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!connected) return;
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    const onShow = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [connected, refresh]);

  /* sample titles follow the language */
  useEffect(() => {
    if (settings.demo) setCache(sampleDay(t.day.sample));
  }, [t, settings.demo]);

  /* where the person is: for leave-by times and the arrow on the map */
  useEffect(() => {
    if (!connected || !("geolocation" in navigator)) return;
    const w = navigator.geolocation.watchPosition(
      (p) => setMe({ lng: p.coords.longitude, lat: p.coords.latitude, heading: p.coords.heading }),
      () => {},
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(w);
  }, [connected]);

  const missions = useMemo(() => missionsFrom(cache?.events ?? [], settings), [cache, settings]);

  /* look places up one by one (cached on the device) */
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const m of missions) {
        if (!alive) return;
        if (m.lat !== undefined && m.lng !== undefined) {
          setPlaces((p) => (m.key in p ? p : { ...p, [m.key]: { lat: m.lat!, lng: m.lng! } }));
          continue;
        }
        if (!m.location || m.online) continue;
        const hit = await placeFor(m.location, me ?? undefined);
        if (alive) setPlaces((p) => ({ ...p, [m.key]: hit }));
      }
    })();
    return () => {
      alive = false;
    };
    // places don't need to be looked up again when the person moves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missions]);

  const days = useMemo(() => {
    const base = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      const label = i === 0 ? t.day.today : i === 1 ? t.day.tomorrow : d.toLocaleDateString(t.locale, { weekday: "short", day: "numeric", month: "numeric" });
      // an event belongs to the day it starts; one that began yesterday shows today only while it's still on
      const items = missions.filter((m) => sameDay(new Date(m.start), d) || (i === 0 && new Date(m.start) < d && Date.parse(m.end) > Date.now()));
      return { d, label, items };
    });
  }, [missions, t]);
  const shown = days[dayIdx]?.items ?? [];
  const todays = days[0]?.items ?? [];
  const doneToday = todays.filter((m) => done[m.key]).length;
  const past = useMemo(() => pastMissions(), [done]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = streak(past);

  /* next mission banner, once per visit */
  useEffect(() => {
    if (nextShown.current || !connected) return;
    const next = todays.find((m) => !done[m.key] && Date.parse(m.start) > Date.now() && Date.parse(m.start) - Date.now() < 90 * 60e3);
    if (!next) return;
    nextShown.current = true;
    const sec = Math.round((Date.parse(next.start) - Date.now()) / 1000);
    setBanner({ kind: "next", kicker: t.day.next, title: next.title, sub: `${t.day.inTime(clock(sec))} · ${fmtTime(next.start)}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todays, connected]);

  /* keep the selected day's pins (and the person) in view */
  const frame = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts = shown.map((m) => places[m.key]).filter((p): p is { lat: number; lng: number } => !!p);
    if (me) pts.push({ lat: me.lat, lng: me.lng });
    if (!pts.length) return;
    if (pts.length === 1) return map.easeTo({ center: [pts[0].lng, pts[0].lat], zoom: 14.5, duration: 600 });
    const lngs = pts.map((p) => p.lng), lats = pts.map((p) => p.lat);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 70, maxZoom: 15, duration: 600 });
  }, [shown, places, me]);
  const placedCount = shown.filter((m) => places[m.key]).length;
  useEffect(() => {
    frame();
    // reframe when the day changes or new pins arrive, not on every location tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayIdx, placedCount]);

  function toggleDone(m: CalEvent) {
    const next = !done[m.key];
    setDone(m, next);
    setDoneState(doneMap());
    if (next) {
      sfx("complete");
      const total = todays.length, count = todays.filter((x) => x.key === m.key || done[x.key]).length;
      setBanner({ kind: "done", kicker: t.v.bannerDone, title: sameDay(new Date(m.start), new Date()) ? t.day.score(count, total) : m.title });
    }
  }

  function update(s: CalSettings) {
    setSettings(s);
    saveSettings(s);
  }

  function select(m: CalEvent) {
    setSelected(m.key);
    const p = places[m.key];
    if (p) mapRef.current?.flyTo({ center: [p.lng, p.lat], zoom: 15.5, duration: 700 });
  }

  if (!connected)
    return (
      <Connect
        onConnected={(s, c) => {
          update(s);
          setCache(c);
          sfx("accept");
        }}
      />
    );

  return (
    <div className="day">
      <header className="day-top">
        <a className="hud-brand" href={location.pathname}>
          <HeartSolid size={14} /> Side Quest
        </a>
        <div className="top-actions">
          <LangToggle />
          <button className="top-btn" onClick={() => setSheet(true)} aria-label={t.day.settings}>
            <Settings2 size={18} />
          </button>
        </div>
      </header>

      <section className="day-panel">
        <h1 className="panel-title day-title">{t.day.title}</h1>
        <p className="day-score">
          <Trophy size={18} aria-hidden /> {t.day.score(doneToday, todays.length)}
          {run > 0 && <span className="day-streak">· {t.day.streak(run)}</span>}
          {settings.demo && <span className="day-demo">{t.day.demoTag}</span>}
        </p>
        {err && <p className="form-err">{err}</p>}

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "missions"} className={`tab ${tab === "missions" ? "on" : ""}`} onClick={() => setTab("missions")}>
            {t.day.missionsTab}
          </button>
          <button role="tab" aria-selected={tab === "past"} className={`tab ${tab === "past" ? "on" : ""}`} onClick={() => setTab("past")}>
            {t.day.pastTab}
            {past.length > 0 && <span className="tab-n">{past.length}</span>}
          </button>
        </div>

        {tab === "missions" ? (
          <>
            <div className="day-chips scroll" role="tablist">
              {days.map((d, i) => (
                <button key={i} role="tab" aria-selected={dayIdx === i} className={`chip day-chip ${dayIdx === i ? "on" : ""}`} onClick={() => setDayIdx(i)}>
                  {d.label}
                  {d.items.length > 0 && <span className="tab-n">{d.items.length}</span>}
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <div className="empty">
                <p>{t.day.empty}</p>
                {settings.onlyWithPlace && <p className="hint">{t.day.emptyHint}</p>}
              </div>
            ) : (
              <ul className="dm-list">
                {shown.map((m) => (
                  <MissionCard
                    key={m.key}
                    m={m}
                    t={t}
                    now={now}
                    done={!!done[m.key]}
                    place={places[m.key]}
                    me={me}
                    selected={selected === m.key}
                    fmtTime={fmtTime}
                    onSelect={() => select(m)}
                    onDone={() => toggleDone(m)}
                  />
                ))}
              </ul>
            )}
          </>
        ) : (
          <PastList t={t} />
        )}
      </section>

      <GameMap className="day-map" center={DEFAULT_CENTER} zoom={13} cooperative onMap={(m) => { mapRef.current = m; requestAnimationFrame(frame); }}>
        {(map) => (
          <>
            {tab === "missions" &&
              shown.map((m) => {
                const p = places[m.key];
                return p ? (
                  <MapMarker key={m.key} map={map} at={p} label={m.title}>
                    <div className={`dm-pin ${done[m.key] ? "is-done" : ""} ${selected === m.key ? "is-sel" : ""}`} onClick={() => setSelected(m.key)}>
                      <QuestPin type={typeFor(m.title)} pulse={!done[m.key] && Date.parse(m.end) > now} distance={fmtTime(m.start)} />
                    </div>
                  </MapMarker>
                ) : null;
              })}
            {me && (
              <MapMarker map={map} at={me} anchor="center" label={t.v.you}>
                <PlayerBlip heading={me.heading} label={t.v.you} />
              </MapMarker>
            )}
          </>
        )}
      </GameMap>

      {banner && (
        <Banner
          kicker={banner.kicker}
          title={banner.title}
          sub={banner.sub}
          tone={banner.kind === "done" ? "done" : "start"}
          dir={banner.kind === "done" ? t.dir : "auto"}
          hold={banner.kind === "next"}
          hint={banner.kind === "next" ? t.v.tapToStart : undefined}
          onDone={() => {
            if (banner.kind === "next") sfx("start");
            setBanner(null);
          }}
        />
      )}

      {sheet && (
        <SettingsSheet
          t={t}
          s={settings}
          loading={loading}
          fetchedAt={cache?.fetchedAt}
          fmtTime={fmtTime}
          onChange={update}
          onRefresh={refresh}
          onDisconnect={() => {
            forgetCalendar();
            setSettings(loadSettings());
            setCache(null);
            setDoneState({});
            setPlaces({});
            setSheet(false);
          }}
          onClose={() => setSheet(false)}
        />
      )}
    </div>
  );
}

function MissionCard({
  m, t, now, done, place, me, selected, fmtTime, onSelect, onDone,
}: {
  m: CalEvent; t: Strings; now: number; done: boolean; place?: { lat: number; lng: number } | null; me: LngLat | null;
  selected: boolean; fmtTime: (iso: string) => string; onSelect: () => void; onDone: () => void;
}) {
  const start = Date.parse(m.start), end = Date.parse(m.end);
  const live = now >= start && now < end;
  const over = now >= end;
  const soon = !over && !live && start - now < 24 * 3600e3;
  const trip = place && me ? travel(me, place) : null;
  const leaveAt = trip ? start - trip.minutes * 60e3 : null;
  const late = leaveAt !== null && !live && !over && now > leaveAt;
  const nav = place ? navLinks(place).waze : m.location ? `https://waze.com/ul?q=${encodeURIComponent(m.location)}&navigate=yes` : null;

  return (
    <li className={`dm-card ${done ? "is-done" : ""} ${selected ? "is-sel" : ""} ${over && !done ? "is-over" : ""}`} onClick={onSelect}>
      <div className="dm-row">
        <span className="dm-time" dir="ltr">
          {m.allDay ? "—" : `${fmtTime(m.start)}–${fmtTime(m.end)}`}
        </span>
        <span className={`dm-when ${live ? "is-live" : ""}`}>
          {done ? (
            <>
              <Check size={14} aria-hidden /> {t.day.doneLabel}
            </>
          ) : live ? (
            t.day.now
          ) : over ? (
            t.day.ended
          ) : soon ? (
            <>
              {t.day.inTime("")}
              <bdi dir="ltr" className="dm-clock">{clock(Math.round((start - now) / 1000))}</bdi>
            </>
          ) : null}
        </span>
      </div>
      <div className="dm-head">
        <span className="dm-icon">
          <TypeIcon type={typeFor(m.title)} size={20} />
        </span>
        <h3 className="dm-title" dir="auto">
          {m.title || "—"}
        </h3>
      </div>
      <p className="dm-place">
        {m.online ? <Video size={15} aria-hidden /> : <MapPin size={15} aria-hidden />}
        <span dir="auto">{m.online ? t.day.online : m.location || t.day.noPlace}</span>
        {place === null && m.location && !m.online && <small>· {t.day.placeNotFound}</small>}
      </p>
      {trip && !done && !over && !live && (
        <p className={`dm-leave ${late ? "is-late" : ""}`}>
          <CalendarDays size={15} aria-hidden /> {late ? t.day.leaveNow : t.day.leaveBy(fmtTime(new Date(leaveAt!).toISOString()))} · {t.day.travel(trip.minutes, trip.walk)}
        </p>
      )}
      <div className="dm-actions" onClick={(e) => e.stopPropagation()}>
        {nav && !done && (
          <a className="btn btn-ghost dm-nav" href={nav} target="_blank" rel="noreferrer">
            <Navigation size={16} /> {t.v.maps.waze}
          </a>
        )}
        <button className={`btn ${done ? "btn-ghost" : "btn-pink"}`} onClick={onDone}>
          {done ? (
            <>
              <Undo2 size={16} /> {t.day.undo}
            </>
          ) : (
            <>
              <Check size={18} /> {t.day.done}
            </>
          )}
        </button>
      </div>
    </li>
  );
}

function PastList({ t }: { t: Strings }) {
  const list = pastMissions();
  if (!list.length) return <p className="empty">{t.day.pastEmpty}</p>;
  const groups = new Map<string, typeof list>();
  for (const p of list) {
    const label = new Date(p.start).toLocaleDateString(t.locale, { weekday: "long", day: "numeric", month: "numeric" });
    groups.set(label, [...(groups.get(label) ?? []), p]);
  }
  return (
    <div className="dm-past">
      <p className="past-count">
        <Trophy size={18} aria-hidden /> {t.q.pastCount(list.length)}
      </p>
      {[...groups].map(([label, items]) => (
        <section key={label}>
          <h4 className="dm-past-day">{label}</h4>
          <ul className="sent-list">
            {items.map((p) => (
              <li key={p.key} className="is-done">
                <span className="sent-icon">
                  <TypeIcon type={p.type} size={18} />
                </span>
                <div className="sent-main">
                  <b>
                    <bdi>{p.title}</bdi>
                  </b>
                  <span>
                    <bdi>{p.place}</bdi>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Connect({ onConnected }: { onConnected: (s: CalSettings, c: Cache) => void }) {
  const { t } = useLang();
  const [provider, setProvider] = useState<CalProvider>(/iPhone|iPad|Mac/.test(navigator.userAgent) ? "icloud" : "google");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function connect() {
    setErr("");
    setBusy(true);
    try {
      const c = await fetchFeed(url.trim());
      saveCache(c);
      onConnected({ ...loadSettings(), url: url.trim(), demo: false }, c);
    } catch (e) {
      setErr(t.day.errors[e instanceof FeedError ? e.message : "generic"] ?? t.day.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="day day-connect">
      <header className="day-top">
        <a className="hud-brand" href={location.pathname}>
          <HeartSolid size={14} /> Side Quest
        </a>
        <LangToggle />
      </header>
      <main className="connect-body">
        <p className="eyebrow">{t.day.title}</p>
        <h1 className="panel-title">{t.day.connectTitle}</h1>
        <p className="panel-sub">{t.day.connectSub}</p>

        <div className="tabs" role="tablist">
          {(Object.keys(t.day.providers) as CalProvider[]).map((k) => (
            <button key={k} role="tab" aria-selected={provider === k} className={`tab ${provider === k ? "on" : ""}`} onClick={() => setProvider(k)}>
              {t.day.providers[k]}
            </button>
          ))}
        </div>
        <ol className="connect-steps">
          {t.day.steps[provider].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>

        <input className="link-input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t.day.linkPh} aria-label={t.day.linkPh} dir="ltr" inputMode="url" autoComplete="off" spellCheck={false} disabled={!FEED_URL} />
        {err && <p className="form-err">{err}</p>}
        {!FEED_URL && <p className="hint">{t.day.notReady}</p>}
        <button className="btn btn-pink btn-big" onClick={connect} disabled={busy || !url.trim() || !FEED_URL}>
          {busy ? t.day.connecting : t.day.connect}
        </button>
        <p className="connect-privacy">{t.day.privacy}</p>
        <button
          className="btn btn-outline connect-demo"
          onClick={() => {
            const s = { ...loadSettings(), demo: true, url: "" };
            onConnected(s, sampleDay(t.day.sample));
          }}
        >
          {t.day.demo}
        </button>
      </main>
    </div>
  );
}

function SettingsSheet({
  t, s, loading, fetchedAt, fmtTime, onChange, onRefresh, onDisconnect, onClose,
}: {
  t: Strings; s: CalSettings; loading: boolean; fetchedAt?: string; fmtTime: (iso: string) => string;
  onChange: (s: CalSettings) => void; onRefresh: () => void; onDisconnect: () => void; onClose: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  useEscape(onClose);
  const toggles: [keyof CalSettings, string][] = [
    ["onlyWithPlace", t.day.onlyWithPlace],
    ["skipOnline", t.day.skipOnline],
    ["skipAllDay", t.day.skipAllDay],
  ];
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t.day.settings} onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <h2>{t.day.settings}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.close}>
            <X size={20} />
          </button>
        </header>
        <div className="toggles">
          {toggles.map(([k, label]) => (
            <label key={k} className="toggle">
              <span>{label}</span>
              <input type="checkbox" role="switch" checked={!!s[k]} onChange={(e) => onChange({ ...s, [k]: e.target.checked })} />
            </label>
          ))}
        </div>
        {!s.demo && (
          <button className="btn btn-ghost sheet-close" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={16} className={loading ? "spin" : ""} /> {t.day.refresh}
            {fetchedAt && <small className="updated">{t.day.updated(fmtTime(fetchedAt))}</small>}
          </button>
        )}
        <p className="connect-privacy">{t.day.privacy}</p>
        {confirm ? (
          <div className="danger-box">
            <p>{t.day.disconnectConfirm}</p>
            <div className="row-actions">
              <button className="btn btn-ghost" onClick={() => setConfirm(false)}>
                {t.cancel}
              </button>
              <button className="btn btn-danger" onClick={onDisconnect}>
                {t.day.disconnectYes}
              </button>
            </div>
          </div>
        ) : (
          <button className="link-btn danger" onClick={() => setConfirm(true)}>
            {t.day.disconnect}
          </button>
        )}
      </div>
    </div>
  );
}
