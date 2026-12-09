-- Accounts: Google login (Supabase Auth), a profile, "my people", and quests tied to
-- the sender, the person they were sent to, and the receiver once they save it.
-- Tables stay closed to the API except each user's own profile and people rows;
-- quests are still read and written only through the functions below.

/* ---------- profiles ---------- */

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 40),
  avatar        text check (avatar is null or (avatar like 'data:image/%' and char_length(avatar) <= 60000)),
  created_at    timestamptz not null default now()
);

alter table public.profiles enable row level security;
create policy "profiles: own row" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on table public.profiles from anon, authenticated;
grant select, delete on table public.profiles to authenticated;
grant insert (id, display_name, avatar), update (display_name, avatar) on table public.profiles to authenticated;

/* ---------- my people ---------- */

create table public.people (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 40),
  relation        text not null default 'partner' check (relation in ('partner','family','friend','roommate','other')),
  -- set by claim_quest when the person saves a quest while logged in; owners can't set it
  linked_user_id  uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index people_owner_idx on public.people (owner_id, created_at);

alter table public.people enable row level security;
create policy "people: owner" on public.people for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on table public.people from anon, authenticated;
grant select, delete on table public.people to authenticated;
grant insert (name, relation), update (name, relation) on table public.people to authenticated;

create or replace function public.people_limit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.people where owner_id = new.owner_id) >= 100 then
    raise exception 'people limit reached';
  end if;
  return new;
end $$;
create trigger people_limit before insert on public.people for each row execute function public.people_limit();
revoke execute on function public.people_limit() from public, anon, authenticated;

/* ---------- quests: who sent, to whom, who saved it ---------- */

alter table public.quests
  add column sender_id   uuid references auth.users (id) on delete cascade,
  add column person_id   uuid references public.people (id) on delete set null,
  add column receiver_id uuid references auth.users (id) on delete set null;
create index quests_sender_idx on public.quests (sender_id, created_at desc);
create index quests_receiver_idx on public.quests (receiver_id, created_at desc);
create index quests_person_idx on public.quests (person_id);

-- public shape: no tokens or account ids, plus flags about the caller
create or replace function public.quest_json(q public.quests)
returns jsonb language sql stable set search_path = '' as $$
  select (to_jsonb(q) - 'owner_token' - 'sender_id' - 'receiver_id' - 'person_id')
    || jsonb_build_object(
      'is_sender',   q.sender_id is not null and q.sender_id = auth.uid(),
      'is_receiver', q.receiver_id is not null and q.receiver_id = auth.uid(),
      'claimed',     q.receiver_id is not null);
$$;
revoke execute on function public.quest_json(public.quests) from public, anon, authenticated;

create or replace function public.create_quest(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pid uuid := nullif(p->>'person_id', '')::uuid;
  pname text;
  plinked uuid;
  r public.quests;
begin
  if me is not null then
    if (select count(*) from public.quests q where q.sender_id = me and q.created_at > now() - interval '1 hour') >= 60 then
      raise exception 'too many quests, try again later';
    end if;
    if pid is not null then
      select pe.name, pe.linked_user_id into pname, plinked from public.people pe where pe.id = pid and pe.owner_id = me;
      if not found then raise exception 'unknown person'; end if;
    end if;
  else
    pid := null; -- guests can't point at saved people
  end if;

  insert into public.quests (from_name, to_name, avatar, title, details, type, reward, lat, lng, place,
                             sender_id, person_id, receiver_id)
  values (
    btrim(p->>'from'), coalesce(pname, btrim(p->>'to')), nullif(p->>'avatar', ''), btrim(p->>'title'),
    coalesce(btrim(p->>'details'), ''), coalesce(p->>'type', 'errand'), coalesce(btrim(p->>'reward'), ''),
    (p->>'lat')::double precision, (p->>'lng')::double precision, coalesce(btrim(p->>'place'), ''),
    me, pid, case when plinked is distinct from me then plinked end
  )
  returning * into r;
  return jsonb_build_object('id', r.id, 'owner_token', r.owner_token, 'created_at', r.created_at);
end $$;

-- the receiver saves a quest to their account; the first save also links the sender's person to them
create or replace function public.claim_quest(quest_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  r public.quests;
begin
  if me is null then raise exception 'login required'; end if;
  update public.quests q set receiver_id = me
   where q.id = quest_id and q.receiver_id is null and q.sender_id is distinct from me
   returning * into r;
  if found and r.person_id is not null then
    update public.people pe set linked_user_id = me where pe.id = r.person_id and pe.linked_user_id is null;
  end if;
  select * into r from public.quests q where q.id = quest_id;
  if not found then return null; end if;
  return public.quest_json(r);
end $$;

create or replace function public.unclaim_quest(quest_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.quests q set receiver_id = null where q.id = quest_id and q.receiver_id = auth.uid();
  return found;
end $$;

-- everything the caller sent or saved, newest first (photos left out to keep it light)
create or replace function public.my_quests()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(s.x order by s.ts desc), '[]'::jsonb)
  from (
    select q.created_at as ts,
           (public.quest_json(q) - 'avatar') || jsonb_build_object(
             'direction', case when q.sender_id = auth.uid() then 'sent' else 'received' end,
             'relation',  case when q.sender_id = auth.uid() then pe.relation end) as x
    from public.quests q
    left join public.people pe on pe.id = q.person_id
    where auth.uid() is not null and (q.sender_id = auth.uid() or q.receiver_id = auth.uid())
    order by q.created_at desc
    limit 300
  ) s;
$$;

-- logged-in senders delete their own quests; guest quests need the owner token kept on the sender's phone
create or replace function public.delete_quest(quest_id text, token uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.quests q
   where q.id = quest_id
     and ((q.sender_id is not null and q.sender_id = auth.uid())
       or (q.sender_id is null and token is not null and q.owner_token = token));
  return found;
end $$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  delete from auth.users where id = auth.uid(); -- cascades to profile, people and sent quests
end $$;

revoke execute on function public.claim_quest(text), public.unclaim_quest(text), public.my_quests(),
  public.delete_my_account() from public, anon;
grant execute on function public.claim_quest(text), public.unclaim_quest(text), public.my_quests(),
  public.delete_my_account() to authenticated;
revoke execute on function public.create_quest(jsonb), public.delete_quest(text, uuid) from public;
grant execute on function public.create_quest(jsonb), public.delete_quest(text, uuid) to anon, authenticated;
