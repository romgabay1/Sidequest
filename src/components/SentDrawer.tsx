import { useEffect, useState } from "react";
import { ExternalLink, Trash2, X } from "lucide-react";
import { MODE, deleteQuest, refreshSent, sentQuests, type SentQuest } from "../lib/api";
import { STATUS_LABEL } from "../lib/quest";

const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function SentDrawer({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<SentQuest[]>(sentQuests);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    refreshSent().then(setList).catch(() => {});
  }, []);

  async function remove(s: SentQuest) {
    try {
      await deleteQuest(s);
    } finally {
      setList(sentQuests());
      setConfirm(null);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Sent quests" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <h2>Sent quests</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        {list.length === 0 ? (
          <p className="empty">No quests yet. Drop your first one and it shows up here.</p>
        ) : (
          <ul className="sent-list">
            {list.map((s) => (
              <li key={s.id}>
                <div className="sent-main">
                  <b dir="auto">{s.title}</b>
                  <span>
                    to <span dir="auto">{s.to}</span> · {when(s.createdAt)}
                  </span>
                </div>
                {MODE === "cloud" && s.status && <span className={`pill s-${s.status}`}>{STATUS_LABEL[s.status]}</span>}
                <a className="icon-btn" href={s.link} aria-label="Open quest">
                  <ExternalLink size={18} />
                </a>
                {confirm === s.id ? (
                  <button className="btn btn-danger" onClick={() => remove(s)}>
                    Delete
                  </button>
                ) : (
                  <button className="icon-btn" onClick={() => setConfirm(s.id)} aria-label="Delete quest">
                    <Trash2 size={18} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
