export type QuestType =
  | "flowers"
  | "coffee"
  | "dessert"
  | "dinner"
  | "date"
  | "ride"
  | "groceries"
  | "walk"
  | "laundry"
  | "home"
  | "errand";

export type QuestStatus = "active" | "accepted" | "completed";

export interface Quest {
  id: string;
  from: string;
  to: string;
  avatar?: string;
  title: string;
  details: string;
  type: QuestType;
  reward: string;
  lat: number;
  lng: number;
  place: string;
  status: QuestStatus;
  createdAt: string;
  acceptedAt?: string;
  completedAt?: string;
}

export type QuestDraft = Omit<Quest, "id" | "status" | "createdAt" | "acceptedAt" | "completedAt">;

export const QUEST_TYPES: QuestType[] = [
  "flowers",
  "coffee",
  "dessert",
  "dinner",
  "date",
  "ride",
  "groceries",
  "walk",
  "laundry",
  "home",
  "errand",
];

export const TYPE_LABEL: Record<QuestType, string> = {
  flowers: "Flowers",
  coffee: "Coffee",
  dessert: "Dessert",
  dinner: "Dinner",
  date: "Date night",
  ride: "Ride",
  groceries: "Groceries",
  walk: "Walk",
  laundry: "Laundry",
  home: "Home",
  errand: "Errand",
};

/** Quick-pick chips under the quest field: fill title, type and a details hint. */
export const PRESETS: { label: string; title: string; type: QuestType; hint: string }[] = [
  { label: "Flowers", title: "Buy flowers", type: "flowers", hint: "Surprise me. Not carnations." },
  { label: "Coffee", title: "Bring me coffee", type: "coffee", hint: "Iced americano please. I'm so sleepy" },
  { label: "Dessert", title: "Dessert run", type: "dessert", hint: "Something chocolate. You know the one." },
  { label: "Dinner", title: "Pick up dinner", type: "dinner", hint: "Order is under my name." },
  { label: "Date night", title: "Plan date night", type: "date", hint: "Somewhere new. Dress code: cute." },
  { label: "Pick me up", title: "Pick me up", type: "ride", hint: "Outside in 10. Don't be late." },
  { label: "Groceries", title: "Grab groceries", type: "groceries", hint: "Milk, eggs, and whatever looks good." },
  { label: "Walk", title: "Go for a walk", type: "walk", hint: "Sunset walk, phones in pockets." },
];

export const REWARD_PRESETS = ["A kiss", "Massage", "I'll cook", "Movie pick", "Dishes on me"];

export const STATUS_LABEL: Record<QuestStatus, string> = {
  active: "Waiting",
  accepted: "On the way",
  completed: "Completed",
};

export const LIMITS = { name: 40, title: 80, details: 280, reward: 60, place: 120 };

export function newId(len = 12): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

export function initial(name: string): string {
  const ch = [...name.trim()][0];
  return ch ? ch.toUpperCase() : "?";
}

/* ---------- link mode: pack a whole quest into the URL ---------- */

type Packed = {
  i: string; f: string; t: string; a?: string; ti: string; d: string;
  ty: QuestType; r: string; la: number; ln: number; p: string; c: string;
};

const toB64Url = (bytes: Uint8Array) => {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64Url = (str: string) => {
  const b = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function packQuest(q: Quest): Promise<string> {
  const p: Packed = {
    i: q.id, f: q.from, t: q.to, ti: q.title, d: q.details, ty: q.type, r: q.reward,
    la: Math.round(q.lat * 1e5) / 1e5, ln: Math.round(q.lng * 1e5) / 1e5, p: q.place, c: q.createdAt,
  };
  if (q.avatar) p.a = q.avatar;
  const json = new TextEncoder().encode(JSON.stringify(p));
  if (typeof CompressionStream !== "undefined") {
    return "z" + toB64Url(await pipe(json, new CompressionStream("deflate-raw")));
  }
  return "j" + toB64Url(json);
}

export async function unpackQuest(code: string): Promise<Quest> {
  const body = fromB64Url(code.slice(1));
  const bytes = code[0] === "z" ? await pipe(body, new DecompressionStream("deflate-raw")) : body;
  const p = JSON.parse(new TextDecoder().decode(bytes)) as Packed;
  if (!p.ti || typeof p.la !== "number" || typeof p.ln !== "number") throw new Error("bad quest");
  return {
    id: String(p.i), from: String(p.f), to: String(p.t),
    avatar: typeof p.a === "string" && p.a.startsWith("data:image/") ? p.a : undefined,
    title: String(p.ti), details: String(p.d ?? ""),
    type: QUEST_TYPES.includes(p.ty) ? p.ty : "errand",
    reward: String(p.r ?? ""), lat: p.la, lng: p.ln, place: String(p.p ?? ""),
    status: "active", createdAt: String(p.c ?? new Date().toISOString()),
  };
}

/* ---------- avatar: shrink a picked photo to a tiny square JPEG ---------- */

export async function shrinkPhoto(file: File, size = 96, quality = 0.7): Promise<string> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  bmp.close();
  return canvas.toDataURL("image/jpeg", quality);
}
