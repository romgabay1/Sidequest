import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { sb } from "./api";
import type { Relation } from "../i18n";

export interface Profile { id: string; display_name: string; avatar: string | null }
export interface Person { id: string; name: string; relation: Relation; linked_user_id: string | null }

type Auth = {
  available: boolean;
  ready: boolean;
  user: User | null;
  profile: Profile | null;
  people: Person[];
  signIn: (returnTo?: string) => Promise<void>;
  signOut: () => Promise<void>;
  saveProfile: (p: { display_name: string; avatar: string | null }) => Promise<void>;
  addPerson: (name: string, relation: Relation) => Promise<Person>;
  removePerson: (id: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
};

const AuthCtx = createContext<Auth | null>(null);

/** After Google sends people back, drop ?code= from the address bar but keep ?q= and #quest=. */
function cleanAuthParams() {
  const u = new URL(location.href);
  let changed = false;
  for (const k of ["code", "error", "error_code", "error_description", "state"]) {
    if (u.searchParams.has(k)) {
      u.searchParams.delete(k);
      changed = true;
    }
  }
  if (changed) history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!sb);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [people, setPeople] = useState<Person[]>([]);

  useEffect(() => {
    if (!sb) return;
    let alive = true;
    sb.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setUser(data.session?.user ?? null);
      setReady(true);
      cleanAuthParams();
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  /* load (or create on first login) the profile and people list */
  useEffect(() => {
    if (!sb || !user) {
      setProfile(null);
      setPeople([]);
      return;
    }
    let alive = true;
    (async () => {
      const { data: existing } = await sb.from("profiles").select("id, display_name, avatar").eq("id", user.id).maybeSingle();
      let p = existing as Profile | null;
      if (!p) {
        const meta = user.user_metadata ?? {};
        const name = String(meta.full_name || meta.name || user.email?.split("@")[0] || "Me").slice(0, 40);
        const { data: created } = await sb
          .from("profiles")
          .insert({ id: user.id, display_name: name })
          .select("id, display_name, avatar")
          .single();
        p = created as Profile | null;
      }
      const { data: ppl } = await sb.from("people").select("id, name, relation, linked_user_id").order("created_at");
      if (!alive) return;
      setProfile(p);
      setPeople((ppl as Person[]) ?? []);
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  const signIn = useCallback(async (returnTo?: string) => {
    if (!sb) throw new Error("not configured");
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: returnTo ?? location.href.split("#")[0] },
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    await sb?.auth.signOut();
  }, []);

  const saveProfile = useCallback(
    async (p: { display_name: string; avatar: string | null }) => {
      if (!sb || !user) return;
      const { data, error } = await sb
        .from("profiles")
        .update({ display_name: p.display_name.trim().slice(0, 40), avatar: p.avatar })
        .eq("id", user.id)
        .select("id, display_name, avatar")
        .single();
      if (error) throw error;
      setProfile(data as Profile);
    },
    [user],
  );

  const addPerson = useCallback(async (name: string, relation: Relation) => {
    if (!sb) throw new Error("not configured");
    const { data, error } = await sb
      .from("people")
      .insert({ name: name.trim().slice(0, 40), relation })
      .select("id, name, relation, linked_user_id")
      .single();
    if (error) throw error;
    const person = data as Person;
    setPeople((list) => [...list, person]);
    return person;
  }, []);

  const removePerson = useCallback(async (id: string) => {
    if (!sb) return;
    const { error } = await sb.from("people").delete().eq("id", id);
    if (error) throw error;
    setPeople((list) => list.filter((p) => p.id !== id));
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!sb) return;
    const { error } = await sb.rpc("delete_my_account");
    if (error) throw error;
    await sb.auth.signOut();
  }, []);

  const value = useMemo<Auth>(
    () => ({ available: !!sb, ready, user, profile, people, signIn, signOut, saveProfile, addPerson, removePerson, deleteAccount }),
    [ready, user, profile, people, signIn, signOut, saveProfile, addPerson, removePerson, deleteAccount],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): Auth {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
