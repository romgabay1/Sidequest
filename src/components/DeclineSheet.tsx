import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { MODE } from "../lib/api";
import { useLang } from "../i18n";
import { useEscape } from "../lib/useEscape";
import type { Quest } from "../lib/quest";

/** "Not now": pick a quick reply or write one. Cloud mode saves it for the sender; link mode sends it on WhatsApp. */
export function DeclineSheet({
  quest,
  onSend,
  onClose,
}: {
  quest: Quest;
  onSend: (note: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useLang();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEscape(onClose);
  const wa = `https://wa.me/?text=${encodeURIComponent(t.no.waText(quest.from, quest.title, note.trim()) + "\n" + location.href)}`;

  async function send() {
    setBusy(true);
    try {
      await onSend(note.trim());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t.no.title} onClick={(e) => e.stopPropagation()}>
        <h2 className="sheet-title">{t.no.title}</h2>
        <p className="sheet-body">{t.no.body(quest.from)}</p>
        <div className="chips">
          {t.no.quick.map((q) => (
            <button type="button" key={q} className={`chip ${note === q ? "on" : ""}`} onClick={() => setNote(note === q ? "" : q)}>
              {q}
            </button>
          ))}
        </div>
        <textarea
          className="decline-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={120}
          rows={2}
          placeholder={t.no.customPh}
          aria-label={t.no.customPh}
          dir="auto"
        />
        <div className="sheet-actions">
          {MODE === "cloud" ? (
            <>
              <button className="btn btn-pink" onClick={send} disabled={busy}>
                {t.no.send}
              </button>
              <a className="btn btn-outline" href={wa} target="_blank" rel="noreferrer">
                <MessageCircle size={18} /> {t.no.whatsapp}
              </a>
            </>
          ) : (
            // link mode has no server: the reply travels on WhatsApp, and this phone remembers the pass
            <a className="btn btn-pink" href={wa} target="_blank" rel="noreferrer" onClick={() => void onSend(note.trim())}>
              <MessageCircle size={18} /> {t.no.whatsapp}
            </a>
          )}
        </div>
        <button className="btn btn-ghost sheet-close" onClick={onClose}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
}
