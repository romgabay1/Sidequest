import { useEffect, useState, type ReactNode, type Ref } from "react";
import { Gift, MapPin, Timer } from "lucide-react";
import { initial, type Quest, type QuestType } from "../lib/quest";
import { HeartSolid, TypeIcon } from "./icons";
import { useLang } from "../i18n";

export function Avatar({ name, src, size = 44 }: { name: string; src?: string | null; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.48 }}>
      {src ? <img src={src} alt="" /> : initial(name)}
    </span>
  );
}

type CardQuest = Pick<Quest, "from" | "title" | "details" | "reward" | "place"> & {
  avatar?: string | null;
  dueAt?: string;
  status?: Quest["status"];
};

export function QuestCard({
  quest,
  isNew,
  distance,
  children,
  className,
  ref,
}: {
  quest: CardQuest;
  isNew?: boolean;
  distance?: string;
  children?: ReactNode;
  className?: string;
  ref?: Ref<HTMLElement>;
}) {
  const { t } = useLang();
  return (
    <article className={`qcard ${className ?? ""}`} ref={ref}>
      {isNew && <span className="qcard-tag">{t.card.newTag}</span>}
      <header className="qcard-head">
        <Avatar name={quest.from || "?"} src={quest.avatar} />
        <h2 className="qcard-title" dir="auto">
          {quest.title || t.card.untitled}
        </h2>
      </header>
      <p className="qcard-appr">
        <span className="qcard-plus">+</span>
        <HeartSolid size={15} />
        <span>{t.card.appreciate("⁨" + (quest.from || t.card.someone) + "⁩")}</span>
      </p>
      {quest.details && (
        <p className="qcard-details" dir="auto">
          {quest.details}
        </p>
      )}
      {quest.reward && (
        <p className="qcard-reward">
          <Gift size={15} aria-hidden /> {t.card.reward}
          <b dir="auto">{quest.reward}</b>
        </p>
      )}
      {quest.dueAt && quest.status !== "completed" && <Countdown dueAt={quest.dueAt} />}
      {(quest.place || distance) && (
        <footer className="qcard-place">
          <MapPin size={15} aria-hidden />
          <span dir="auto">{quest.place || t.card.droppedPin}</span>
          {distance && <span className="qcard-dist">{distance}</span>}
        </footer>
      )}
      {children}
    </article>
  );
}

/** The map pin: dark teardrop, pink icon, heart badge, spinning ring, distance below. */
export function QuestPin({ type, distance, pulse = true }: { type: QuestType; distance?: string; pulse?: boolean }) {
  return (
    <div className={`qpin ${pulse ? "qpin-live" : ""}`}>
      <span className="qpin-ring" />
      <span className="qpin-body">
        <TypeIcon type={type} size={22} strokeWidth={2.4} />
      </span>
      <span className="qpin-heart">
        <HeartSolid size={13} />
      </span>
      {distance && <span className="qpin-dist">{distance}</span>}
    </div>
  );
}

/** "You are here": a white arrow, like the player blip on a game minimap. */
export function PlayerBlip({ heading, label }: { heading?: number | null; label?: string }) {
  return (
    <div className="blip" style={{ transform: `rotate(${heading ?? 0}deg)` }} title={label}>
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden>
        <path d="M12 2l8 19-8-4.5L4 21z" fill="#fff" stroke="#22243a" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Live mission timer: H:MM:SS, red in the last 5 minutes, "time's up" after. */
export function Countdown({ dueAt }: { dueAt: string }) {
  const { t } = useLang();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.floor((Date.parse(dueAt) - now) / 1000));
  const over = left === 0;
  const h = Math.floor(left / 3600);
  const text = `${h}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
  return (
    <p className={`qcard-timer ${over ? "is-over" : left < 300 ? "is-low" : ""}`} role="timer">
      <Timer size={16} aria-hidden />
      {over ? (
        <span>{t.card.timeUp}</span>
      ) : (
        <>
          <span>{t.card.time}</span>
          <bdi dir="ltr" className="qcard-clock">{text}</bdi>
        </>
      )}
    </p>
  );
}
