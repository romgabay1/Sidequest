-- Side Quest: quests shared by unguessable link.
-- The table is closed to the API (RLS on, no policies). The app talks only to the
-- functions below, so nobody can list or scrape other people's quests.

create table if not exists public.quests (
  id            text primary key default left(replace(gen_random_uuid()::text, '-', ''), 12),
  owner_token   uuid not null default gen_random_uuid(),
  from_name     text not null check (char_length(from_name) between 1 and 40),
  to_name       text not null check (char_length(to_name) between 1 and 40),
  avatar        text check (avatar is null or (avatar like 'data:image/%' and char_length(avatar) <= 60000)),
  title         text not null check (char_length(title) between 1 and 80),
  details       text not null default '' check (char_length(details) <= 280),
  type          text not null default 'errand'
                check (type in ('flowers','coffee','dessert','dinner','date','ride','groceries','walk','laundry','home','errand')),
  reward        text not null default '' check (char_length(reward) <= 60),
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  place         text not null default '' check (char_length(place) <= 120),
  status        text not null default 'active' check (status in ('active','accepted','completed')),
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  completed_at  timestamptz
);

alter table public.quests enable row level security;
revoke all on table public.quests from anon, authenticated;

-- public shape of a quest (never exposes owner_token)
create or replace function public.quest_json(q public.quests)
returns jsonb language sql immutable set search_path = '' as $$
  select to_jsonb(q) - 'owner_token';
$$;

create or replace function public.create_quest(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.quests;
begin
  insert into public.quests (from_name, to_name, avatar, title, details, type, reward, lat, lng, place)
  values (
    btrim(p->>'from'), btrim(p->>'to'), nullif(p->>'avatar', ''), btrim(p->>'title'),
    coalesce(btrim(p->>'details'), ''), coalesce(p->>'type', 'errand'), coalesce(btrim(p->>'reward'), ''),
    (p->>'lat')::double precision, (p->>'lng')::double precision, coalesce(btrim(p->>'place'), '')
  )
  returning * into r;
  return jsonb_build_object('id', r.id, 'owner_token', r.owner_token, 'created_at', r.created_at);
end $$;

create or replace function public.get_quest(quest_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.quest_json(q) from public.quests q where q.id = quest_id;
$$;

-- status only moves forward: active -> accepted -> completed
create or replace function public.set_quest_status(quest_id text, new_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.quests;
begin
  update public.quests q set
    status       = new_status,
    accepted_at  = coalesce(q.accepted_at, now()),
    completed_at = case when new_status = 'completed' then coalesce(q.completed_at, now()) else q.completed_at end
  where q.id = quest_id
    and ((q.status = 'active' and new_status in ('accepted', 'completed'))
      or (q.status = 'accepted' and new_status = 'completed'))
  returning * into r;
  if not found then
    select * into r from public.quests q where q.id = quest_id;
    if not found then
      return null;
    end if;
  end if;
  return public.quest_json(r);
end $$;

-- the sender's phone asks for the status of the quests it sent
create or replace function public.quest_statuses(quest_ids text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status)), '[]'::jsonb)
  from public.quests q
  where q.id = any(quest_ids[1:50]);
$$;

create or replace function public.delete_quest(quest_id text, token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.quests q where q.id = quest_id and q.owner_token = token;
  return found;
end $$;

revoke execute on function public.quest_json(public.quests) from public, anon, authenticated;
revoke execute on function public.create_quest(jsonb), public.get_quest(text), public.set_quest_status(text, text),
  public.quest_statuses(text[]), public.delete_quest(text, uuid) from public;
grant execute on function public.create_quest(jsonb), public.get_quest(text), public.set_quest_status(text, text),
  public.quest_statuses(text[]), public.delete_quest(text, uuid) to anon, authenticated;
