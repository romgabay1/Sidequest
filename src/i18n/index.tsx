import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { STRINGS, type Lang, type Strings } from "./strings";

export { pre, RELATIONS, TIMERS, type Lang, type Relation, type Strings, type TimerKey } from "./strings";

const KEY = "sq.lang.v1";

function initialLang(): Lang {
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "he" || q === "en") return q;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "he" || saved === "en") return saved;
  } catch {
    /* storage blocked */
  }
  return navigator.languages?.some((l) => l.toLowerCase().startsWith("he") || l.toLowerCase().startsWith("iw")) ? "he" : "en";
}

// applied at load, before React paints anything
const BOOT = initialLang();
document.documentElement.lang = BOOT;
document.documentElement.dir = STRINGS[BOOT].dir;

type Ctx = { lang: Lang; t: Strings; setLang: (l: Lang) => void; toggle: () => void };
const LangCtx = createContext<Ctx | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(BOOT);

  useEffect(() => {
    const t = STRINGS[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = t.dir;
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* fine */
    }
  }, [lang]);

  const value = useMemo<Ctx>(
    () => ({ lang, t: STRINGS[lang], setLang: setLangState, toggle: () => setLangState((l) => (l === "he" ? "en" : "he")) }),
    [lang],
  );
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export function useLang(): Ctx {
  const c = useContext(LangCtx);
  if (!c) throw new Error("useLang outside LangProvider");
  return c;
}

/** Language switch: shows the *other* language's name. */
export function LangToggle({ className }: { className?: string }) {
  const { t, toggle } = useLang();
  return (
    <button type="button" className={`lang-btn ${className ?? ""}`} onClick={toggle} lang={t.dir === "rtl" ? "en" : "he"}>
      {t.langOther}
    </button>
  );
}
