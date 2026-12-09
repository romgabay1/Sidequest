import { useEffect, useRef } from "react";

/** Full-width mission banner across the middle of the screen. Tap to dismiss. */
export function Banner({
  kicker,
  title,
  tone = "start",
  onDone,
}: {
  kicker: string;
  title: string;
  tone?: "start" | "done";
  onDone: () => void;
}) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => done.current(), tone === "start" ? 2600 : 4200);
    return () => clearTimeout(t);
  }, [tone, title]);

  return (
    <div className={`banner banner-${tone}`} role="status" onClick={onDone}>
      <div className="banner-band">
        <p className="banner-kicker" dir="auto">{kicker}</p>
        <p className="banner-title" dir="auto">{title}</p>
      </div>
    </div>
  );
}
