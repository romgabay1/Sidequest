import { useCallback, useEffect, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import { Bookmark, BookmarkCheck, Check, Copy, Navigation, Send, Volume2, VolumeX } from "lucide-react";
import { GameMap, MapMarker } from "../map/GameMap";
import { PlayerBlip, QuestCard, QuestPin } from "../components/QuestCard";
import { Banner } from "../components/Banner";
import { HeartSolid } from "../components/icons";
import { LoginSheet } from "../components/Account";
import { DeclineSheet } from "../components/DeclineSheet";
import { isMuted, setMuted, sfx } from "../lib/sfx";
import { MODE, claimQuest, fetchQuest, sentQuests, setStatus, withLocalStatus } from "../lib/api";
import { useAuth } from "../lib/auth";
import { LangToggle, useLang } from "../i18n";
import { unpackQuest, type Quest } from "../lib/quest";
import { formatDistance, haversineMeters, navLinks, type LngLat } from "../lib/geo";

type Load = { state: "loading" } | { state: "missing" } | { state: "ok"; quest: Quest };
type Pad = { top: number; bottom: number; left: number; right: number };

const WIDE = "(min-width: 900px)";

export function QuestView({ id, code }: { id: string | null; code: string | null }) {
  const { t, lang } = useLang();
  const { user, ready } = useAuth();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [me, setMe] = useState<(LngLat & { heading: number | null }) | null>(null);
  const [banner, setBanner] = useState<"start" | "done" | "timeup" | null>(null);
  const [declining, setDeclining] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [login, setLogin] = useState(false);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const fitted = useRef(false);
  const startShown = useRef(false);
  const rtl = t.dir === "rtl";

  const quest = load.state === "ok" ? load.quest : null;
  const isOwner = !!quest && (!!quest.isSender || sentQuests().some((s) => s.id === quest.id));

  /* load the quest (again once we know who is looking, so the sender/receiver flags are right) */
  useEffect(() => {
    if (id && !ready) return;
    let alive = true;
    (async () => {
      try {
        const q = id ? await fetchQuest(id) : code ? withLocalStatus(await unpackQuest(code)) : null;
        if (!alive) return;
        if (!q) return setLoad({ state: "missing" });
        setLoad({ state: "ok", quest: q });
        document.title = `${q.title} · Side Quest`;
        const owner = !!q.isSender || sentQuests().some((s) => s.id === q.id);
        if (q.status === "active" && !owner && !startShown.current) {
          startShown.current = true;
          setBanner("start");
        }
      } catch {
        if (alive) setLoad({ state: "missing" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, code, ready, user?.id]);

  /* cloud mode: keep status fresh so both sides see "on the way" / "done" */
  useEffect(() => {
    if (MODE !== "cloud" || !id || !quest || quest.status === "completed") return;
    const timer = setInterval(async () => {
      const q = await fetchQuest(id).catch(() => null);
      if (q && q.status !== quest.status) {
        setLoad({ state: "ok", quest: q });
        if (q.status === "completed") setBanner("done");
      }
    }, 12000);
    return () => clearInterval(timer);
  }, [id, quest]);

  /* live position for the distance readout and the player blip */
  useEffect(() => {
    if (!quest || !("geolocation" in navigator)) return;
    const w = navigator.geolocation.watchPosition(
      (p) => setMe({ lng: p.coords.longitude, lat: p.coords.latitude, heading: p.coords.heading }),
      () => {},
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(w);
  }, [quest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* mission timer: when it runs out while the receiver is looking, say so once */
  useEffect(() => {
    if (!quest?.dueAt || isOwner || quest.status === "completed" || quest.status === "declined") return;
    const ms = Date.parse(quest.dueAt) - Date.now();
    if (ms <= 0) return;
    const timer = setTimeout(() => {
      setBanner("timeup");
      sfx("timeup");
    }, ms);
    return () => clearTimeout(timer);
  }, [quest?.dueAt, quest?.status, isOwner]);

  /* frame the map so the pin clears the card (card sits beside the pin on wide screens) */
  const padding = useCallback((): Pad => {
    const wide = matchMedia(WIDE).matches;
    const h = cardRef.current?.offsetHeight ?? 260;
    if (!wide) return { top: 160, bottom: h + 70, left: 50, right: 50 };
    return rtl ? { top: 160, bottom: 90, left: 600, right: 90 } : { top: 160, bottom: 90, left: 90, right: 600 };
  }, [rtl]);

  const frame = useCallback(
    (animate: boolean) => {
      const map = mapRef.current;
      if (!map || !quest) return;
      if (me && haversineMeters(me, quest) < 40000) {
        map.fitBounds(
          [
            [Math.min(me.lng, quest.lng), Math.min(me.lat, quest.lat)],
            [Math.max(me.lng, quest.lng), Math.max(me.lat, quest.lat)],
          ],
          { padding: padding(), maxZoom: 16, duration: animate ? 1200 : 0 },
        );
      } else {
        // offset, not padding: padding on easeTo sticks to the map and would be added to every later fitBounds
        const p = padding();
        map.easeTo({
          center: [quest.lng, quest.lat],
          zoom: 15.5,
          offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2],
          duration: animate ? 900 : 0,
        });
      }
    },
    [me, quest, padding],
  );

  useEffect(() => {
    if (me && !fitted.current && mapRef.current) {
      fitted.current = true;
      frame(true);
    }
  }, [me, frame]);

  /* on wide screens the card rides next to the pin, like a game tooltip */
  const placeCard = useCallback(() => {
    const map = mapRef.current;
    const card = cardRef.current;
    if (!map || !card || !quest) return;
    if (!matchMedia(WIDE).matches) {
      card.style.left = card.style.top = "";
      return;
    }
    const p = map.project([quest.lng, quest.lat]);
    const W = map.getContainer().clientWidth;
    const H = map.getContainer().clientHeight;
    const want = rtl ? p.x - 64 - card.offsetWidth : p.x + 64;
    const x = Math.min(Math.max(want, 16), W - card.offsetWidth - 16);
    const y = Math.min(Math.max(p.y - 40 - card.offsetHeight / 2, 76), H - card.offsetHeight - 16);
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
  }, [quest, rtl]);

  const onMap = useCallback(
    (map: maplibregl.Map) => {
      mapRef.current = map;
      map.on("move", placeCard);
      map.on("resize", placeCard);
      requestAnimationFrame(() => {
        frame(false);
        placeCard();
      });
    },
    [frame, placeCard],
  );

  useEffect(() => {
    placeCard();
    addEventListener("resize", placeCard);
    return () => removeEventListener("resize", placeCard);
  }, [placeCard, quest?.status, lang]);

  async function advance(next: "accepted" | "completed") {
    if (!quest) return;
    setBusy(true);
    setErr("");
    try {
      // logged-in receivers keep the quest in their account as soon as they act on it
      if (user && MODE === "cloud" && !quest.claimed && !quest.isSender) await claimQuest(quest.id).catch(() => null);
      const q = await setStatus(quest, next);
      setLoad({ state: "ok", quest: q });
      if (next === "completed") {
        setBanner("done");
        sfx("complete");
      } else sfx("accept");
    } catch {
      setErr(t.v.updateFailed);
    } finally {
      setBusy(false);
    }
  }

  async function decline(note: string) {
    if (!quest) return;
    setErr("");
    try {
      const q = await setStatus(quest, "declined", note);
      setLoad({ state: "ok", quest: q });
      setDeclining(false);
      sfx("decline");
    } catch {
      setErr(t.v.updateFailed);
    }
  }

  function toggleMute() {
    setMuted(!muted);
    setMutedState(!muted);
  }

  async function save() {
    if (!quest) return;
    if (!user) return setLogin(true);
    const q = await claimQuest(quest.id).catch(() => null);
    if (q) setLoad({ state: "ok", quest: q });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: the address bar still has it */
    }
  }

  if (load.state === "loading") return <div className="screen-msg">{t.v.loading}</div>;
  if (load.state === "missing" || !quest)
    return (
      <div className="screen-msg">
        <h1>{t.v.notFound}</h1>
        <p>{t.v.notFoundSub}</p>
        <a className="btn btn-pink" href={location.pathname}>
          {t.v.makeOwn}
        </a>
      </div>
    );

  const dist = me ? formatDistance(haversineMeters(me, quest), t.units) : undefined;
  const links = navLinks(quest);
  const backLink = `${location.pathname}?from=${encodeURIComponent(quest.to)}&to=${encodeURIComponent(quest.from)}`;
  const canSave = MODE === "cloud" && !!id && !isOwner;

  return (
    <div className="view">
      <GameMap center={quest} zoom={15.5} onMap={onMap}>
        {(map) => (
          <>
            <MapMarker map={map} at={quest} label={quest.title}>
              <QuestPin type={quest.type} distance={dist} pulse={quest.status !== "completed"} />
            </MapMarker>
            {me && (
              <MapMarker map={map} at={me} anchor="center" label={t.v.you}>
                <PlayerBlip heading={me.heading} label={t.v.you} />
              </MapMarker>
            )}
          </>
        )}
      </GameMap>

      <div className="hud">
        <a className="hud-brand" href={location.pathname}>
          <HeartSolid size={14} /> Side Quest
        </a>
        <div className="hud-end">
          <button className="hud-icon" onClick={toggleMute} aria-label={muted ? t.v.unmute : t.v.mute} aria-pressed={muted}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <LangToggle className="hud-lang" />
          <span className={`hud-status s-${quest.status}`}>{t.status[quest.status]}</span>
        </div>
      </div>

      <QuestCard quest={quest} isNew={quest.status === "active" && !isOwner} distance={dist} className="qcard-float" ref={cardRef}>
        {isOwner ? (
          <div className="qcard-owner">
            <p>
              <bdi>{t.v.sentTo(quest.to)}</bdi>{" "}
              {quest.status === "completed" ? t.v.completedNote : MODE === "link" ? t.v.progressLink(quest.to) : t.v.progressLive}
            </p>
            {quest.status === "declined" && <p className="qcard-declined">{t.v.theyPassed(quest.to, quest.reply ?? "")}</p>}
            <div className="qcard-actions">
              <button className="btn btn-ghost" onClick={copyLink}>
                {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? t.v.copied : t.v.copyLink}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="qcard-actions">
              {quest.status === "active" && (
                <>
                  <button className="btn btn-pink" disabled={busy} onClick={() => advance("accepted")}>
                    {t.v.accept}
                  </button>
                  <button className="btn btn-ghost btn-narrow" disabled={busy} onClick={() => setDeclining(true)}>
                    {t.v.notNow}
                  </button>
                </>
              )}
              {quest.status === "accepted" && (
                <button className="btn btn-pink" disabled={busy} onClick={() => advance("completed")}>
                  <Check size={18} /> {t.v.done}
                </button>
              )}
              {quest.status === "declined" && (
                <>
                  <p className="qcard-declined">{t.v.youPassed(quest.reply ?? "")}</p>
                  <button className="btn btn-pink" disabled={busy} onClick={() => advance("accepted")}>
                    {t.v.acceptAfterAll}
                  </button>
                </>
              )}
              {quest.status === "completed" && (
                <a className="btn btn-pink" href={backLink}>
                  <Send size={17} /> {t.v.sendBack}
                </a>
              )}
            </div>
            <div className="qcard-nav">
              {quest.status === "accepted" && (
                <button className="link-btn" onClick={() => setDeclining(true)}>
                  {t.v.notNow}
                </button>
              )}
              {quest.status !== "completed" && quest.status !== "declined" && (
                <>
                  <Navigation size={15} aria-label={t.v.navigate} />
                  <a href={links.waze} target="_blank" rel="noreferrer">{t.v.maps.waze}</a>
                  <a href={links.google} target="_blank" rel="noreferrer">{t.v.maps.google}</a>
                  <a href={links.apple} target="_blank" rel="noreferrer">{t.v.maps.apple}</a>
                </>
              )}
              {canSave &&
                (quest.isReceiver ? (
                  <span className="saved-note">
                    <BookmarkCheck size={15} aria-hidden /> {t.v.savedToMine}
                  </span>
                ) : (
                  <button className="link-btn save-btn" onClick={save}>
                    <Bookmark size={15} aria-hidden /> {user ? t.v.saveToMine : t.v.loginToSave}
                  </button>
                ))}
            </div>
            {err && <p className="form-err">{err}</p>}
          </>
        )}
      </QuestCard>

      {banner === "start" && (
        <Banner
          kicker={t.v.bannerFrom(quest.from)}
          title={quest.title}
          hold
          hint={t.v.tapToStart}
          onDone={() => {
            sfx("start");
            setBanner(null);
          }}
        />
      )}
      {banner === "timeup" && (
        <Banner kicker={quest.title} title={t.v.bannerTimeUp} sub={t.v.bannerTimeUpSub} tone="fail" dir={t.dir} onDone={() => setBanner(null)} />
      )}
      {declining && <DeclineSheet quest={quest} onSend={decline} onClose={() => setDeclining(false)} />}
      {banner === "done" && (
        <Banner
          kicker={t.v.bannerDone}
          title={quest.reward ? t.v.bannerReward(quest.reward) : t.v.bannerThanks(quest.from)}
          tone="done"
          dir={t.dir}
          onDone={() => setBanner(null)}
        />
      )}
      {login && <LoginSheet onClose={() => setLogin(false)} returnTo={location.href.split("#")[0]} />}
    </div>
  );
}
