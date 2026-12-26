# AI Radar server

Stores accounts, bookmarks, reading history, activity and every daily briefing in CockroachDB. The app never talks to
the database directly: it calls this server, and the connection string lives only in the server's settings.

## Run it
```bash
cd server && npm install
cp .env.example .env      # then fill in DATABASE_URL
npm run db:migrate        # creates or updates the tables, safe to repeat
npm run db:backfill       # loads every briefing still in the feed's git history
npm run dev
```
Point the app at it with `EXPO_PUBLIC_API_URL=http://<your-mac's-ip>:8787 npm start` from the repo root.
Without `EXPO_PUBLIC_API_URL` the app hides accounts and works from the public feed alone.

## Tables
| Table | Holds |
| --- | --- |
| `users`, `identities`, `sessions` | Accounts, linked Google and Apple sign-ins, and hashed sign-in tokens |
| `email_codes`, `auth_flows`, `rate_limits` | Short-lived codes, Google and Apple sign-ins in progress, and attempt counters |
| `bookmarks`, `story_reads`, `tips_tried` | What each person saved, read and tried |
| `activity_events` | What people open, read, save and try, only for those who turned on "Record my activity" |
| `feed_days`, `feed_library` | Every briefing, and the words, tips and webinars they mention |

Deleting a user deletes everything they own, and ends the link at Apple if they used it. Activity is off for everyone until they
turn it on, goes when they turn it off, and is kept for a year at most. The server hourly deletes activity rows of anyone who hasn't agreed. Daily briefings are copied from `feed/feed.json` hourly, and whenever
someone opens Past days. Nothing removes old ones.

## Tests
`npm test` runs against a **local** database it wipes: `postgresql://root@127.0.0.1:26257/test?sslmode=disable`, or `TEST_DATABASE_URL`.
Start one with `cockroach start-single-node --insecure` and `CREATE DATABASE test`.

## Deploy
`render.yaml` in the repo root sets it up on Render. Any host that runs Node 22.18 or newer works with `npm start`, which updates the tables first.
- Google sign-in: create an OAuth client of type **Web application** and add `<server address>/v1/auth/google/callback` as a redirect URI.
- Sign in with Apple: turn on the capability for the app's bundle id at developer.apple.com, create a key for it, and set the four `APPLE_` values
  and `TOKEN_SECRET` (Render makes that one). On an iPhone the app shows Google only when Apple is set up too, as App Store rule 4.8 asks.
  Neither shows in Expo Go, because Apple signs those tokens for Expo Go rather than for this app.
- To reach people who use Apple's Hide My Email, register your sending domain at developer.apple.com under Sign in with Apple for Email Communication.
- Email codes: add a Resend API key and a sender address on a domain verified there.
- After the first deploy, set the server's address as `EXPO_PUBLIC_API_URL` for the app's builds and updates.
- `CLIENT_IP_HEADER` names the header with the caller's address, which limits guessing. `render.yaml` sets it for Render. On another host, use only a header the host always overwrites.

## Privacy policy
`PRIVACY.md` in the repo root is the policy, and the app links to it on GitHub. `server/PRIVACY.md` is a copy for `/privacy`, because the host
deploys only this folder. After editing the policy, run `cp PRIVACY.md server/PRIVACY.md` from the root. A test fails if they differ.
