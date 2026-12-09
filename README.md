# Side Quest

Turn errands into missions. Write a quest, drop a pin on a game-style map, send the link.
Your partner opens it and gets a mission card on the map: distance from where they stand, Waze / Google / Apple Maps
links, **Accept quest** → **Quest done** → a full-screen "Quest complete" banner with the reward.

Stack: Vite + React 19 + TypeScript, MapLibre GL 6 on free OpenFreeMap vector tiles (recoloured in
`src/map/style.ts`), Photon (OpenStreetMap) for place search, optional Supabase.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN via --host, so you can open it on your phone)
npm run build      # static files in dist/
```

No keys needed. Without Supabase the app runs in **link mode**: the whole quest (text, pin, small photo) is compressed into
the `#quest=…` part of the link, so any static host works. Status (accepted / done) stays on the receiver's phone.

## Turn on sync (Supabase)

With Supabase, quests get short links (`?q=abc123`), the sender's **Sent** list shows *Waiting / On the way / Completed*,
and the quest page updates by itself.

1. Run `supabase/migrations/20261209000000_quests.sql` (SQL editor, or `supabase db push`).
2. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Restart `npm run dev`.

Security model: RLS is on with no policies, so the table can't be read or listed through the API. Everything goes
through five `security definer` functions: `create_quest`, `get_quest` (by id only), `set_quest_status` (forward-only),
`quest_statuses` (ids you already know) and `delete_quest` (needs the owner token that only the sender's phone holds).
There is no rate limit on `create_quest`; add one (or Supabase Auth) before going public.

## Deploy

**GitHub Pages (set up):** `.github/workflows/deploy.yml` builds and deploys every push to `main`. One-time: repo
Settings → Pages → Source: **GitHub Actions**. Site: `https://<user>.github.io/<repo>/`. For Supabase sync, add
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as repository *variables* (Actions → Variables).

Production builds carry a strict Content-Security-Policy (see `vite.config.ts`): only the app's own scripts run, and the
page can only connect to OpenFreeMap, Photon and your Supabase project.

Any other static host works too (Vercel: import the repo, framework "Vite"). No rewrites needed: routes are `?q=` and `#quest=`.

## Where things are

| Path | What |
| --- | --- |
| `src/pages/Creator.tsx` | the "New quest" form, place search, pin drop, share sheet |
| `src/pages/QuestView.tsx` | what the partner opens: map, pin, live distance, card, accept / done |
| `src/components/QuestCard.tsx` | mission card, map pin, player arrow |
| `src/map/style.ts` | recolours OpenFreeMap's Positron style into the game palette |
| `src/lib/api.ts` | link mode vs Supabase mode, local "sent" list |
| `src/lib/quest.ts` | types, presets, link packing (deflate + base64url), photo shrinking |
| `supabase/migrations/` | table + RPC functions |

Map data © OpenStreetMap contributors, tiles by OpenFreeMap, search by Photon (komoot). Keep the attribution (the ⓘ button) visible.
