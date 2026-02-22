# Property MVP (Next.js + Supabase)

A lightweight UK first‑time‑buyer helper:
- Save Rightmove links
- Extract listing facts (AI)
- Confirm facts
- Compute local stats (commute, station, amenities, safety proxies)
- Evaluate listing with an AI score + executive summary

## 1) Prereqs
- Node.js 18+ (recommended 20+)
- A Supabase project
- An OpenAI API key

## 2) Environment variables
Create a `.env.local` in the project root:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...

# OpenAI
OPENAI_API_KEY=...
```

## 3) Install + run locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000

If you ever see weird Next.js build/runtime module errors, delete `node_modules` and reinstall:

```bash
rm -rf node_modules
npm install
```

## 4) Supabase setup
- Run the SQL migrations you created for the tables used in `public.*` (property_sessions, listing_facts_raw/confirmed, listing_stats_raw/confirmed, listing_evaluation_raw, user_preferences).
- Ensure Auth is enabled (email/password is fine).
- In Supabase Auth settings, set your site URL and redirect URLs for local and prod.

## 5) Deploy to Vercel
1. Push this repo to GitHub.
2. Import into Vercel.
3. Add the same environment variables in Vercel Project Settings.
4. Deploy.

## Notes
- Only a single listing thumbnail is used (stored under `listing_stats_raw.optional_source.thumbnail_url`).
- Compare is a client‑side snapshot (fast), not a new backend feature.
