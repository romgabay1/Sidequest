-- Mission timer (optional deadline) and "Not now" (the receiver passes, with a short reply).

alter table public.quests
  add column due_at timestamptz,
  add column reply  text not null default '' check (char_length(reply) <= 120);

alter table public.quests drop constraint if exists quests_status_check;
alter table public.quests add constraint quests_status_check
  check (status in ('active', 'accepted', 'completed', 'declined'));

create or replace function public.create_quest(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pid uuid := nullif(p->>'person_id', '')::uuid;
  pname text;
  plinked uuid;
  due timestamptz := nullif(p->>'due_at', '')::timestamptz;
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
  -- a deadline must be in the next week; anything else is dropped
  if due is not null and (due < now() or due > now() + interval '8 days') then
    due := null;
  end if;

  insert into public.quests (from_name, to_name, avatar, title, details, type, reward, lat, lng, place,
                             sender_id, person_id, receiver_id, due_at)
  values (
    btrim(p->>'from'), coalesce(pname, btrim(p->>'to')), nullif(p->>'avatar', ''), btrim(p->>'title'),
    coalesce(btrim(p->>'details'), ''), coalesce(p->>'type', 'errand'), coalesce(btrim(p->>'reward'), ''),
    (p->>'lat')::double precision, (p->>'lng')::double precision, coalesce(btrim(p->>'place'), ''),
    me, pid, case when plinked is distinct from me then plinked end, due
  )
  returning * into r;
  return jsonb_build_object('id', r.id, 'owner_token', r.owner_token, 'created_at', r.created_at);
end $$;

-- status moves: active -> accepted -> completed, and the receiver may pass ("declined") with a note
-- and change their mind later. A completed quest stays completed.
drop function if exists public.set_quest_status(text, text);
create function public.set_quest_status(quest_id text, new_status text, note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.quests;
begin
  update public.quests q set
    status       = new_status,
    reply        = case when new_status = 'declined' then left(btrim(coalesce(note, '')), 120) else q.reply end,
    accepted_at  = case when new_status in ('accepted', 'completed') then coalesce(q.accepted_at, now()) else q.accepted_at end,
    completed_at = case when new_status = 'completed' then coalesce(q.completed_at, now()) else q.completed_at end
  where q.id = quest_id
    and ((q.status = 'active'   and new_status in ('accepted', 'completed', 'declined'))
      or (q.status = 'accepted' and new_status in ('completed', 'declined'))
      or (q.status = 'declined' and new_status in ('accepted', 'completed')))
  returning * into r;
  if not found then
    select * into r from public.quests q where q.id = quest_id;
    if not found then
      return null;
    end if;
  end if;
  return public.quest_json(r);
end $$;

revoke execute on function public.set_quest_status(text, text, text) from public;
grant execute on function public.set_quest_status(text, text, text) to anon, authenticated;
