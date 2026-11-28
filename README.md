# KINETIC (`kinetic-lifts`)

Fluid dark-first **Strength & Weighted Calisthenics** workout tracker built with React + Vite + Vanilla CSS, installable as a full-screen mobile PWA with offline `IndexedDB` persistence and optional free **Supabase** cross-device sync.

## Deploying to `kinetic-lifts.vercel.app` (Free)

1. Go to [vercel.com/new](https://vercel.com/new) and import your `kinetic-lifts` GitHub repository.
2. Set **Project Name** to `kinetic-lifts` (this claims `https://kinetic-lifts.vercel.app` automatically if available, or you can assign it under **Project Settings → Domains**).
3. *(Optional for Cloud Sync)* Add two Environment Variables from your free [Supabase](https://supabase.com) project:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Click **Deploy**.

## 1-Minute Free Supabase Setup ($0 Free Tier)

1. Create a free project at [supabase.com](https://supabase.com) (no paid subscription required).
2. Open **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql) (creates `public.user_vault` with strict Row-Level Security so only `auth.uid() = user_id` can read/write your workouts).
3. Under **Authentication → URL Configuration**, add `https://kinetic-lifts.vercel.app` to **Site URL** and **Redirect URLs**.
4. Copy your **Project URL** and **Anon / Publishable Key** into Vercel Environment Variables (or paste them directly inside the app's **Sync / App** button).

## Installing on Your Phone

- **iPhone (Safari)**: Open `https://kinetic-lifts.vercel.app` → tap **Share** → **Add to Home Screen**.
- **Android (Chrome)**: Open `https://kinetic-lifts.vercel.app` → tap **Sync / App → Install App** (or Chrome Menu `⋮` → **Install app**).
