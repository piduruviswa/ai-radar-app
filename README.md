# AI Radar (iPhone)

Personal iPhone app for the AI Radar daily briefing. Today's lead story, Ping the reading companion,
saved items, every past briefing, optional accounts, AI words, an opt-in morning nudge and a home-screen widget.

## Data
`feed/feed.json` is written every morning (about 6:40 AM ET) by the AI Radar refresh. It holds public
news summaries only: the last 14 `days`, the `glossary` and upcoming Maven `events`. The app reads it from
`raw.githubusercontent.com`, caches it on the phone, and works offline with the last copy.

## Run
- Try it: `npx expo login` (same account as Expo Go), then `npm start` (runs `expo start --go`) and scan the QR code with the iPhone Camera; it opens in Expo Go (widget and background refresh need the installed build).
- Sample data: `EXPO_PUBLIC_USE_SAMPLE=1 npm start`.
- Install for real: `npx eas-cli build -p ios --profile production --auto-submit` sends it to TestFlight.

## Accounts and saved history
`server/` holds the backend: sign-up with email or Google, synced bookmarks and reading history, and the full archive of briefings.
See [server/README.md](server/README.md). The app uses it when `EXPO_PUBLIC_API_URL` is set.
