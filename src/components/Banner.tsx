import { useEffect, useRef } from "react";

/** Full-width mission banner across the middle of the screen. Tap to dismiss. */
export function Banner({
  kicker,
  title,
  tone = "start",
  hold,
  hint,
  sub,
  dir = "auto",
  onDone,
}: {
  kicker: string;
  title: string;
  tone?: "start" | "done" | "fail";
  /** stay up until tapped (so a tap can start the sound) */
  hold?: boolean;
  hint?: string;
  sub?: string;
  /** direction of the title: "auto" for text people wrote, the UI direction for app text */
  dir?: "auto" | "ltr" | "rtl";
  onDone: () => void;
}) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (hold) return;
    const t = setTimeout(() => done.current(), tone === "start" ? 2600 : 4200);
    return () => clearTimeout(t);
  }, [tone, title, hold]);

  return (
    <div className={`banner banner-${tone}`} role="status" onClick={onDone}>
      <div className="banner-band">
        <p className="banner-kicker">{kicker}</p>
        <p className="banner-title" dir={dir}>{title}</p>
        {sub && <p className="banner-sub">{sub}</p>}
        {hint && <p className="banner-hint">{hint}</p>}
      </div>
    </div>
  );
}
