import { useEffect, useMemo, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import { Inbox, LocateFixed, Search, X } from "lucide-react";
import { GameMap, MapMarker } from "../map/GameMap";
import { Avatar, QuestPin } from "../components/QuestCard";
import { TypeIcon } from "../components/icons";
import { ShareSheet } from "../components/ShareSheet";
import { SentDrawer } from "../components/SentDrawer";
import { MODE, createQuest, loadProfile, rememberSent, saveProfile, sentQuests } from "../lib/api";
import {
  LIMITS, PRESETS, QUEST_TYPES, REWARD_PRESETS, TYPE_LABEL, shrinkPhoto, type Quest, type QuestType,
} from "../lib/quest";
import { DEFAULT_CENTER, locateOnce, reverseGeocode, searchPlaces, type LngLat, type Place } from "../lib/geo";

export function Creator() {
  const params = new URLSearchParams(location.search);
  const profile = useMemo(loadProfile, []);
  const [from, setFrom] = useState(params.get("from") ?? profile.from);
  const [to, setTo] = useState(params.get("to") ?? profile.to);
  const [avatar, setAvatar] = useState<string | undefined>(profile.avatar);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [hint, setHint] = useState("Have some flowers delivered to the house.");
  const [type, setType] = useState<QuestType>("flowers");
  const [reward, setReward] = useState("");
  const [pin, setPin] = useState<LngLat | null>(null);
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [shown, setShown] = useState<{ quest: Quest; link: string } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const narrow = useMemo(() => matchMedia("(max-width: 899px)").matches, []);

  /* centre on the person if they already allowed location; otherwise Tel Aviv */
  useEffect(() => {
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((s) => {
        if (s.state === "granted") locateOnce().then((at) => mapRef.current?.jumpTo({ center: [at.lng, at.lat], zoom: 15 }));
      })
      .catch(() => {});
  }, []);

  async function dropPin(at: LngLat, label?: string) {
    setPin(at);
    setErr("");
    if (label) setPlace(label);
    else {
      setPlace("");
      const name = await reverseGeocode(at);
      setPlace((p) => p || name);
    }
  }

  async function useMyLocation() {
    try {
      const at = await locateOnce();
      mapRef.current?.flyTo({ center: [at.lng, at.lat], zoom: 16 });
      dropPin(at);
    } catch {
      setErr("Location is blocked. Search for a place or tap the map instead.");
    }
  }

  async function pickPhoto(file?: File) {
    if (!file) return;
    try {
      setAvatar(await shrinkPhoto(file, MODE === "link" ? 64 : 128, MODE === "link" ? 0.6 : 0.75));
    } catch {
      setErr("That photo couldn't be read. Try a JPEG or PNG.");
    }
  }

  const missing = !from.trim() ? "your name" : !to.trim() ? "who it's for" : !title.trim() ? "a quest" : !pin ? "a pin on the map" : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (missing) return setErr(`Add ${missing} first.`);
    setBusy(true);
    setErr("");
    saveProfile({ from: from.trim(), to: to.trim(), avatar });
    try {
      const { quest, link, ownerToken } = await createQuest({
        from: from.trim(), to: to.trim(), avatar, title: title.trim(), details: details.trim(), type,
        reward: reward.trim(), lat: pin!.lat, lng: pin!.lng, place: place.trim(),
      });
      rememberSent({ id: quest.id, title: quest.title, to: quest.to, link, ownerToken, createdAt: quest.createdAt, status: "active" });
      setShown({ quest, link });
    } catch {
      setErr("Couldn't drop the quest. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setShown(null);
    setTitle("");
    setDetails("");
    setReward("");
    setPin(null);
    setPlace("");
  }

  const sentCount = sentQuests().length;

  return (
    <div className="creator">
      <form className="panel" onSubmit={submit} noValidate>
        <div className="panel-top">
          <p className="eyebrow">Quest drop</p>
          <button type="button" className="sent-btn" onClick={() => setDrawer(true)} aria-label="Sent quests">
            <Inbox size={18} /> {sentCount > 0 && <span>{sentCount}</span>}
          </button>
        </div>
        <h1 className="panel-title">New quest</h1>
        <p className="panel-sub">Write the mission, drop a pin, and share it.</p>

        <div className="row2">
          <label className="field">
            <span className="label">Your name</span>
            <input value={from} onChange={(e) => setFrom(e.target.value)} maxLength={LIMITS.name} placeholder="Your name" autoComplete="given-name" dir="auto" />
          </label>
          <label className="field">
            <span className="label">Partner's name</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} maxLength={LIMITS.name} placeholder="Who is this quest for?" dir="auto" />
          </label>
        </div>

        <div className="field">
          <span className="label">
            Your profile pic <em>optional</em>
          </span>
          <div className="photo-row">
            <Avatar name={from || "?"} src={avatar} size={46} />
            <label className="btn btn-outline">
              Choose photo
              <input type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
            </label>
            {avatar && (
              <button type="button" className="icon-btn" onClick={() => setAvatar(undefined)} aria-label="Remove photo">
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        <label className="field">
          <span className="label">Quest</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} placeholder="Buy flowers" dir="auto" />
        </label>
        <div className="chips">
          {PRESETS.map((p) => (
            <button
              type="button"
              key={p.label}
              className={`chip ${title === p.title ? "on" : ""}`}
              onClick={() => {
                setTitle(p.title);
                setType(p.type);
                setHint(p.hint);
              }}
            >
              <TypeIcon type={p.type} size={15} /> {p.label}
            </button>
          ))}
        </div>

        <label className="field">
          <span className="label">Quest details</span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={LIMITS.details} placeholder={hint} rows={3} dir="auto" />
          <span className="count">{details.length}/{LIMITS.details}</span>
        </label>

        <div className="field">
          <span className="label">Type</span>
          <div className="types" role="radiogroup" aria-label="Quest type">
            {QUEST_TYPES.map((t) => (
              <button type="button" key={t} role="radio" aria-checked={type === t} aria-label={TYPE_LABEL[t]} title={TYPE_LABEL[t]} className={`type ${type === t ? "on" : ""}`} onClick={() => setType(t)}>
                <TypeIcon type={t} size={20} />
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="label">
            Reward <em>optional</em>
          </span>
          <input value={reward} onChange={(e) => setReward(e.target.value)} maxLength={LIMITS.reward} placeholder="What they get for finishing" dir="auto" />
        </label>
        <div className="chips">
          {REWARD_PRESETS.map((r) => (
            <button type="button" key={r} className={`chip ${reward === r ? "on" : ""}`} onClick={() => setReward(reward === r ? "" : r)}>
              {r}
            </button>
          ))}
        </div>

        <div className="field">
          <span className="label">Location</span>
          <PlaceSearch
            near={() => {
              const c = mapRef.current?.getCenter();
              return c ? { lng: c.lng, lat: c.lat } : undefined;
            }}
            onPick={(p) => {
              mapRef.current?.flyTo({ center: [p.lng, p.lat], zoom: 16 });
              dropPin(p, p.name);
            }}
          />
          <div className="loc-row">
            <button type="button" className="btn btn-outline" onClick={useMyLocation}>
              <LocateFixed size={17} /> Use my location
            </button>
            <span className="hint">{pin ? "Drag the pin to adjust" : "or tap the map to drop a pin"}</span>
          </div>
          {pin && (
            <input className="place-input" value={place} onChange={(e) => setPlace(e.target.value)} maxLength={LIMITS.place} placeholder="Name this spot (e.g. Hudson Street)" aria-label="Place name" dir="auto" />
          )}
        </div>

        <div className="submit-bar">
          {err && <p className="form-err">{err}</p>}
          <button className="btn btn-pink btn-big" disabled={busy}>
            {busy ? "Dropping…" : "Drop quest"}
          </button>
        </div>
      </form>

      <GameMap
        className="creator-map"
        center={DEFAULT_CENTER}
        zoom={14}
        cooperative={narrow}
        onMap={(m) => (mapRef.current = m)}
        onClick={(at) => dropPin(at)}
      >
        {(map) =>
          pin ? (
            <MapMarker map={map} at={pin} draggable onDragEnd={(at) => dropPin(at)}>
              <QuestPin type={type} pulse={false} />
            </MapMarker>
          ) : (
            <p className="map-hint">Tap the map to drop a pin</p>
          )
        }
      </GameMap>

      {shown && <ShareSheet quest={shown.quest} link={shown.link} onClose={reset} />}
      {drawer && <SentDrawer onClose={() => setDrawer(false)} />}
    </div>
  );
}

function PlaceSearch({ near, onPick }: { near: () => LngLat | undefined; onPick: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (q.trim().length < 3) return setResults([]);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(q.trim(), near(), ctl.signal)
        .then((r) => {
          setResults(r);
          setOpen(true);
        })
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="search">
      <Search size={17} className="search-icon" aria-hidden />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search a place or address"
        aria-label="Search a place"
        dir="auto"
      />
      {open && results.length > 0 && (
        <ul className="search-results" role="listbox">
          {results.map((r, i) => (
            <li key={i}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(r);
                  setQ(r.name);
                  setOpen(false);
                }}
              >
                <b dir="auto">{r.name}</b>
                {r.sub && <span dir="auto">{r.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
