# MYWAV Awards 2026

A full-stack K-pop music award show web application built for the **Malaysian WAV Community** Discord server.

## Tech Stack
- **Framework**: Next.js 15 (App Router), React 19, TypeScript
- **Styling & Motion**: Tailwind CSS, Framer Motion, Lucide React
- **Backend & Auth**: Supabase (PostgreSQL + Row Level Security + Discord OAuth2)
- **Special Effects**: `canvas-confetti`, `html-to-image` (VIP PNG Receipt), Web Audio API (synthesized ceremony drumroll & fanfare)
- **Timezone**: All countdowns, daily ballot resets (`00:00`), and phase transitions operate in **Malaysia Time (`Asia/Kuala_Lumpur`, UTC+8)**.

---

## 1. Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```

Environment variables:
- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase public anon key
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase service role key (server-only, used by Admin APIs and seed script)
- `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000` locally or your production domain
- `ADMIN_DISCORD_IDS` — Comma-separated Discord user IDs granted access to `/admin` and `/live`
- `DISCORD_BOT_TOKEN` — Optional bot token with **Server Members Intent** enabled
- `DISCORD_GUILD_ID` — Your MYWAV Discord Server ID

---

## 2. Supabase Database & RLS Setup

1. Open your Supabase Dashboard → **SQL Editor**.
2. Run [`supabase/schema.sql`](./supabase/schema.sql) to create all enums, 7 tables (`site_settings`, `categories`, `server_members`, `nominations`, `official_nominees`, `votes`, `daily_ballots`), helper functions, and strict Row Level Security (RLS) policies.
   - **Existing databases**: If you already ran `schema.sql` earlier, run [`supabase/migrations/2026_add_nominee_approval.sql`](./supabase/migrations/2026_add_nominee_approval.sql) to add the `is_approved` column and update the voting RLS policy.
3. Seed all 24 MYWAV Awards 2026 categories and initial `site_settings` either by:
   - Running [`supabase/seed.sql`](./supabase/seed.sql) in the SQL Editor, **or**
   - Running the Node seed script locally:
     ```bash
     npm run seed
     ```

---

## 3. Discord OAuth2 Setup (Supabase Auth)

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create an application (e.g., **MYWAV Awards 2026**).
2. Under **OAuth2 → General**:
   - Copy **Client ID** and **Client Secret**.
   - Add the Supabase callback URL under **Redirects**:
     ```
     https://<YOUR-PROJECT-REF>.supabase.co/auth/v1/callback
     ```
3. In **Supabase Dashboard → Authentication → Providers → Discord**:
   - Enable Discord provider.
   - Paste your Discord Client ID and Client Secret.
4. In **Supabase Dashboard → Authentication → URL Configuration**:
   - Set **Site URL** to `http://localhost:3000` (or your Vercel URL).
   - Add Redirect URL: `http://localhost:3000/auth/callback` (and `https://your-domain.com/auth/callback`).

---

## 4. Syncing Malaysian WAV Discord Server Members

Any Discord user who signs in via OAuth2 is automatically registered in `server_members`, and admins can also sync the entire server upfront so every member is searchable in `/nominate` before logging in.

### Option A: Discord Bot API (Recommended)
1. In your Discord Developer Portal app → **Bot**:
   - Reset/copy the **Bot Token** into `DISCORD_BOT_TOKEN`.
   - Enable **SERVER MEMBERS INTENT** under *Privileged Gateway Intents*.
2. Invite the bot to your MYWAV Discord server (`bot` scope).
3. In `/admin`, click **Sync via Discord Bot API** (fetches high-resolution `512px` Discord avatars).

### Option B: JSON Fallback Upload
If `DISCORD_BOT_TOKEN` is not configured yet, go to `/admin`, download **Sample JSON**, and upload a JSON array of members.

---

## 5. 3-Phase Event Flow & Routes

- `/` — Event Overview, MYT (UTC+8) Countdown, 3-Phase Roadmap, and all 24 Categories.
- `/nominate` — **Phase 1 · Nominates**: Smart member autocomplete (`[Avatar] Display Name (@username)`), normalized Duo pairs, and case-insensitive Custom suggestion chips.
- `/admin` — **Admin Control & Approval Gate**: Member/Duo auto-tally, Custom Category Merge Workbench, per-nominee & per-category **Approval Gate**, and one-click **"Approve All Pending & Open Voting"**.
- `/vote` — **Phase 2 · Voting**: Admin-approved finalist cards, daily `00:00 MYT` ballot resets, optional live share bars (hidden in Blind Finale), confetti + gold stamp, and downloadable PNG VIP Pass (`html-to-image`).
- `/ceremony` — **Phase 3 · The Ceremony Hub**: Public showcase of approved finalists and Discord VC / Stage schedule.
- `/live` — **Phase 3 · Live Presenter Stage (Admin-Only)**: 16:9 Discord VC/Stage screen-share view featuring high-res avatars, **Host Cue / MC Prompt** (`H`), **Clean Broadcast Mode** (`C`), tier filters, Web Audio API drumroll (`D`) & winner reveal (`R`), and **Copy Channel Recap** for Discord announcements.
