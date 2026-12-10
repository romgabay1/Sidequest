import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Trash2, Trophy, X } from "lucide-react";
import { MODE, cloudLink, deleteQuest, myQuests, refreshSent, sentQuests, unclaimQuest, type SentQuest } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useLang } from "../i18n";
import { TypeIcon } from "./icons";
import type { QuestStatus, QuestType } from "../lib/quest";
import { useEscape } from "../lib/useEscape";

type Tab = "sent" | "received" | "past";

type Item = {
  id: string;
  title: string;
  who: string;
  direction: "sent" | "received";
  status: QuestStatus;
  type?: QuestType;
  relation?: string;
  reward?: string;
  reply?: string;
  when: string;
  link: string;
  ownerToken?: string;
};

export function QuestsDrawer({ onClose, onLogin }: { onClose: () => void; onLogin: () => void }) {
  const { t } = useLang();
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>(() => fromGuest(sentQuests()));
  const [tab, setTab] = useState<Tab>("sent");
  const [confirm, setConfirm] = useState<string | null>(null);
  useEscape(onClose);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        if (user) {
          const list = await myQuests();
          if (alive)
            setItems(
              list.map((q) => ({
                id: q.id, title: q.title, direction: q.direction ?? "sent", status: q.status, type: q.type,
                who: q.direction === "received" ? q.from : q.to, relation: q.relation ? t.rel[q.relation] : undefined,
                reward: q.reward, reply: q.reply, when: q.completedAt ?? q.createdAt, link: cloudLink(q.id),
              })),
            );
        } else {
          const list = await refreshSent();
          if (alive) setItems(fromGuest(list));
        }
      } catch {
        /* keep what we have */
      }
    };
    load();
    const timer = MODE === "cloud" ? setInterval(load, 15000) : undefined;
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [user, t]);

  const lists = useMemo(
    () => ({
      sent: items.filter((i) => i.direction === "sent" && i.status !== "completed"),
      received: items.filter((i) => i.direction === "received" && i.status !== "completed"),
      past: items.filter((i) => i.status === "completed"),
    }),
    [items],
  );
  const shown = lists[tab];

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(t.locale, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

  async function remove(i: Item) {
    try {
      if (i.direction === "received") await unclaimQuest(i.id);
      else await deleteQuest(i.id, i.ownerToken);
      setItems((list) => list.filter((x) => x.id !== i.id));
    } finally {
      setConfirm(null);
    }
  }

  const tabs: [Tab, string][] = [
    ["sent", t.q.tabSent],
    ...(user ? ([["received", t.q.tabReceived]] as [Tab, string][]) : []),
    ["past", t.q.tabPast],
  ];

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={t.q.title} onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <h2>{t.q.title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.close}>
            <X size={20} />
          </button>
        </header>

        <div className="tabs" role="tablist">
          {tabs.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>
              {label}
              {lists[k].length > 0 && <span className="tab-n">{lists[k].length}</span>}
            </button>
          ))}
        </div>

        {tab === "past" && lists.past.length > 0 && (
          <p className="past-count">
            <Trophy size={18} aria-hidden /> {t.q.pastCount(lists.past.length)}
          </p>
        )}

        {shown.length === 0 ? (
          <p className="empty">{tab === "sent" ? t.q.emptySent : tab === "received" ? t.q.emptyReceived : t.q.emptyPast}</p>
        ) : (
          <ul className="sent-list">
            {shown.map((i) => (
              <li key={i.id} className={i.status === "completed" ? "is-done" : ""}>
                <span className="sent-icon">
                  <TypeIcon type={i.type ?? "errand"} size={18} />
                </span>
                <div className="sent-main">
                  <b><bdi>{i.title}</bdi></b>
                  <span>
                    <bdi>{i.direction === "sent" ? t.q.to(i.who) : t.q.from(i.who)}</bdi>
                    {i.relation && ` · ${i.relation}`} · {fmt(i.when)}
                  </span>
                  {i.status === "declined" && i.reply && (
                    <span className="sent-reply">
                      “<bdi>{i.reply}</bdi>”
                    </span>
                  )}
                  {tab === "past" && i.reward && (
                    <span className="sent-reward">
                      {t.card.reward}: <bdi>{i.reward}</bdi>
                    </span>
                  )}
                </div>
                {MODE === "cloud" && tab !== "past" && <span className={`pill s-${i.status}`}>{t.status[i.status]}</span>}
                <a className="icon-btn" href={i.link} aria-label={t.q.open}>
                  <ExternalLink size={18} />
                </a>
                {confirm === i.id ? (
                  <button className="btn btn-danger" onClick={() => remove(i)}>
                    {t.q.del}
                  </button>
                ) : (
                  <button className="icon-btn" onClick={() => setConfirm(i.id)} aria-label={t.q.delAria}>
                    <Trash2 size={18} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {!user && MODE === "cloud" && (
          <div className="guest-note">
            <p>{t.q.guestNote}</p>
            <button className="btn btn-outline" onClick={onLogin}>
              {t.a.login}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

function fromGuest(list: SentQuest[]): Item[] {
  return list.map((s) => ({
    id: s.id, title: s.title, who: s.to, direction: "sent", status: s.status ?? "active", when: s.createdAt,
    link: s.link, ownerToken: s.ownerToken,
  }));
}
