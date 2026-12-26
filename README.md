# AI Radar (iPhone)

A short daily briefing on AI: the day's lead story, news, videos, tips to try, free webinars and AI words in plain English.
Save anything for later, tick off what you've read, look back at past days, and add a home-screen widget or a morning nudge.
Accounts are optional and keep your saved items and reading history on every device.

[Privacy policy](PRIVACY.md) · [Get help](https://github.com/piduruviswa/ai-radar-app/issues)

## Data
`feed/feed.json` is written every morning (about 6:40 AM ET) by a refresh job, using `scripts/make_feed.py`. It holds public
news summaries only: the last 14 `days`, the `glossary`, `tips` and upcoming Maven `events`. The app reads it from
`raw.githubusercontent.com`, caches it on the phone, and works offline with the last copy.
Both the script and the app (`src/clean.ts`) drop entries they can't use, so one bad value can't break the app.

Each news item may carry `summary` (two or three original sentences) and `why` (why it matters). A story with a summary opens
inside the app, with a button to the full article. One without opens the article directly.

## Run
- Try it: `npx expo login` (same account as Expo Go), then `npm start` (runs `expo start --go`) and scan the QR code with the iPhone Camera; it opens in Expo Go. The widget, background refresh and the Apple and Google sign-ins need an installed build.
- Sample data: `EXPO_PUBLIC_USE_SAMPLE=1 npm start`.

## Settings
Set these for the build or update, for example in the `production` environment on expo.dev. They end up inside the app, so they can't be secret.

| Variable | What it does |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Address of the server in `server/`. Without it the app hides accounts and older past days. |
| `EXPO_PUBLIC_SUPPORT_EMAIL` | "Contact support" writes to this address. Without it, it opens this repo's issues page. |
| `EXPO_PUBLIC_PRIVACY_URL` | Opens this instead of `PRIVACY.md` on GitHub. |
| `APP_RELEASE` | `store` for App Store builds and their updates. The `production` build profile sets it. |

## Release
- Build: `npx eas-cli build -p ios --profile production --auto-submit` sends it to TestFlight. It listens to the `production` update channel.
- Fix a released version without a new build: `APP_RELEASE=store npx eas-cli update --channel production --environment production --message "What changed"`.
  Use the same `EXPO_PUBLIC_` values as the build. Without `EXPO_PUBLIC_API_URL`, the update would hide accounts, and with them account deletion.
- An update reaches only builds with the same `version` in `app.json`. Raise `version` whenever you add or upgrade native code, then make a new build.
- Every push to `main` publishes to the `main` branch for Expo Go previews only. It never reaches store builds.
- Store text, privacy answers and the release checklist: [docs/app-store.md](docs/app-store.md).

## Accounts and saved history
`server/` holds the backend: sign-up with email, Apple or Google, synced bookmarks and reading history, and the full archive of briefings.
See [server/README.md](server/README.md). The app uses it when `EXPO_PUBLIC_API_URL` is set.
