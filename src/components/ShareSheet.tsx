import { useState } from "react";
import { Check, Copy, ExternalLink, MessageCircle, Share2 } from "lucide-react";
import { QuestCard } from "./QuestCard";
import { MODE } from "../lib/api";
import { useLang } from "../i18n";
import type { Quest } from "../lib/quest";
import { useEscape } from "../lib/useEscape";

export function ShareSheet({ quest, link, onClose }: { quest: Quest; link: string; onClose: () => void }) {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  const text = t.share.waText(quest.to, quest.from, quest.title);
  const canShare = typeof navigator.share === "function";
  useEscape(onClose);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      document.querySelector<HTMLInputElement>(".link-field")?.select();
    }
  }

  async function share() {
    try {
      await navigator.share({ title: t.card.newTag, text, url: link });
    } catch {
      /* dismissed */
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t.share.title(quest.to)} onClick={(e) => e.stopPropagation()}>
        <p className="eyebrow">{t.share.eyebrow}</p>
        <h2 className="sheet-title">{t.share.title(quest.to)}</h2>
        <QuestCard quest={quest} isNew />
        <input className="link-field" value={link} readOnly dir="ltr" onFocus={(e) => e.currentTarget.select()} aria-label={t.share.linkLabel} />
        <div className="sheet-actions">
          {canShare && (
            <button className="btn btn-pink" onClick={share}>
              <Share2 size={18} /> {t.share.share}
            </button>
          )}
          <a className={`btn ${canShare ? "btn-outline" : "btn-pink"}`} href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`} target="_blank" rel="noreferrer">
            <MessageCircle size={18} /> {t.share.whatsapp}
          </a>
          <button className="btn btn-outline" onClick={copy}>
            {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? t.share.copied : t.share.copy}
          </button>
          <a className="btn btn-ghost" href={link}>
            <ExternalLink size={17} /> {t.share.open}
          </a>
        </div>
        {MODE === "link" && <p className="sheet-note">{t.share.linkNote(quest.to)}</p>}
        <button className="btn btn-ghost sheet-close" onClick={onClose}>
          {t.share.another}
        </button>
      </div>
    </div>
  );
}
