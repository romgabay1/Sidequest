import { useEffect, useMemo, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import { CalendarDays, Inbox, LocateFixed, Plus, Search, Timer, X } from "lucide-react";
import { GameMap, MapMarker } from "../map/GameMap";
import { Avatar, QuestPin } from "../components/QuestCard";
import { TypeIcon } from "../components/icons";
import { ShareSheet } from "../components/ShareSheet";
import { QuestsDrawer } from "../components/QuestsDrawer";
import { AccountSheet, AddPerson, LoginSheet } from "../components/Account";
import { MODE, createQuest, loadGuest, rememberSent, saveGuest, sentQuests } from "../lib/api";
import { useAuth } from "../lib/auth";
import { LangToggle, TIMERS, useLang, type TimerKey } from "../i18n";
import { LIMITS, QUEST_TYPES, shrinkPhoto, type Quest, type QuestType } from "../lib/quest";
import { DEFAULT_CENTER, locateOnce, reverseGeocode, searchPlaces, type LngLat, type Place } from "../lib/geo";

type Sheet = null | "quests" | "login" | "account";

export function Creator() {
  const { t } = useLang();
  const { user, profile, people, ready } = useAuth();
  const params = new URLSearchParams(location.search);
  const guest = useMemo(loadGuest, []);
  const [from, setFrom] = useState(params.get("from") ?? guest.from);
  const [to, setTo] = useState(params.get("to") ?? guest.to);
  const [avatar, setAvatar] = useState<string | undefined>(guest.avatar);
  const [personId, setPersonId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [hintIdx, setHintIdx] = useState<number | null>(null);
  const [type, setType] = useState<QuestType>("flowers");
  const [reward, setReward] = useState("");
  const [timer, setTimer] = useState<TimerKey>("none");
  const [pin, setPin] = useState<LngLat | null>(null);
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [shown, setShown] = useState<{ quest: Quest; link: string } | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const narrow = useMemo(() => matchMedia("(max-width: 899px)").matches, []);

  /* logged in: preselect the person the link was sent back to, or the only person saved */
  useEffect(() => {
    if (!user || personId) return;
    const back = params.get("to");
    const match = back ? people.find((p) => p.name === back) : people.length === 1 ? people[0] : undefined;
    if (match) setPersonId(match.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, people]);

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
      setErr(t.c.locBlocked);
    }
  }

  async function pickPhoto(file?: File) {
    if (!file) return;
    try {
      setAvatar(await shrinkPhoto(file, MODE === "link" ? 64 : 128, MODE === "link" ? 0.6 : 0.75));
    } catch {
      setErr(t.c.photoBad);
    }
  }

  const person = people.find((p) => p.id === personId);
  const senderName = user ? profile?.display_name ?? "" : from.trim();
  const toName = user ? person?.name ?? "" : to.trim();
  const missing = !senderName ? "from" : !toName ? "to" : !title.trim() ? "title" : !pin ? "pin" : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (missing) return setErr(missing === "to" && user ? t.c.missing.toPick : t.c.missing[missing]);
    setBusy(true);
    setErr("");
    if (!user) saveGuest({ from: from.trim(), to: to.trim(), avatar });
    try {
      const { quest, link, ownerToken } = await createQuest(
        {
          from: senderName, to: toName, avatar: user ? profile?.avatar ?? undefined : avatar, title: title.trim(),
          details: details.trim(), type, reward: reward.trim(), lat: pin!.lat, lng: pin!.lng, place: place.trim(),
          dueAt: deadline(timer),
        },
        user ? person?.id : undefined,
      );
      if (!user) rememberSent({ id: quest.id, title: quest.title, to: quest.to, link, ownerToken, createdAt: quest.createdAt, status: "active" });
      setShown({ quest, link });
    } catch {
      setErr(t.c.dropFailed);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setShown(null);
    setTitle("");
    setDetails("");
    setHintIdx(null);
    setReward("");
    setTimer("none");
    setPin(null);
    setPlace("");
  }

  const hint = hintIdx === null ? t.defaultHint : t.presets[hintIdx]?.hint ?? t.defaultHint;
  const guestCount = user ? 0 : sentQuests().filter((s) => s.status !== "completed").length;

  return (
    <div className="creator">
      <form className="panel" onSubmit={submit} noValidate>
        <div className="panel-top">
          <p className="eyebrow">{t.c.eyebrow}</p>
          <div className="top-actions">
            <LangToggle />
            <a className="top-btn" href="?page=day" aria-label={t.day.open} title={t.day.open}>
              <CalendarDays size={18} />
            </a>
            <button type="button" className="top-btn" onClick={() => setSheet("quests")} aria-label={t.q.title}>
              <Inbox size={18} /> {guestCount > 0 && <span className="top-n">{guestCount}</span>}
            </button>
            {user ? (
              <button type="button" className="top-btn top-me" onClick={() => setSheet("account")} aria-label={t.a.account}>
                <Avatar name={profile?.display_name ?? "?"} src={profile?.avatar} size={30} />
              </button>
            ) : (
              ready && MODE === "cloud" && (
                <button type="button" className="top-btn" onClick={() => setSheet("login")}>
                  {t.a.login}
                </button>
              )
            )}
          </div>
        </div>
        <h1 className="panel-title">{t.c.title}</h1>
        <p className="panel-sub">{t.c.sub}</p>

        {user ? (
          <>
            <button type="button" className="as-row" onClick={() => setSheet("account")}>
              <Avatar name={profile?.display_name ?? "?"} src={profile?.avatar} size={36} />
              <span>{t.c.as(profile?.display_name ?? "")}</span>
            </button>
            <div className="field">
              <span className="label">{t.c.forWhoPicker}</span>
              <div className="chips people-chips" role="radiogroup" aria-label={t.c.forWhoPicker}>
                {people.map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    role="radio"
                    aria-checked={personId === p.id}
                    className={`chip person-chip ${personId === p.id ? "on" : ""}`}
                    onClick={() => setPersonId(p.id)}
                  >
                    <Avatar name={p.name} size={24} />
                    <bdi>{p.name}</bdi>
                    <small>{t.rel[p.relation]}</small>
                  </button>
                ))}
                {people.length > 0 && !adding && (
                  <button type="button" className="chip" onClick={() => setAdding(true)}>
                    <Plus size={15} /> {t.c.addPerson}
                  </button>
                )}
              </div>
              {(adding || people.length === 0) && (
                <>
                  {people.length === 0 && <p className="hint">{t.c.noPeople}</p>}
                  <AddPerson
                    autoFocus={adding}
                    onAdded={(p) => {
                      setPersonId(p.id);
                      setAdding(false);
                    }}
                  />
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="row2">
              <label className="field">
                <span className="label">{t.c.yourName}</span>
                <input value={from} onChange={(e) => setFrom(e.target.value)} maxLength={LIMITS.name} placeholder={t.c.yourName} autoComplete="given-name" dir="auto" />
              </label>
              <label className="field">
                <span className="label">{t.c.forWho}</span>
                <input value={to} onChange={(e) => setTo(e.target.value)} maxLength={LIMITS.name} placeholder={t.c.forWhoPh} dir="auto" />
              </label>
            </div>
            <div className="field">
              <span className="label">
                {t.c.photo} <em>{t.c.optional}</em>
              </span>
              <div className="photo-row">
                <Avatar name={from || "?"} src={avatar} size={46} />
                <label className="btn btn-outline">
                  {t.c.choosePhoto}
                  <input type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
                </label>
                {avatar && (
                  <button type="button" className="icon-btn" onClick={() => setAvatar(undefined)} aria-label={t.c.removePhoto}>
                    <X size={18} />
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        <label className="field">
          <span className="label">{t.c.quest}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} placeholder={t.c.questPh} dir="auto" />
        </label>
        <div className="chips">
          {t.presets.map((p, i) => (
            <button
              type="button"
              key={p.label}
              className={`chip ${title === p.title ? "on" : ""}`}
              onClick={() => {
                setTitle(p.title);
                setType(p.type);
                setHintIdx(i);
              }}
            >
              <TypeIcon type={p.type} size={15} /> {p.label}
            </button>
          ))}
        </div>

        <label className="field">
          <span className="label">{t.c.details}</span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={LIMITS.details} placeholder={hint} rows={3} dir="auto" />
          <span className="count">
            {details.length}/{LIMITS.details}
          </span>
        </label>

        <div className="field">
          <span className="label">{t.c.type}</span>
          <div className="types" role="radiogroup" aria-label={t.c.type}>
            {QUEST_TYPES.map((k) => (
              <button type="button" key={k} role="radio" aria-checked={type === k} aria-label={t.types[k]} title={t.types[k]} className={`type ${type === k ? "on" : ""}`} onClick={() => setType(k)}>
                <TypeIcon type={k} size={20} />
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="label">
            {t.c.reward} <em>{t.c.optional}</em>
          </span>
          <input value={reward} onChange={(e) => setReward(e.target.value)} maxLength={LIMITS.reward} placeholder={t.c.rewardPh} dir="auto" />
        </label>
        <div className="chips">
          {t.rewardPresets.map((r) => (
            <button type="button" key={r} className={`chip ${reward === r ? "on" : ""}`} onClick={() => setReward(reward === r ? "" : r)}>
              {r}
            </button>
          ))}
        </div>

        <div className="field">
          <span className="label">{t.c.timer}</span>
          <div className="chips" role="radiogroup" aria-label={t.c.timer}>
            {TIMERS.map((k) => (
              <button type="button" key={k} role="radio" aria-checked={timer === k} className={`chip ${timer === k ? "on" : ""}`} onClick={() => setTimer(k)}>
                {k !== "none" && <Timer size={15} aria-hidden />} {t.c.timers[k]}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="label">{t.c.location}</span>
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
              <LocateFixed size={17} /> {t.c.useMyLocation}
            </button>
            <span className="hint">{pin ? t.c.dragHint : t.c.tapHint}</span>
          </div>
          {pin && (
            <input className="place-input" value={place} onChange={(e) => setPlace(e.target.value)} maxLength={LIMITS.place} placeholder={t.c.placePh} aria-label={t.c.placePh} dir="auto" />
          )}
        </div>

        <div className="submit-bar">
          {err && <p className="form-err">{err}</p>}
          <button className="btn btn-pink btn-big" disabled={busy}>
            {busy ? t.c.dropping : t.c.drop}
          </button>
        </div>

        <a className="legal-link" href="?page=legal">
          {t.legal.link}
        </a>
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
            <p className="map-hint">{t.c.mapHint}</p>
          )
        }
      </GameMap>

      {shown && <ShareSheet quest={shown.quest} link={shown.link} onClose={reset} />}
      {sheet === "quests" && <QuestsDrawer onClose={() => setSheet(null)} onLogin={() => setSheet("login")} />}
      {sheet === "login" && <LoginSheet onClose={() => setSheet(null)} />}
      {sheet === "account" && <AccountSheet onClose={() => setSheet(null)} onLegal={() => (location.href = "?page=legal")} />}
    </div>
  );
}

/** Turn a timer choice into an absolute deadline at the moment of sending. */
function deadline(k: TimerKey): string | undefined {
  const now = Date.now();
  if (k === "none") return undefined;
  if (k === "m30") return new Date(now + 30 * 60e3).toISOString();
  if (k === "h1") return new Date(now + 60 * 60e3).toISOString();
  if (k === "h2") return new Date(now + 120 * 60e3).toISOString();
  const end = new Date();
  end.setHours(23, 59, 0, 0);
  if (end.getTime() - now < 20 * 60e3) end.setDate(end.getDate() + 1); // too late tonight: end of tomorrow
  return end.toISOString();
}

function PlaceSearch({ near, onPick }: { near: () => LngLat | undefined; onPick: (p: Place) => void }) {
  const { t } = useLang();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (q.trim().length < 3) return setResults([]);
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(q.trim(), near(), ctl.signal)
        .then((r) => {
          setResults(r);
          setOpen(true);
        })
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(timer);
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
        placeholder={t.c.searchPh}
        aria-label={t.c.searchPh}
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
                <b><bdi>{r.name}</bdi></b>
                {r.sub && <span><bdi>{r.sub}</bdi></span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
