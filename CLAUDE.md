# BlendIt: notes for Claude

## Pull requests (Itay's rule)
- **Open a PR only when all the work for it is done.** Don't push more commits to a PR once it has been reported.
  If more requests come in, finish them all, then open one PR and report it.
- One branch serves every PR. While a PR is open, commit new work locally and push it after the merge.

## Every new feature or screen
- **Keep the in-app assistant in sync.** Update its help text in `app/api/chat.ts` (the `How the app works` part of `SYSTEM`): where the feature is, and its steps.
- If it has a screen the assistant should be able to open, add the screen to `SCREENS` in `app/src/lib/chat.ts`.
- Do this in the same PR as the feature.
- Bump `APP_VERSION` in `app/src/lib/version.ts`.
- New migrations: add a line to `SETUP.md`. Security-relevant changes: add a section to `SECURITY.md` with how it was tested.

## Privacy rules (always)
- Never send account names or numbers to the AI.
- Never store or send ID or policy numbers.
- Emails contain no amounts.
- All amounts on screen go through `PrivateText`.

## Things that froze the app (don't bring them back)
- **Effects:** an effect must not depend on a function or object that changes when the data it loads changes. That was the reminders page loop. To run something once when a screen opens, use a ref (see `ReportReminders`).
- **Popups:** use `components/AppModal`, never react-native's `Modal`. On the web an animated Modal can leave its dark backdrop on screen, and then every tap is blocked.
- **Repeating checks:** use `lib/usePoll`. It never runs two at once, and it pauses in the background.
- **Requests:** calls to `/api/*` use `fetchWithTimeout` (`lib/net.ts`). The database client already has a time limit.
- **Checks:** `test/guards.test.ts` enforces the last three. The end-to-end test fails if any screen keeps calling the database while idle.
