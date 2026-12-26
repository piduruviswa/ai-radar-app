# App Store listing and release checklist

Drafts for App Store Connect. The name may still change. `python3 scripts/rename_app.py "New Name"` updates it everywhere people see it, including this file. The bundle id is separate.

## Listing

**Name** (30 characters at most): AI Radar

**Subtitle** (30 at most): `Your daily AI news briefing`

**Promotional text** (170 at most):
> The day's AI news in a few minutes: the lead story, videos picking up speed, tips to try, free webinars and new terms in plain English.

**Description:**
> AI Radar gathers the day's AI news into one short briefing you can finish.
>
> EVERY DAY
> • The lead story and the news that matters most, in order
> • AI videos gaining views the fastest
> • Tips to try, with prompts and steps you can copy
> • Free webinars coming up
> • New models, papers and launches when you want to go deeper
>
> KEEP TRACK
> • Tick off stories as you read them
> • Save stories, videos, tips and words for later
> • Look back at past briefings
> • Search a library of AI words explained in plain English
>
> FITS YOUR MORNING
> • Home Screen and Lock Screen widgets
> • One optional reminder a day, at a time you choose
> • Opens offline with the last briefing it downloaded
>
> AN ACCOUNT IS OPTIONAL
> Read everything without signing up. Make a free account to keep your saved items and reading history on every device. You can delete it in the app at any time.
>
> No ads and no in-app purchases. Stories and videos link to their publishers. AI Radar isn't affiliated with the companies and publishers it covers.

If the first release has no accounts, remove the account section.

**Keywords** (100 at most, no spaces after commas): `artificial intelligence,machine learning,LLM,chatbot,tech news,prompts,glossary,models,papers,learn`

**Category:** News. Second: Productivity.

**Privacy policy URL:** https://github.com/piduruviswa/ai-radar-app/blob/main/PRIVACY.md

**Support URL:** https://github.com/piduruviswa/ai-radar-app/issues, or a page of your own. Apple expects a way to reach you, so a page with an email address is safer.

**Copyright:** `2026 <your name or company>`

## App privacy answers

These match the code and `ios.privacyManifests` in `app.json`. Change both together.

"Do you or your partners collect data from this app?" **Yes.** Tracking: **No** for everything.

| Data type | Linked to the person | Purpose | Why |
| --- | --- | --- | --- |
| Contact info: Email address | Yes | App functionality | The account |
| Contact info: Name | Yes | App functionality | Optional, or shared by Apple or Google |
| Identifiers: User ID | Yes | App functionality | The account's ID |
| Usage data: Product interaction | Yes | App functionality, Analytics | Saved, read and tried items, plus the optional activity record |

All of these apply only to people who make an account. If the first release has no accounts, the app itself collects none of them: remove them here and from `ios.privacyManifests`.

To think about: Expo's update service receives a random number for each install. It isn't an advertising or hardware ID and isn't linked to the account. The policy mentions it. If you'd rather be cautious, also declare "Identifiers: Device ID", not linked, for app functionality.

## Age rating

Answer the questionnaire yourself. Facts that matter:
- No user-generated content, chat, gambling, purchases or ads.
- No open web browser: links open a specific article, video or post. Those pages are outside our control.
- News can touch on violence, politics or security incidents. Consider "Infrequent" for realistic violence or mature themes.
- The policy says the app isn't meant for children under 13. Don't choose the Kids category.

## Notes for App Review

> AI Radar is a daily AI news briefing. Every feature works without an account, apart from syncing between devices.
>
> What the app does beyond linking to articles:
> • A daily briefing in order of importance, with a reading tracker (Today).
> • Tips with prompts and steps to copy, and a "Tried it" mark (Today > Try today).
> • A searchable library of AI terms explained in plain English (Library > AI words).
> • Saving, searching and an archive of past briefings (Library).
> • Home Screen and Lock Screen widgets, a local reminder and offline reading.
>
> To test an account: Settings > Create account, or use the demo account below. "Record my activity" is off unless the person turns it on.
> To delete an account: Settings > Manage account > Delete account.
> The reminder is a local notification: Settings > Morning nudge. The app doesn't use push notifications.
> Background processing refreshes the widget.
>
> Demo account: `<email>` / `<password>`

Once the daily feed carries summaries, add this as the first bullet: "Our own summary of a story and why it matters, shown in the app before the link." Leave it out until then, because reviewers will look for it.

## Release checklist (owner)

Decide
- [ ] Merge these changes to `main` first. The app's Privacy policy link and the App Store privacy URL open `PRIVACY.md` there.
- [ ] A private contact, such as a support email address, added to the Contact section of `PRIVACY.md` and its copy.
- [ ] The app's name, and the bundle id. It is `app.airadar.personal` now and can't change after the App Store record exists.
- [ ] Accounts in the first release, or later.
- [ ] Whether you have the right to show YouTube thumbnails and to summarize X posts under people's names.

Content
- [ ] Have the morning refresh write an original `summary` and `why` for each story. Until then stories open as links, which raises the risk of rejection as a link collection (guideline 4.2).

Server, if the first release has accounts
- [ ] Change the database password. Put connection strings and keys only in the host's settings.
- [ ] Use a paid plan in `render.yaml` (`plan: starter`). The free one sleeps, and Apple needs the server awake during review.
- [ ] Sign in with Apple: turn on the capability for the bundle id, create the key, and set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`.
- [ ] Google: OAuth client, consent screen published. It shows on iPhones only when Apple is set up too.
- [ ] Resend: verified domain, `RESEND_API_KEY`, `MAIL_FROM`. Register the domain with Apple so mail reaches private relay addresses.
- [ ] `SUPPORT_EMAIL`, and `/v1/config` showing what you expect.
- [ ] Take a database backup before the first deploy of this version. It adds two columns, and deletes activity rows of anyone who hasn't agreed to them.

App
- [ ] In the `production` environment on expo.dev: `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SUPPORT_EMAIL`.
- [ ] Build with the `production` profile and install it from TestFlight.
- [ ] On a real iPhone: Apple and Google sign-in, deleting an account made with Apple, the code from the email, the keyboard over the form, swiping sheets closed, the reminder, every widget size, VoiceOver, the largest text size, dark mode, the launch screen, and airplane mode.
- [ ] Publish a test update to `production` and check that it arrives.

App Store Connect
- [ ] Create the app record, then paste the listing, privacy answers and review notes from this file.
- [ ] Screenshots from a real build, for the sizes App Store Connect asks for.
- [ ] Make a demo account with a few saved items, confirm its email, and add it to the review notes.
- [ ] Answer the age rating, export compliance (only standard HTTPS and system encryption, already declared in `app.json`), and content rights questions.
