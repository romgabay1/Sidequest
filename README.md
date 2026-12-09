# Side Quest

Turn errands into missions. Write a quest, drop a pin on a game-style map, send the link.
Your partner opens it and gets a mission card on the map: distance from where they stand, Waze / Google / Apple Maps
links, **Accept quest** → **Quest done** → a full-screen "Quest complete" banner with the reward.

**English and Hebrew** (auto from the phone's language, one-tap toggle, full right-to-left layout). With a Google login you keep
**My people** (partner, family, friends…), see **Sent / Received / Past missions**, and quests to a person who saved one before
land straight in their list. Receivers never need an account.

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

## Accounts and sync (Supabase)

With Supabase, quests get short links (`?q=abc123`), the sender's **Sent** list shows *Waiting / On the way / Completed*,
and the quest page updates by itself.

1. Run both files in `supabase/migrations/` in order (SQL editor, or `supabase db push`).
2. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env` (local) or `.env.production` (deploys).
   The publishable key is public by design; the database rules below are what protect the data.
3. Google login: create an OAuth client (Google Cloud → APIs & Services → Credentials → Web application) with the
   redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then paste its ID and secret in Supabase →
   Authentication → Sign In / Providers → Google. In Authentication → URL Configuration set the Site URL to the app's
   address and add `<app address>/**` to the redirect URLs.

Security model: the `quests` table can't be read or listed through the API at all. Everything goes through
`security definer` functions: `create_quest`, `get_quest` (by id only), `set_quest_status` (forward-only), `claim_quest`,
`unclaim_quest`, `my_quests` (your own sent and saved quests), `quest_statuses`, `delete_quest` (sender only, or the
guest's owner token) and `delete_my_account`. `profiles` and `people` are readable and writable only by their owner (RLS),
and only the name/relation columns are writable, so nobody can link a person to someone else's account. Logged-in users
are limited to 60 quests an hour and 100 saved people.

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
| `src/lib/quest.ts` | types, link packing (deflate + base64url), photo shrinking |
| `src/lib/auth.tsx` | Google login, profile, My people |
| `src/i18n/strings.ts` | every English and Hebrew string, presets included |
| `src/pages/Legal.tsx` | privacy, terms, Rockstar/Take-Two disclaimer, credits (`?page=legal`) |
| `supabase/migrations/` | table + RPC functions |

Map data © OpenStreetMap contributors, tiles by OpenFreeMap, search by Photon (komoot). Keep the attribution (the ⓘ button) visible.
