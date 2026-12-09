import { useState } from "react";
import { Check, Copy, ExternalLink, MessageCircle, Share2 } from "lucide-react";
import { QuestCard } from "./QuestCard";
import { MODE } from "../lib/api";
import type { Quest } from "../lib/quest";

export function ShareSheet({ quest, link, onClose }: { quest: Quest; link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `${quest.to}, new quest from ${quest.from}: ${quest.title}`;
  const canShare = typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* fall back to selecting the field */
      document.querySelector<HTMLInputElement>(".link-field")?.select();
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "New quest", text, url: link });
    } catch {
      /* dismissed */
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Share your quest" onClick={(e) => e.stopPropagation()}>
        <p className="eyebrow">Quest dropped</p>
        <h2 className="sheet-title">Send it to {quest.to}</h2>
        <QuestCard quest={quest} isNew />
        <input className="link-field" value={link} readOnly onFocus={(e) => e.currentTarget.select()} aria-label="Quest link" />
        <div className="sheet-actions">
          {canShare && (
            <button className="btn btn-pink" onClick={share}>
              <Share2 size={18} /> Share
            </button>
          )}
          <a className={`btn ${canShare ? "btn-outline" : "btn-pink"}`} href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`} target="_blank" rel="noreferrer">
            <MessageCircle size={18} /> WhatsApp
          </a>
          <button className="btn btn-outline" onClick={copy}>
            {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? "Copied" : "Copy link"}
          </button>
          <a className="btn btn-ghost" href={link}>
            <ExternalLink size={17} /> Open
          </a>
        </div>
        {MODE === "link" && (
          <p className="sheet-note">
            The whole quest lives inside this link. Connect Supabase to see when {quest.to} accepts and finishes it.
          </p>
        )}
        <button className="btn btn-ghost sheet-close" onClick={onClose}>
          Make another quest
        </button>
      </div>
    </div>
  );
}
