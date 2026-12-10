import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { newId, packQuest, type Quest, type QuestDraft, type QuestStatus } from "./quest";
import type { Relation } from "../i18n";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as
  | string
  | undefined;

export const sb: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null;

/** "cloud" = quests live in Supabase (accounts, sync). "link" = quest is packed into the URL, no backend. */
export const MODE: "cloud" | "link" = sb ? "cloud" : "link";

/* ---------- local bookkeeping (guests) ---------- */

export interface SentQuest {
  id: string;
  title: string;
  to: string;
  link: string;
  ownerToken?: string;
  createdAt: string;
  status?: QuestStatus;
}

const SENT_KEY = "sq.sent.v1";
const STATUS_KEY = "sq.status.v1";
const PROFILE_KEY = "sq.profile.v1";

function readJSON<T>(k: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode / quota: fine to lose */
  }
}

export const sentQuests = () => readJSON<SentQuest[]>(SENT_KEY, []);
export function rememberSent(q: SentQuest) {
  writeJSON(SENT_KEY, [q, ...sentQuests().filter((s) => s.id !== q.id)].slice(0, 50));
}
export function forgetSent(id: string) {
  writeJSON(SENT_KEY, sentQuests().filter((s) => s.id !== id));
}

type LocalStatus = { status: QuestStatus; acceptedAt?: string; completedAt?: string; reply?: string };
const localStatus = (id: string) => readJSON<Record<string, LocalStatus>>(STATUS_KEY, {})[id];
function saveLocalStatus(id: string, s: LocalStatus) {
  writeJSON(STATUS_KEY, { ...readJSON<Record<string, LocalStatus>>(STATUS_KEY, {}), [id]: s });
}

export interface GuestProfile { from: string; to: string; avatar?: string }
export const loadGuest = () => readJSON<GuestProfile>(PROFILE_KEY, { from: "", to: "" });
export const saveGuest = (p: GuestProfile) => writeJSON(PROFILE_KEY, p);

/* ---------- links ---------- */

const base = () => `${location.origin}${location.pathname}`;
export const cloudLink = (id: string) => `${base()}?q=${encodeURIComponent(id)}`;

/* ---------- quests ---------- */

export async function createQuest(
  d: QuestDraft,
  personId?: string,
): Promise<{ quest: Quest; link: string; ownerToken?: string }> {
  if (sb) {
    const { dueAt, ...rest } = d;
    const { data, error } = await sb.rpc("create_quest", { p: { ...rest, due_at: dueAt ?? null, person_id: personId ?? null } });
    if (error) throw new Error(error.message);
    const res = data as { id: string; owner_token: string; created_at: string };
    const quest: Quest = { ...d, id: res.id, status: "active", createdAt: res.created_at, isSender: true };
    return { quest, link: cloudLink(res.id), ownerToken: res.owner_token };
  }
  const quest: Quest = { ...d, id: newId(10), status: "active", createdAt: new Date().toISOString() };
  let code = await packQuest(quest);
  if (code.length > 3800 && quest.avatar) {
    // keep links chat-friendly: drop the photo before anything else
    code = await packQuest({ ...quest, avatar: undefined });
  }
  return { quest, link: `${base()}#quest=${code}` };
}

export type Row = {
  id: string; from_name: string; to_name: string; avatar?: string | null; title: string; details: string;
  type: Quest["type"]; reward: string; lat: number; lng: number; place: string; status: QuestStatus;
  created_at: string; accepted_at: string | null; completed_at: string | null;
  due_at?: string | null; reply?: string;
  is_sender?: boolean; is_receiver?: boolean; claimed?: boolean;
  direction?: "sent" | "received"; relation?: Relation | null;
};

export const fromRow = (r: Row): Quest => ({
  id: r.id, from: r.from_name, to: r.to_name, avatar: r.avatar ?? undefined, title: r.title,
  details: r.details, type: r.type, reward: r.reward, lat: r.lat, lng: r.lng, place: r.place,
  status: r.status, createdAt: r.created_at, acceptedAt: r.accepted_at ?? undefined,
  completedAt: r.completed_at ?? undefined, dueAt: r.due_at ?? undefined, reply: r.reply || undefined,
  isSender: r.is_sender, isReceiver: r.is_receiver,
  claimed: r.claimed, direction: r.direction, relation: r.relation ?? undefined,
});

export async function fetchQuest(id: string): Promise<Quest | null> {
  if (!sb) return null;
  const { data, error } = await sb.rpc("get_quest", { quest_id: id });
  if (error) throw new Error(error.message);
  return data ? fromRow(data as Row) : null;
}

/** Apply any status this phone already recorded (link mode keeps status per device). */
export function withLocalStatus(q: Quest): Quest {
  const s = localStatus(q.id);
  return s ? { ...q, ...s } : q;
}

export async function setStatus(q: Quest, status: QuestStatus, note?: string): Promise<Quest> {
  const now = new Date().toISOString();
  if (sb) {
    const { data, error } = await sb.rpc("set_quest_status", { quest_id: q.id, new_status: status, note: note ?? null });
    if (error) throw new Error(error.message);
    return data ? fromRow(data as Row) : q;
  }
  const next: LocalStatus = {
    status,
    acceptedAt: status === "declined" ? q.acceptedAt : q.acceptedAt ?? now,
    completedAt: status === "completed" ? now : undefined,
    reply: status === "declined" ? (note ?? "").trim().slice(0, 120) : q.reply,
  };
  saveLocalStatus(q.id, next);
  return { ...q, ...next };
}

export async function claimQuest(id: string): Promise<Quest | null> {
  if (!sb) return null;
  const { data, error } = await sb.rpc("claim_quest", { quest_id: id });
  if (error) throw new Error(error.message);
  return data ? fromRow(data as Row) : null;
}

export async function unclaimQuest(id: string) {
  if (!sb) return;
  const { error } = await sb.rpc("unclaim_quest", { quest_id: id });
  if (error) throw new Error(error.message);
}

/** Everything a logged-in user sent or saved. */
export async function myQuests(): Promise<Quest[]> {
  if (!sb) return [];
  const { data, error } = await sb.rpc("my_quests");
  if (error) throw new Error(error.message);
  return (data as Row[]).map(fromRow);
}

export async function deleteQuest(id: string, ownerToken?: string) {
  if (sb) {
    const { error } = await sb.rpc("delete_quest", { quest_id: id, token: ownerToken ?? null });
    if (error) throw new Error(error.message);
  }
  forgetSent(id);
}

/** Refresh statuses of quests a guest sent from this phone (cloud mode only). */
export async function refreshSent(): Promise<SentQuest[]> {
  const list = sentQuests();
  if (!sb || !list.length) return list;
  const { data, error } = await sb.rpc("quest_statuses", { quest_ids: list.map((s) => s.id) });
  if (error || !Array.isArray(data)) return list;
  const map = new Map((data as { id: string; status: QuestStatus }[]).map((r) => [r.id, r.status]));
  const next = list.map((s) => ({ ...s, status: map.get(s.id) ?? s.status }));
  writeJSON(SENT_KEY, next);
  return next;
}
