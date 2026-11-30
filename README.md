# Case Diary

A matter and hearing-date manager for advocates in India. It runs on Mac and iPhone as one installable web app (PWA), works offline, and syncs through your own Supabase project.

## What it does

- **Diary**: today's hearings grouped by court, the next 7 days, and matters whose date has passed without an update. Use **Share** to send the day's board on WhatsApp.
- **Calendar**: a month view showing the number of hearings on each day.
- **Matters**: search by name, CNR, case number, client or court, and filter by Active, No next date, Disposed or court.
- **Update after hearing**: what happened, the stage and the next date, with quick buttons such as "Adjourned" or "+14 days".
- **eCourts**:
  - Open on eCourts. The CNR is copied for you.
  - Paste the eCourts case page. The app reads the next date, stage, court and hearing history.
  - Import results from the Mac fetcher (`ecourts-free-fetcher`: `summary_*.csv` or `case.json`).
- **Bring in matters**: paste a list of CNRs, or import an Excel/CSV case list. Columns are recognised automatically.
- **Easy reading**: large and extra-large text, dark mode, and Hindi labels.
- **Backup**: download and restore a JSON file.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # parser tests
npm run build    # static site in dist/
```

## Sync (Supabase)

`.env.production` holds the project URL and the **publishable** key. Both are public by design. Row Level Security limits each user to their own rows.

One-time setup in Supabase:

1. Open SQL Editor and run the SQL shown in the app under **Settings → Sync → Show one-time database setup** (also in `src/lib/sync.ts`).
2. Under Authentication → URL Configuration, set the Site URL and add a redirect URL for the live app, e.g. `https://<user>.github.io/case-diary/`.
3. Optional: enable Google login under Authentication → Providers → Google, using a Google Cloud OAuth client.

Data model: one table, `records(user_id, kind, id, data jsonb, updated_at, synced_at)`. `kind` is `matter` or `hearing`. When two copies conflict, the most recently edited copy wins.

## Deploy

Every push to `main` runs the tests, builds the app and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). In the repo, set Settings → Pages → Source to **GitHub Actions**.
