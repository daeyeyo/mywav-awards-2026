# MYWAV Awards 2026

A full-stack K-pop music award show web application (MAMA / MMA / tripleS COSMO inspired) built for the Malaysian tripleS (`MYWAV`) Discord community.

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

## 4. Syncing MYWAV Discord Server Members

Only users whose `discord_id` exists in `server_members` can submit nominations or cast ballots.

### Option A: Discord Bot API (Recommended)
1. In your Discord Developer Portal app → **Bot**:
   - Reset/copy the **Bot Token** into `DISCORD_BOT_TOKEN`.
   - Enable **SERVER MEMBERS INTENT** under *Privileged Gateway Intents*.
2. Invite the bot to your MYWAV Discord server (`bot` scope).
3. In `/admin`, click **Sync via Discord Bot API**.

### Option B: JSON Fallback Upload
If `DISCORD_BOT_TOKEN` is not configured yet, go to `/admin`, download **Sample JSON**, and upload a JSON array of members with:
```json
[
  {
    "discord_id": "123456789012345678",
    "username": "tonebit",
    "display_name": "dae",
    "avatar_url": "https://cdn.discordapp.com/embed/avatars/0.png",
    "joined_year": 2026
  }
]
```

---

## 5. Event Phases & Routes

- `/` — Event Overview, MYT (UTC+8) Countdown, 5-Phase Roadmap, and all 24 Categories.
- `/nominate` — **Phase 1**: Smart member autocomplete (`[Avatar] Display Name (@username)`), normalized Duo pairs, and case-insensitive Custom suggestion chips.
- `/admin` — **Phase 2 & Global Control**: Member/Duo auto-tally & 1-click Top 5 promotion, Custom Category Merge Workbench (with similarity clustering), Nominee Polish & Campaign Quotes, and Phase Controller.
- `/vote` — **Phase 3 & 4**: COSMO Objekt voting cards, daily 00:00 MYT ballot resets, optional Phase 3 live percentages (hidden in Phase 4 Blind), confetti + gold stamp, and downloadable PNG VIP Receipt (`html-to-image`).
- `/live` — **Phase 5 (Admin-Only)**: Fullscreen 16:9 Discord screen-share presenter stage with keyboard navigation (`Space` / `ArrowRight` / `ArrowLeft` / `F` / `M` / `G`), Web Audio API drumroll + fanfare, and automatic #1 winner reveal.
