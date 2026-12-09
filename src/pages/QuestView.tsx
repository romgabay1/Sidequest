import { useCallback, useEffect, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import { Check, Copy, Navigation, Send } from "lucide-react";
import { GameMap, MapMarker } from "../map/GameMap";
import { PlayerBlip, QuestCard, QuestPin } from "../components/QuestCard";
import { Banner } from "../components/Banner";
import { HeartSolid } from "../components/icons";
import { MODE, fetchQuest, sentQuests, setStatus, withLocalStatus } from "../lib/api";
import { STATUS_LABEL, unpackQuest, type Quest } from "../lib/quest";
import { formatDistance, haversineMeters, navLinks, type LngLat } from "../lib/geo";

type Load = { state: "loading" } | { state: "missing" } | { state: "ok"; quest: Quest };

const WIDE = "(min-width: 900px)";

export function QuestView({ id, code }: { id: string | null; code: string | null }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [me, setMe] = useState<(LngLat & { heading: number | null }) | null>(null);
  const [banner, setBanner] = useState<"start" | "done" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const fitted = useRef(false);

  const quest = load.state === "ok" ? load.quest : null;
  const isOwner = !!quest && sentQuests().some((s) => s.id === quest.id);

  /* load the quest */
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const q = id ? await fetchQuest(id) : code ? withLocalStatus(await unpackQuest(code)) : null;
        if (!alive) return;
        if (!q) return setLoad({ state: "missing" });
        setLoad({ state: "ok", quest: q });
        document.title = `${q.title} · Side Quest`;
        const owner = sentQuests().some((s) => s.id === q.id);
        if (q.status === "active" && !owner) setBanner("start");
      } catch {
        if (alive) setLoad({ state: "missing" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, code]);

  /* cloud mode: keep status fresh so both sides see Accepted / Completed */
  useEffect(() => {
    if (MODE !== "cloud" || !id || !quest || quest.status === "completed") return;
    const t = setInterval(async () => {
      const q = await fetchQuest(id).catch(() => null);
      if (q && q.status !== quest.status) {
        setLoad({ state: "ok", quest: q });
        if (q.status === "completed") setBanner("done");
      }
    }, 12000);
    return () => clearInterval(t);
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

  /* frame the map so the pin clears the card */
  const padding = useCallback((): { top: number; bottom: number; left: number; right: number } => {
    const wide = matchMedia(WIDE).matches;
    const h = cardRef.current?.offsetHeight ?? 260;
    // the pin stands ~70px above its point and the distance label hangs ~35px below it
    return wide
      ? { top: 160, bottom: 90, left: 90, right: 600 }
      : { top: 160, bottom: h + 70, left: 50, right: 50 };
  }, []);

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
    const x = Math.min(Math.max(p.x + 64, 16), W - card.offsetWidth - 16);
    const y = Math.min(Math.max(p.y - 40 - card.offsetHeight / 2, 76), H - card.offsetHeight - 16);
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
  }, [quest]);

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
  }, [placeCard, quest?.status]);

  async function advance(next: "accepted" | "completed") {
    if (!quest) return;
    setBusy(true);
    setErr("");
    try {
      const q = await setStatus(quest, next);
      setLoad({ state: "ok", quest: q });
      if (next === "completed") {
        setBanner("done");
        navigator.vibrate?.([30, 40, 60]);
      }
    } catch {
      setErr("Couldn't update the quest. Try again.");
    } finally {
      setBusy(false);
    }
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

  if (load.state === "loading") return <div className="screen-msg">Loading quest…</div>;
  if (load.state === "missing" || !quest)
    return (
      <div className="screen-msg">
        <h1>Quest not found</h1>
        <p>The link may be cut off, or the quest was deleted.</p>
        <a className="btn btn-pink" href={location.pathname}>
          Make your own quest
        </a>
      </div>
    );

  const dist = me ? formatDistance(haversineMeters(me, quest)) : undefined;
  const links = navLinks(quest);
  const backLink = `${location.pathname}?from=${encodeURIComponent(quest.to)}&to=${encodeURIComponent(quest.from)}`;

  return (
    <div className="view">
      <GameMap center={quest} zoom={15.5} onMap={onMap}>
        {(map) => (
          <>
            <MapMarker map={map} at={quest}>
              <QuestPin type={quest.type} distance={dist} pulse={quest.status !== "completed"} />
            </MapMarker>
            {me && (
              <MapMarker map={map} at={me} anchor="center">
                <PlayerBlip heading={me.heading} />
              </MapMarker>
            )}
          </>
        )}
      </GameMap>

      <div className="hud">
        <a className="hud-brand" href={location.pathname}>
          <HeartSolid size={14} /> Side Quest
        </a>
        <span className={`hud-status s-${quest.status}`}>{STATUS_LABEL[quest.status]}</span>
      </div>

      <QuestCard
        quest={quest}
        isNew={quest.status === "active" && !isOwner}
        distance={dist}
        className="qcard-float"
        ref={cardRef}
      >
        {isOwner ? (
          <div className="qcard-owner">
            <p>
              Sent to <b dir="auto">{quest.to}</b>. {quest.status === "completed" ? "Quest complete." : MODE === "link" ? "Their progress shows on their phone." : "This updates live."}
            </p>
            <div className="qcard-actions">
              <button className="btn btn-ghost" onClick={copyLink}>
                {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="qcard-actions">
              {quest.status === "active" && (
                <button className="btn btn-pink" disabled={busy} onClick={() => advance("accepted")}>
                  Accept quest
                </button>
              )}
              {quest.status === "accepted" && (
                <button className="btn btn-pink" disabled={busy} onClick={() => advance("completed")}>
                  <Check size={18} /> Quest done
                </button>
              )}
              {quest.status === "completed" && (
                <a className="btn btn-pink" href={backLink}>
                  <Send size={17} /> Send one back
                </a>
              )}
            </div>
            {quest.status !== "completed" && (
              <div className="qcard-nav">
                <Navigation size={15} aria-hidden />
                <a href={links.waze} target="_blank" rel="noreferrer">Waze</a>
                <a href={links.google} target="_blank" rel="noreferrer">Google Maps</a>
                <a href={links.apple} target="_blank" rel="noreferrer">Apple Maps</a>
              </div>
            )}
            {err && <p className="form-err">{err}</p>}
          </>
        )}
      </QuestCard>

      {banner === "start" && (
        <Banner kicker={`From ${quest.from}`} title={quest.title} onDone={() => setBanner(null)} />
      )}
      {banner === "done" && (
        <Banner
          kicker="Quest complete"
          title={quest.reward ? `Reward: ${quest.reward}` : `+ ${quest.from} appreciates this`}
          tone="done"
          onDone={() => setBanner(null)}
        />
      )}
    </div>
  );
}
