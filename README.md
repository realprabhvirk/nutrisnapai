# Sucha Nutrition

From Lucha to Soorma. A browser PWA: scan meals for calories and macros, follow an AI-built training plan, chat with Soorma AI about food and training, and level up from Lucha to Soorma.

- Static front end (`index.html`, `styles.css`, `app.js`, `assets/`) + Cloudflare Pages Functions in `functions/`.
- Everything the user enters (profile, plan, XP, logs, chat) is stored in the browser (localStorage). No accounts.
- The previous NutriSnap app is kept in `backup/nutrisnap-v1/`.

## Deploy (Cloudflare Pages)

1. Connect the repo. Framework preset: None. No build command. Output directory: `/`.
2. Settings → Variables and Secrets → add a **secret** named `GEMINI_API_KEY`.
3. Optional: `AI_MODEL` to override the model (default `gemini-3.5-flash-lite`). Change the variable and redeploy, no code change needed.

## Local dev

```bash
npx wrangler pages dev . --binding GEMINI_API_KEY=your-key
```

## Endpoints

- `POST /api/analyze` — `{ image, mimeType, profile }` → nutrition JSON, incl. `junk`, `junk_roast`, `goal_insights`, `improvements`
- `POST /api/ask` — `{ question, analysis, profile, history }` → `{ reply, analysis }` (re-analysis when the user corrects the meal)
- `POST /api/recipe` — `{ suggestion, analysis, profile }` → method for one improvement
- `POST /api/plan` — `{ profile, note }` → 7-day training plan
- `POST /api/coach` — `{ message, history, profile, context }` → `{ verdict, reply, actions, memory_add, memory_remove }`. Actions: `log_meal`, `edit_meal`, `delete_meal`, `propose_plan` (plan changes are only applied when the user taps Accept)
- `GET /api/image?q=` — finds a food photo on Wikipedia / Wikimedia Commons for meals logged without a photo (edge-cached)

## Memory

Soorma's memory (`sucha_memory` in localStorage) holds durable facts he learns in chat (habits, usual foods and portions, preferences). It's sent with every AI call, together with the last 7 days of meals, scans from the last 48 hours and frequently eaten foods. Users can view, add and delete memories in Me.

## Updates

Just push to `main`. The service worker is network-first for app code, so every open loads the latest deploy (cache is only the offline fallback). If the app is left open in the background, it checks for a new deploy when it comes back to the foreground and reloads itself at a safe moment (not mid-onboarding, mid-scan or mid-chat). Users can also tap Me → Update app. localStorage is never cleared by an update.

## Progress system

XP: +10 per meal logged (max 5/day), +25 for hitting the protein target, +60 per workout, +5 per weigh-in, +10 streak bonus per consecutive day, -15 for logging junk.
Ranks: Lucha (0) → Mehnati (300) → Sher (900) → Yodha (2000) → Soorma (4000).
Lucha meter: starts at the onboarding quiz score, falls as XP grows, +5% per junk scan in the last 7 days.
